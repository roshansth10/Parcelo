import "server-only";
import crypto from "node:crypto";
import path from "node:path";
import type {
  BankTransferProofStatus,
  BookingConfirmation,
  GatewayPaymentMethod,
  GatewayPaymentStatus,
  KhaltiTransactionStatus,
  PaymentGatewayMode,
  Prisma,
  ShipmentOnlinePaymentStatus,
  SupportedNepalBank,
} from "@prisma/client";
import type { AuthContext, TenantAuthContext } from "@/server/auth/context";
import { assertPermission } from "@/server/auth/context";
import { prisma } from "@/server/db";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/server/errors";
import {
  getPrismaErrorCode,
  isTransientDbError,
  isUniqueConstraintError,
} from "@/server/prisma-errors";
import { isBranchScopedRole } from "@/server/rbac/permissions";
import {
  decryptSecret,
  encryptSecret,
  maskSecret,
} from "@/server/security/crypto";
import {
  sanitizeFilename,
  validateUploadedBuffer,
} from "@/server/security/file-validate";
import { getStorageProvider } from "@/server/storage";
import {
  evaluateKhaltiLookupResult,
  initiateKhaltiPayment,
  KHALTI_MIN_AMOUNT_PAISA,
  lookupKhaltiPayment,
  testKhaltiCredentials,
  type FetchLike,
} from "@/server/payments/khalti";
import { sanitizePaymentEventPayload } from "@/server/payments/sanitize";
import {
  createPublicPaymentToken,
  verifyPublicPaymentToken,
} from "@/server/payments/token";
import { deriveSequencePeriod, formatSequenceString } from "@/lib/format";
import { fromMinorUnits, toMinorUnits } from "@/lib/money";
import {
  bankAccountUpsertSchema,
  NEPAL_BANK_LABELS,
  paymentSettingsUpdateSchema,
  reviewBankTransferSchema,
  submitBankTransferFieldsSchema,
} from "@/lib/validators/payment";
import type { z } from "zod";
import { writeAuditLog } from "./audit";
import { nextSequence } from "./sequences";

const PAYMENT_TX_OPTIONS = {
  maxWait: 10_000,
  timeout: 15_000,
} as const;

const TRANSIENT_RETRY_DELAYS_MS = [150, 400, 900] as const;

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runWithTransientRetry<T>(
  label: string,
  fn: () => Promise<T>,
  delays: readonly number[] = TRANSIENT_RETRY_DELAYS_MS
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (isTransientDbError(err) && attempt < delays.length) {
        const delay = delays[attempt] ?? 0;
        attempt += 1;
        console.warn(`[payments:${label}] Transient DB error, retrying`, {
          attempt,
          code: getPrismaErrorCode(err),
          delay,
        });
        if (delay > 0) await sleep(delay);
        continue;
      }
      throw err;
    }
  }
}

export function resolveAppBaseUrl(fallbackOrigin?: string): string {
  const raw =
    process.env.APP_URL?.trim() ||
    fallbackOrigin?.trim() ||
    "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

export interface ResolvedTenantPaymentConfig {
  mode: PaymentGatewayMode;
  khaltiEnabled: boolean;
  bankTransferEnabled: boolean;
  requirePaymentBeforeConfirm: boolean;
  pendingPaymentExpiryMinutes: number;
  khaltiSecretKey: string | null;
  hasKhaltiSecretInDb: boolean;
  hasKhaltiSecretInEnv: boolean;
  khaltiSecretMasked: string;
  paymentLinkTtlHours: number;
}

export async function resolveTenantPaymentConfig(
  companyId: string
): Promise<ResolvedTenantPaymentConfig> {
  const row = await prisma.tenantPaymentSettings.findUnique({
    where: { companyId },
  });

  const envMode: PaymentGatewayMode =
    process.env.PAYMENT_MODE?.trim().toUpperCase() === "LIVE"
      ? "LIVE"
      : "SANDBOX";
  const envKhaltiSecret = process.env.KHALTI_SECRET_KEY?.trim() || null;

  let dbKhaltiSecret: string | null = null;
  if (row?.khaltiSecretEncrypted) {
    dbKhaltiSecret = decryptSecret(row.khaltiSecretEncrypted);
  }

  const effectiveKhaltiSecret = dbKhaltiSecret || envKhaltiSecret;
  const mode = row?.mode ?? envMode;
  const khaltiEnabled = row
    ? row.khaltiEnabled && Boolean(effectiveKhaltiSecret)
    : Boolean(envKhaltiSecret);
  const bankTransferEnabled = row?.bankTransferEnabled ?? false;

  return {
    mode,
    khaltiEnabled,
    bankTransferEnabled,
    requirePaymentBeforeConfirm: row?.requirePaymentBeforeConfirm ?? false,
    pendingPaymentExpiryMinutes: row?.pendingPaymentExpiryMinutes ?? 60,
    khaltiSecretKey: effectiveKhaltiSecret,
    hasKhaltiSecretInDb: Boolean(dbKhaltiSecret),
    hasKhaltiSecretInEnv: Boolean(envKhaltiSecret),
    khaltiSecretMasked: maskSecret(effectiveKhaltiSecret),
    paymentLinkTtlHours: row?.paymentLinkTtlHours ?? 168,
  };
}

export interface AdminPaymentSettingsDTO {
  mode: PaymentGatewayMode;
  khaltiEnabled: boolean;
  bankTransferEnabled: boolean;
  requirePaymentBeforeConfirm: boolean;
  pendingPaymentExpiryMinutes: number;
  hasKhaltiSecretInDb: boolean;
  hasKhaltiSecretInEnv: boolean;
  khaltiSecretMasked: string;
  paymentLinkTtlHours: number;
}

export async function getPaymentSettingsForAdmin(
  ctx: TenantAuthContext
): Promise<AdminPaymentSettingsDTO> {
  if (
    !ctx.permissions.has("settings.view") &&
    !ctx.permissions.has("settings.manage") &&
    !ctx.permissions.has("payment.verify")
  ) {
    throw new ForbiddenError("Missing permission to view payment settings");
  }

  const row = await prisma.tenantPaymentSettings.findUnique({
    where: { companyId: ctx.companyId },
  });
  const resolved = await resolveTenantPaymentConfig(ctx.companyId);

  return {
    mode: resolved.mode,
    khaltiEnabled: row
      ? row.khaltiEnabled
      : Boolean(resolved.hasKhaltiSecretInEnv),
    bankTransferEnabled: resolved.bankTransferEnabled,
    requirePaymentBeforeConfirm: resolved.requirePaymentBeforeConfirm,
    pendingPaymentExpiryMinutes: resolved.pendingPaymentExpiryMinutes,
    hasKhaltiSecretInDb: resolved.hasKhaltiSecretInDb,
    hasKhaltiSecretInEnv: resolved.hasKhaltiSecretInEnv,
    khaltiSecretMasked: resolved.khaltiSecretMasked,
    paymentLinkTtlHours: resolved.paymentLinkTtlHours,
  };
}

export async function updateTenantPaymentSettings(
  ctx: TenantAuthContext,
  rawInput: z.input<typeof paymentSettingsUpdateSchema>
): Promise<AdminPaymentSettingsDTO> {
  assertPermission(ctx, "settings.manage");
  const input = paymentSettingsUpdateSchema.parse(rawInput);

  const existing = await prisma.tenantPaymentSettings.findUnique({
    where: { companyId: ctx.companyId },
  });

  let nextEncrypted = existing?.khaltiSecretEncrypted ?? null;
  if (input.clearKhaltiSecret) {
    nextEncrypted = null;
  } else if (input.khaltiSecretKey && input.khaltiSecretKey.trim().length > 0) {
    nextEncrypted = encryptSecret(input.khaltiSecretKey.trim());
  }

  const hasAnySecret =
    Boolean(nextEncrypted) || Boolean(process.env.KHALTI_SECRET_KEY?.trim());
  if (input.khaltiEnabled && !hasAnySecret) {
    throw new ValidationError(
      "Enter a Khalti secret key (or configure KHALTI_SECRET_KEY) before enabling Khalti.",
      { khaltiSecretKey: ["Khalti secret key is required when enabled"] }
    );
  }
  if (input.requirePaymentBeforeConfirm && (!input.khaltiEnabled || !hasAnySecret)) {
    throw new ValidationError(
      "Enable and configure Khalti before requiring online payment prior to booking confirmation.",
      { khaltiEnabled: ["Khalti must be enabled for pay-first bookings"] }
    );
  }

  await prisma.tenantPaymentSettings.upsert({
    where: { companyId: ctx.companyId },
    create: {
      companyId: ctx.companyId,
      mode: input.mode,
      khaltiEnabled: input.khaltiEnabled,
      bankTransferEnabled: input.bankTransferEnabled,
      requirePaymentBeforeConfirm: input.requirePaymentBeforeConfirm,
      pendingPaymentExpiryMinutes: input.pendingPaymentExpiryMinutes,
      khaltiSecretEncrypted: nextEncrypted,
      paymentLinkTtlHours: input.paymentLinkTtlHours,
    },
    update: {
      mode: input.mode,
      khaltiEnabled: input.khaltiEnabled,
      bankTransferEnabled: input.bankTransferEnabled,
      requirePaymentBeforeConfirm: input.requirePaymentBeforeConfirm,
      pendingPaymentExpiryMinutes: input.pendingPaymentExpiryMinutes,
      khaltiSecretEncrypted: nextEncrypted,
      paymentLinkTtlHours: input.paymentLinkTtlHours,
    },
  });

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "payment.settings.updated",
    entityType: "TenantPaymentSettings",
    entityId: ctx.companyId,
    metadata: {
      mode: input.mode,
      khaltiEnabled: input.khaltiEnabled,
      bankTransferEnabled: input.bankTransferEnabled,
      requirePaymentBeforeConfirm: input.requirePaymentBeforeConfirm,
      pendingPaymentExpiryMinutes: input.pendingPaymentExpiryMinutes,
      updatedSecret: Boolean(input.khaltiSecretKey?.trim()),
      clearedSecret: Boolean(input.clearKhaltiSecret),
    },
  });

  return getPaymentSettingsForAdmin(ctx);
}

function maskPayerMobile(raw?: string | null): string | null {
  const cleaned = raw?.trim();
  if (!cleaned) return null;
  if (cleaned.includes("X") || cleaned.includes("*")) {
    return cleaned.slice(0, 32);
  }
  const digits = cleaned.replace(/[^\d+]/g, "");
  if (digits.length >= 8) {
    return `${digits.slice(0, 2)}${"X".repeat(digits.length - 5)}${digits.slice(-3)}`;
  }
  return cleaned.slice(0, 32);
}

export async function testTenantKhaltiGateway(
  ctx: TenantAuthContext,
  params?: { mode?: PaymentGatewayMode; unsavedSecretKey?: string },
  fetchFn?: FetchLike
): Promise<{ statusLabel: "Connected"; mode: PaymentGatewayMode; endpoint: string }> {
  assertPermission(ctx, "settings.manage");
  const resolved = await resolveTenantPaymentConfig(ctx.companyId);
  const mode = params?.mode ?? resolved.mode;
  const secretKey =
    params?.unsavedSecretKey?.trim() || resolved.khaltiSecretKey;

  if (!secretKey) {
    throw new ValidationError(
      "No Khalti secret key is configured. Enter your secret key first."
    );
  }

  const res = await testKhaltiCredentials({ mode, secretKey }, fetchFn);
  return {
    statusLabel: res.statusLabel,
    mode: res.mode,
    endpoint: res.endpoint,
  };
}

export interface BankAccountDTO {
  id: string;
  bank: SupportedNepalBank;
  bankLabel: string;
  accountName: string;
  accountNumber: string;
  branch: string;
  qrFileId: string | null;
  isActive: boolean;
}

function toBankAccountDTO(row: {
  id: string;
  bank: SupportedNepalBank;
  accountName: string;
  accountNumber: string;
  branch: string;
  qrFileId: string | null;
  isActive: boolean;
}): BankAccountDTO {
  return {
    id: row.id,
    bank: row.bank,
    bankLabel: NEPAL_BANK_LABELS[row.bank],
    accountName: row.accountName,
    accountNumber: row.accountNumber,
    branch: row.branch,
    qrFileId: row.qrFileId,
    isActive: row.isActive,
  };
}

export async function listTenantBankAccounts(
  ctx: TenantAuthContext
): Promise<BankAccountDTO[]> {
  if (
    !ctx.permissions.has("settings.view") &&
    !ctx.permissions.has("settings.manage") &&
    !ctx.permissions.has("shipment.view") &&
    !ctx.permissions.has("payment.verify")
  ) {
    throw new ForbiddenError("Missing permission to view bank accounts");
  }

  const rows = await ctx.db.bankAccount.findMany({
    orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
  });
  return rows.map(toBankAccountDTO);
}

export async function upsertTenantBankAccount(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof bankAccountUpsertSchema>
): Promise<BankAccountDTO> {
  assertPermission(ctx, "settings.manage");
  const input = bankAccountUpsertSchema.parse(rawInput);

  let qrFileId: string | null = input.qrFileId?.trim() || null;
  if (qrFileId) {
    const file = await ctx.db.storedFile.findFirst({
      where: { id: qrFileId },
      select: { id: true, mimeType: true },
    });
    if (!file) {
      throw new ValidationError("Uploaded QR image was not found");
    }
    if (!file.mimeType.startsWith("image/")) {
      throw new ValidationError("Bank QR must be an image file");
    }
  } else {
    qrFileId = null;
  }

  let saved;
  if (input.id) {
    const existing = await ctx.db.bankAccount.findFirst({
      where: { id: input.id },
    });
    if (!existing) {
      throw new NotFoundError("Bank account not found");
    }
    saved = await ctx.db.bankAccount.update({
      where: { id: existing.id },
      data: {
        bank: input.bank,
        accountName: input.accountName,
        accountNumber: input.accountNumber,
        branch: input.branch,
        qrFileId,
        isActive: input.isActive,
      },
    });
  } else {
    saved = await ctx.db.bankAccount.create({
      data: {
        companyId: ctx.companyId,
        bank: input.bank,
        accountName: input.accountName,
        accountNumber: input.accountNumber,
        branch: input.branch,
        qrFileId,
        isActive: input.isActive,
      },
    });
  }

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: input.id ? "payment.bank_account.updated" : "payment.bank_account.created",
    entityType: "BankAccount",
    entityId: saved.id,
    metadata: {
      bank: saved.bank,
      branch: saved.branch,
      isActive: saved.isActive,
    },
  });

  return toBankAccountDTO(saved);
}

export async function deleteTenantBankAccount(
  ctx: TenantAuthContext,
  bankAccountId: string
): Promise<{ deleted: boolean; deactivated: boolean }> {
  assertPermission(ctx, "settings.manage");
  const existing = await ctx.db.bankAccount.findFirst({
    where: { id: bankAccountId },
    include: { _count: { select: { proofs: true } } },
  });
  if (!existing) {
    throw new NotFoundError("Bank account not found");
  }

  if (existing._count.proofs > 0) {
    await ctx.db.bankAccount.update({
      where: { id: existing.id },
      data: { isActive: false },
    });
    return { deleted: false, deactivated: true };
  }

  await ctx.db.bankAccount.delete({ where: { id: existing.id } });
  return { deleted: true, deactivated: false };
}

export function computeShipmentPayable(shipment: {
  currency: string;
  totalAmount: unknown;
  amountPaid: unknown;
  currentStatus: string;
  paymentStatus: string;
  onlinePaymentStatus: ShipmentOnlinePaymentStatus;
}): {
  totalPaisa: number;
  paidPaisa: number;
  payablePaisa: number;
  isAlreadyPaid: boolean;
} {
  const totalPaisa = toMinorUnits(Number(shipment.totalAmount));
  const paidPaisa = toMinorUnits(Number(shipment.amountPaid));
  const payablePaisa = Math.max(0, totalPaisa - paidPaisa);
  const isAlreadyPaid =
    shipment.paymentStatus === "PAID" ||
    shipment.onlinePaymentStatus === "PAID" ||
    payablePaisa <= 0;
  return { totalPaisa, paidPaisa, payablePaisa, isAlreadyPaid };
}

function assertShipmentPayableInNpr(shipment: {
  currency: string;
  totalAmount: unknown;
  amountPaid: unknown;
  currentStatus: string;
  paymentStatus: string;
  onlinePaymentStatus: ShipmentOnlinePaymentStatus;
  bookingConfirmation?: BookingConfirmation;
}): number {
  if (shipment.currentStatus === "CANCELLED") {
    throw new ValidationError("Cannot process payment for a cancelled shipment.");
  }
  if (shipment.bookingConfirmation === "EXPIRED") {
    throw new ValidationError(
      "This booking has expired before payment was completed. Please create a new shipment booking."
    );
  }
  if (shipment.currency.toUpperCase() !== "NPR") {
    throw new ValidationError(
      `Khalti and Nepal bank transfer payments require NPR shipments (this shipment is billed in ${shipment.currency}).`
    );
  }
  const { payablePaisa, isAlreadyPaid } = computeShipmentPayable(shipment);
  if (isAlreadyPaid) {
    throw new ConflictError("This shipment has already been paid in full.");
  }
  return payablePaisa;
}

export interface FinalizePaidResult {
  paymentId: string;
  status: "PAID";
  receiptNumber: string;
  paidAt: string;
  amountPaisa: number;
  alreadyPaid: boolean;
}

/**
 * Idempotent, single-transaction PAID finalisation with explicit timeout/maxWait,
 * unique-constraint guard (`paidShipmentLock = shipmentId`), and transient DB retry.
 */
export async function finalizeGatewayPaymentPaid(params: {
  paymentId: string;
  companyId: string;
  providerRef?: string | null;
  khaltiTransactionId?: string | null;
  txStatus?: KhaltiTransactionStatus | null;
  payerMobile?: string | null;
  fee?: number | null;
  rawLookupJson?: Prisma.InputJsonValue;
  verifiedByUserId?: string | null;
  eventSource: string;
  eventMeta?: Record<string, unknown>;
  retryDelaysMs?: readonly number[];
}): Promise<FinalizePaidResult> {
  return runWithTransientRetry(
    "finalizePaid",
    async () => {
      try {
        return await prisma.$transaction(async (tx) => {
          const payment = await tx.gatewayPayment.findFirst({
            where: { id: params.paymentId, companyId: params.companyId },
            include: {
              shipment: {
                select: {
                  id: true,
                  companyId: true,
                  trackingNumber: true,
                  currentStatus: true,
                  originBranchId: true,
                  currentBranchId: true,
                  originCity: true,
                  totalAmount: true,
                  amountPaid: true,
                  currency: true,
                  paymentStatus: true,
                  onlinePaymentStatus: true,
                  bookingConfirmation: true,
                  senderEmail: true,
                  senderPhone: true,
                },
              },
            },
          });

          if (!payment) {
            throw new NotFoundError("Payment record not found");
          }

          if (payment.status === "PAID") {
            return {
              paymentId: payment.id,
              status: "PAID" as const,
              receiptNumber: payment.receiptNumber ?? `RCP-${payment.id.slice(-8).toUpperCase()}`,
              paidAt: (payment.paidAt ?? payment.updatedAt).toISOString(),
              amountPaisa: payment.amountPaisa,
              alreadyPaid: true,
            };
          }

          // Guard if another GatewayPayment already locked & paid this shipment
          const otherPaid = await tx.gatewayPayment.findFirst({
            where: {
              companyId: payment.companyId,
              paidShipmentLock: payment.shipmentId,
            },
            select: {
              id: true,
              receiptNumber: true,
              paidAt: true,
              updatedAt: true,
              amountPaisa: true,
            },
          });
          if (otherPaid) {
            return {
              paymentId: otherPaid.id,
              status: "PAID" as const,
              receiptNumber:
                otherPaid.receiptNumber ??
                `RCP-${otherPaid.id.slice(-8).toUpperCase()}`,
              paidAt: (otherPaid.paidAt ?? otherPaid.updatedAt).toISOString(),
              amountPaisa: otherPaid.amountPaisa,
              alreadyPaid: true,
            };
          }

          const now = new Date();
          const khaltiTxnId =
            params.khaltiTransactionId ?? payment.khaltiTransactionId ?? null;
          // Atomic conditional claim guarantees at most one concurrent callback
          // transitions this payment row (and via paidShipmentLock, this shipment) to PAID.
          const claimed = await tx.gatewayPayment.updateMany({
            where: {
              id: payment.id,
              companyId: payment.companyId,
              status: { not: "PAID" },
            },
            data: {
              status: "PAID",
              txStatus:
                params.txStatus ??
                (payment.method === "KHALTI" ? "COMPLETED" : payment.txStatus),
              paidShipmentLock: payment.shipmentId,
              paidAt: now,
              providerRef: params.providerRef ?? payment.providerRef,
              ...(khaltiTxnId ? { khaltiTransactionId: khaltiTxnId } : {}),
              ...(params.payerMobile ? { payerMobile: params.payerMobile } : {}),
              ...(typeof params.fee === "number" ? { fee: params.fee } : {}),
              ...(params.rawLookupJson !== undefined
                ? { rawLookupJson: params.rawLookupJson }
                : {}),
              verifiedByUserId:
                params.verifiedByUserId ?? payment.verifiedByUserId,
              failureReason: null,
            },
          });

          if (claimed.count === 0) {
            const winner = await tx.gatewayPayment.findFirstOrThrow({
              where: {
                companyId: payment.companyId,
                OR: [
                  { id: payment.id },
                  { paidShipmentLock: payment.shipmentId },
                ],
                status: "PAID",
              },
              orderBy: { paidAt: "asc" },
            });
            return {
              paymentId: winner.id,
              status: "PAID" as const,
              receiptNumber:
                winner.receiptNumber ??
                `RCP-${winner.id.slice(-8).toUpperCase()}`,
              paidAt: (winner.paidAt ?? winner.updatedAt).toISOString(),
              amountPaisa: winner.amountPaisa,
              alreadyPaid: true,
            };
          }

          const receiptFormat = "RCP-{YY}{MM}-{SEQ:6}";
          const period = deriveSequencePeriod(receiptFormat, now);
          const seq = await nextSequence(
            tx,
            payment.companyId,
            "PAYMENT_RECEIPT",
            period
          );
          const receiptNumber = formatSequenceString(receiptFormat, {
            seq,
            date: now,
          });

          const updatedPayment = await tx.gatewayPayment.update({
            where: { id: payment.id },
            data: { receiptNumber },
          });

          const totalPaisa = toMinorUnits(Number(payment.shipment.totalAmount));
          const existingPaidPaisa = toMinorUnits(
            Number(payment.shipment.amountPaid)
          );
          const nextPaidPaisa = Math.min(
            totalPaisa,
            existingPaidPaisa + payment.amountPaisa
          );
          const isFull = nextPaidPaisa >= totalPaisa;

          await tx.shipment.update({
            where: { id: payment.shipmentId },
            data: {
              bookingConfirmation: "CONFIRMED",
              onlinePaymentStatus: "PAID",
              paymentStatus: isFull ? "PAID" : "PARTIAL",
              amountPaid: fromMinorUnits(nextPaidPaisa),
              paymentMethod:
                payment.method === "BANK_TRANSFER"
                  ? "BANK_TRANSFER"
                  : "DIGITAL_WALLET",
            },
          });

          const methodLabel =
            payment.method === "BANK_TRANSFER" ? "Bank Transfer" : "Khalti";

          await tx.shipmentEvent.create({
            data: {
              companyId: payment.companyId,
              shipmentId: payment.shipmentId,
              status: payment.shipment.currentStatus,
              location: payment.shipment.originCity,
              branchId:
                payment.shipment.currentBranchId ??
                payment.shipment.originBranchId,
              remarks: `Payment received (${methodLabel}, Receipt ${receiptNumber})`,
              isPublic: true,
              createdById: params.verifiedByUserId ?? null,
            },
          });

          await tx.auditLog.create({
            data: {
              companyId: payment.companyId,
              actorId: params.verifiedByUserId ?? null,
              action: "payment.completed",
              entityType: "GatewayPayment",
              entityId: payment.id,
              metadata: sanitizePaymentEventPayload({
                shipmentId: payment.shipmentId,
                trackingNumber: payment.shipment.trackingNumber,
                receiptNumber,
                amountPaisa: payment.amountPaisa,
                method: payment.method,
                providerRef: params.providerRef ?? payment.providerRef,
                source: params.eventSource,
              }),
            },
          });

          await tx.gatewayPaymentEvent.create({
            data: {
              companyId: payment.companyId,
              paymentId: payment.id,
              eventType: "payment.paid",
              fromStatus: payment.status,
              toStatus: "PAID",
              actorId: params.verifiedByUserId ?? null,
              payload: sanitizePaymentEventPayload({
                source: params.eventSource,
                receiptNumber,
                amountPaisa: payment.amountPaisa,
                method: payment.method,
                providerRef: params.providerRef ?? payment.providerRef,
                previousBookingConfirmation:
                  payment.shipment.bookingConfirmation,
                bookingConfirmation: "CONFIRMED",
                ...(params.eventMeta ?? {}),
              }),
            },
          });

          const recipient =
            payment.shipment.senderEmail || payment.shipment.senderPhone;
          if (recipient) {
            await tx.notification.create({
              data: {
                companyId: payment.companyId,
                channel: payment.shipment.senderEmail ? "EMAIL" : "IN_APP",
                status: "PENDING",
                recipient,
                eventType: "payment.paid",
                subject: `Payment confirmed for shipment ${payment.shipment.trackingNumber}`,
                payload: {
                  shipmentId: payment.shipmentId,
                  trackingNumber: payment.shipment.trackingNumber,
                  receiptNumber,
                  amountPaisa: payment.amountPaisa,
                  currency: payment.currency,
                  method: payment.method,
                },
              },
            });
          }

          return {
            paymentId: updatedPayment.id,
            status: "PAID" as const,
            receiptNumber,
            paidAt: now.toISOString(),
            amountPaisa: updatedPayment.amountPaisa,
            alreadyPaid: false,
          };
        }, PAYMENT_TX_OPTIONS);
      } catch (err) {
        // Unique constraint race on paidShipmentLock: another concurrent callback won
        if (isUniqueConstraintError(err, "paidShipmentLock")) {
          const winner = await prisma.gatewayPayment.findFirst({
            where: {
              companyId: params.companyId,
              status: "PAID",
              OR: [
                { id: params.paymentId },
                {
                  shipment: {
                    gatewayPayments: { some: { id: params.paymentId } },
                  },
                },
              ],
            },
            orderBy: { paidAt: "asc" },
          });
          if (winner) {
            return {
              paymentId: winner.id,
              status: "PAID" as const,
              receiptNumber:
                winner.receiptNumber ??
                `RCP-${winner.id.slice(-8).toUpperCase()}`,
              paidAt: (winner.paidAt ?? winner.updatedAt).toISOString(),
              amountPaisa: winner.amountPaisa,
              alreadyPaid: true,
            };
          }
        }
        throw err;
      }
    },
    params.retryDelaysMs ?? TRANSIENT_RETRY_DELAYS_MS
  );
}

function deriveShipmentOnlineStatusFromPayment(
  nextStatus: GatewayPaymentStatus
): ShipmentOnlinePaymentStatus {
  switch (nextStatus) {
    case "PAID":
      return "PAID";
    case "PENDING":
    case "AWAITING_VERIFICATION":
    case "REVIEW":
      return "PENDING";
    case "REFUNDED":
      return "REFUNDED";
    case "FAILED":
    case "CANCELLED":
    case "EXPIRED":
      return "FAILED";
  }
}

async function syncNonPaidPaymentStatus(params: {
  paymentId: string;
  companyId: string;
  toStatus: Exclude<GatewayPaymentStatus, "PAID">;
  txStatus?: KhaltiTransactionStatus | null;
  providerRef?: string | null;
  khaltiTransactionId?: string | null;
  payerMobile?: string | null;
  fee?: number | null;
  rawLookupJson?: Prisma.InputJsonValue;
  failureReason?: string | null;
  actorId?: string | null;
  eventType: string;
  eventPayload: Record<string, unknown>;
}): Promise<{ status: GatewayPaymentStatus }> {
  return runWithTransientRetry("syncNonPaidStatus", () =>
    prisma.$transaction(async (tx) => {
      const current = await tx.gatewayPayment.findFirst({
        where: { id: params.paymentId, companyId: params.companyId },
        include: {
          shipment: {
            select: {
              id: true,
              paymentStatus: true,
              onlinePaymentStatus: true,
            },
          },
        },
      });
      if (!current) {
        throw new NotFoundError("Payment record not found");
      }

      // Never downgrade an already PAID payment except explicit REFUNDED
      if (current.status === "PAID" && params.toStatus !== "REFUNDED") {
        return { status: "PAID" };
      }

      if (
        current.status === params.toStatus &&
        current.txStatus === (params.txStatus ?? current.txStatus) &&
        current.failureReason === (params.failureReason ?? current.failureReason)
      ) {
        return { status: current.status };
      }

      await tx.gatewayPayment.update({
        where: { id: current.id },
        data: {
          status: params.toStatus,
          ...(params.txStatus !== undefined
            ? { txStatus: params.txStatus }
            : {}),
          providerRef: params.providerRef ?? current.providerRef,
          ...(params.khaltiTransactionId
            ? { khaltiTransactionId: params.khaltiTransactionId }
            : {}),
          ...(params.payerMobile ? { payerMobile: params.payerMobile } : {}),
          ...(typeof params.fee === "number" ? { fee: params.fee } : {}),
          ...(params.rawLookupJson !== undefined
            ? { rawLookupJson: params.rawLookupJson }
            : {}),
          failureReason: params.failureReason ?? null,
          ...(params.actorId ? { verifiedByUserId: params.actorId } : {}),
        },
      });

      await tx.gatewayPaymentEvent.create({
        data: {
          companyId: current.companyId,
          paymentId: current.id,
          eventType: params.eventType,
          fromStatus: current.status,
          toStatus: params.toStatus,
          actorId: params.actorId ?? null,
          payload: sanitizePaymentEventPayload(params.eventPayload),
        },
      });

      if (current.shipment.paymentStatus !== "PAID") {
        const otherActive = await tx.gatewayPayment.findFirst({
          where: {
            companyId: current.companyId,
            shipmentId: current.shipmentId,
            id: { not: current.id },
            status: { in: ["PAID", "PENDING", "AWAITING_VERIFICATION"] },
          },
          orderBy: { createdAt: "desc" },
          select: { status: true },
        });

        const nextShipmentOnline: ShipmentOnlinePaymentStatus = otherActive
          ? deriveShipmentOnlineStatusFromPayment(otherActive.status)
          : deriveShipmentOnlineStatusFromPayment(params.toStatus);

        await tx.shipment.update({
          where: { id: current.shipmentId },
          data: {
            onlinePaymentStatus: nextShipmentOnline,
            ...(params.toStatus === "REFUNDED"
              ? { paymentStatus: "REFUNDED" }
              : {}),
          },
        });
      } else if (params.toStatus === "REFUNDED") {
        await tx.shipment.update({
          where: { id: current.shipmentId },
          data: {
            onlinePaymentStatus: "REFUNDED",
            paymentStatus: "REFUNDED",
          },
        });
      }

      return { status: params.toStatus };
    }, PAYMENT_TX_OPTIONS)
  );
}

export interface InitiateKhaltiResult {
  paymentId: string;
  transactionUuid: string;
  pidx: string | null;
  paymentUrl: string | null;
  amountPaisa: number;
  status: GatewayPaymentStatus;
  reused: boolean;
}

export async function initiateKhaltiForShipment(
  params: {
    companyId: string;
    companySlug: string;
    shipmentId: string;
    idempotencyKey: string;
    initiatedByUserId?: string | null;
    publicToken?: string | null;
    appBaseUrl?: string;
  },
  fetchFn?: FetchLike
): Promise<InitiateKhaltiResult> {
  const [config, shipment, existingByKey] = await Promise.all([
    resolveTenantPaymentConfig(params.companyId),
    prisma.shipment.findFirst({
      where: { id: params.shipmentId, companyId: params.companyId },
    }),
    prisma.gatewayPayment.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
    }),
  ]);

  if (!shipment) {
    throw new NotFoundError("Shipment not found");
  }

  // Idempotent replay handling
  if (existingByKey) {
    if (
      existingByKey.companyId !== params.companyId ||
      existingByKey.shipmentId !== params.shipmentId
    ) {
      throw new ConflictError("Idempotency key belongs to a different payment request.");
    }
    if (existingByKey.status === "PAID") {
      return {
        paymentId: existingByKey.id,
        transactionUuid: existingByKey.transactionUuid,
        pidx: existingByKey.pidx,
        paymentUrl: null,
        amountPaisa: existingByKey.amountPaisa,
        status: "PAID",
        reused: true,
      };
    }
    if (
      existingByKey.status === "PENDING" &&
      existingByKey.paymentUrl &&
      (!existingByKey.expiresAt ||
        existingByKey.expiresAt.getTime() > Date.now() + 30_000)
    ) {
      return {
        paymentId: existingByKey.id,
        transactionUuid: existingByKey.transactionUuid,
        pidx: existingByKey.pidx,
        paymentUrl: existingByKey.paymentUrl,
        amountPaisa: existingByKey.amountPaisa,
        status: "PENDING",
        reused: true,
      };
    }
  }

  if (!config.khaltiEnabled || !config.khaltiSecretKey) {
    throw new ValidationError(
      "Khalti online payments are not enabled for this courier workspace."
    );
  }

  const payablePaisa = assertShipmentPayableInNpr(shipment);
  if (payablePaisa < KHALTI_MIN_AMOUNT_PAISA) {
    throw new ValidationError(
      "Khalti requires a minimum payable amount of NPR 10.00 (1,000 paisa)."
    );
  }

  const appUrl = resolveAppBaseUrl(params.appBaseUrl);
  const callbackParams = new URLSearchParams();
  if (params.publicToken) {
    callbackParams.set("token", params.publicToken);
  } else {
    callbackParams.set("context", "staff");
  }
  const returnUrl = `${appUrl}/payments/khalti/return?${callbackParams.toString()}`;
  const attemptPurchaseOrderId = `KHL-${shipment.trackingNumber}-${crypto.randomBytes(6).toString("hex")}`;

  // Create or reuse a pre-pidx failed row (allows "Try again" with the same idempotencyKey after gateway timeout)
  let paymentRow = existingByKey;
  if (paymentRow && !paymentRow.pidx) {
    paymentRow = await prisma.gatewayPayment.update({
      where: { id: paymentRow.id },
      data: {
        status: "PENDING",
        txStatus: "INITIATED",
        purchaseOrderId: paymentRow.purchaseOrderId ?? attemptPurchaseOrderId,
        amountPaisa: payablePaisa,
        failureReason: null,
      },
    });
  } else if (!paymentRow) {
    try {
      paymentRow = await runWithTransientRetry("createKhaltiRow", () =>
        prisma.$transaction(async (tx) => {
          const created = await tx.gatewayPayment.create({
            data: {
              companyId: params.companyId,
              shipmentId: shipment.id,
              method: "KHALTI",
              status: "PENDING",
              txStatus: "INITIATED",
              purchaseOrderId: attemptPurchaseOrderId,
              amountPaisa: payablePaisa,
              currency: "NPR",
              transactionUuid: crypto.randomUUID(),
              idempotencyKey: params.idempotencyKey,
              initiatedByUserId: params.initiatedByUserId ?? null,
            },
          });

          await tx.gatewayPaymentEvent.create({
            data: {
              companyId: params.companyId,
              paymentId: created.id,
              eventType: "payment.initiated",
              toStatus: "PENDING",
              actorId: params.initiatedByUserId ?? null,
              payload: sanitizePaymentEventPayload({
                method: "KHALTI",
                mode: config.mode,
                amountPaisa: payablePaisa,
                purchaseOrderId: created.purchaseOrderId,
                trackingNumber: shipment.trackingNumber,
              }),
            },
          });

          if (shipment.onlinePaymentStatus !== "PAID") {
            await tx.shipment.update({
              where: { id: shipment.id },
              data: { onlinePaymentStatus: "PENDING" },
            });
          }

          return created;
        }, PAYMENT_TX_OPTIONS)
      );
    } catch (err) {
      if (isUniqueConstraintError(err, "idempotencyKey")) {
        const concurrent = await prisma.gatewayPayment.findUnique({
          where: { idempotencyKey: params.idempotencyKey },
        });
        if (concurrent && concurrent.companyId === params.companyId) {
          return {
            paymentId: concurrent.id,
            transactionUuid: concurrent.transactionUuid,
            pidx: concurrent.pidx,
            paymentUrl: concurrent.paymentUrl,
            amountPaisa: concurrent.amountPaisa,
            status: concurrent.status,
            reused: true,
          };
        }
      }
      throw err;
    }
  } else {
    // Existing row already had an expired/terminal pidx; require a fresh idempotencyKey
    throw new ConflictError(
      "This payment session is no longer active. Please start a fresh payment attempt."
    );
  }

  const resolvedPurchaseOrderId = paymentRow.purchaseOrderId ?? paymentRow.id;

  try {
    const khaltiRes = await initiateKhaltiPayment(
      {
        mode: config.mode,
        secretKey: config.khaltiSecretKey,
        returnUrl,
        websiteUrl: appUrl,
        amountPaisa: payablePaisa,
        purchaseOrderId: resolvedPurchaseOrderId,
        purchaseOrderName: `Shipment ${shipment.trackingNumber}`,
        customerInfo: {
          name: shipment.senderName,
          email: shipment.senderEmail,
          phone: shipment.senderPhone,
        },
        merchantMeta: {
          merchant_tracking_number: shipment.trackingNumber,
          merchant_company_slug: params.companySlug,
        },
      },
      fetchFn
    );

    const expiresAt = Number.isNaN(Date.parse(khaltiRes.expires_at))
      ? new Date(Date.now() + 60 * 60 * 1000)
      : new Date(khaltiRes.expires_at);
    const sanitizedInitJson = sanitizePaymentEventPayload(
      khaltiRes.rawResponse ?? {
        pidx: khaltiRes.pidx,
        payment_url: khaltiRes.payment_url,
        expires_at: khaltiRes.expires_at,
        expires_in: khaltiRes.expires_in,
      }
    );

    await runWithTransientRetry("saveKhaltiPidx", () =>
      prisma.$transaction(async (tx) => {
        await tx.gatewayPayment.update({
          where: { id: paymentRow!.id },
          data: {
            pidx: khaltiRes.pidx,
            paymentUrl: khaltiRes.payment_url,
            expiresAt,
            rawInitJson: sanitizedInitJson,
          },
        });
        await tx.gatewayPaymentEvent.create({
          data: {
            companyId: params.companyId,
            paymentId: paymentRow!.id,
            eventType: "khalti.session_created",
            fromStatus: "PENDING",
            toStatus: "PENDING",
            actorId: params.initiatedByUserId ?? null,
            payload: sanitizePaymentEventPayload({
              pidx: khaltiRes.pidx,
              purchaseOrderId: resolvedPurchaseOrderId,
              expiresAt: expiresAt.toISOString(),
              mode: config.mode,
            }),
          },
        });
      }, PAYMENT_TX_OPTIONS)
    );

    return {
      paymentId: paymentRow.id,
      transactionUuid: paymentRow.transactionUuid,
      pidx: khaltiRes.pidx,
      paymentUrl: khaltiRes.payment_url,
      amountPaisa: payablePaisa,
      status: "PENDING",
      reused: false,
    };
  } catch (err) {
    const reason =
      err instanceof Error ? err.message : "Failed to initiate Khalti session";
    await syncNonPaidPaymentStatus({
      paymentId: paymentRow.id,
      companyId: params.companyId,
      toStatus: "FAILED",
      txStatus: "FAILED",
      failureReason: reason,
      actorId: params.initiatedByUserId ?? null,
      eventType: "khalti.initiate_failed",
      eventPayload: { reason, purchaseOrderId: resolvedPurchaseOrderId },
    }).catch(() => undefined);
    throw err;
  }
}

export interface ReconcilePaymentResult {
  paymentId: string;
  transactionUuid: string;
  companyId: string;
  companySlug: string;
  shipmentId: string;
  trackingNumber: string;
  status: GatewayPaymentStatus;
  amountPaisa: number;
  receiptNumber: string | null;
  failureReason: string | null;
}

/**
 * Verifies a Khalti payment exclusively via Khalti's official POST /epayment/lookup/ API.
 * Never trusts callback query string status or amount.
 */
export async function reconcileKhaltiPaymentById(
  paymentId: string,
  options?: {
    callbackPurchaseOrderId?: string | null;
    callbackPidx?: string | null;
    callbackMobile?: string | null;
    actorId?: string | null;
    source?: string;
  },
  fetchFn?: FetchLike
): Promise<ReconcilePaymentResult> {
  const payment = await prisma.gatewayPayment.findUnique({
    where: { id: paymentId },
    include: {
      company: { select: { id: true, slug: true } },
      shipment: { select: { id: true, trackingNumber: true } },
    },
  });

  if (!payment) {
    throw new NotFoundError("Payment record not found");
  }

  const validPurchaseOrderIds = new Set(
    [payment.purchaseOrderId, payment.id].filter(Boolean)
  );
  if (
    options?.callbackPurchaseOrderId &&
    !validPurchaseOrderIds.has(options.callbackPurchaseOrderId)
  ) {
    throw new ValidationError(
      "Callback purchase_order_id does not match payment record"
    );
  }

  if (
    options?.callbackPidx &&
    payment.pidx &&
    options.callbackPidx !== payment.pidx
  ) {
    throw new ValidationError("Callback pidx does not match payment record");
  }

  if (payment.method !== "KHALTI") {
    return {
      paymentId: payment.id,
      transactionUuid: payment.transactionUuid,
      companyId: payment.companyId,
      companySlug: payment.company.slug,
      shipmentId: payment.shipmentId,
      trackingNumber: payment.shipment.trackingNumber,
      status: payment.status,
      amountPaisa: payment.amountPaisa,
      receiptNumber: payment.receiptNumber,
      failureReason: payment.failureReason,
    };
  }

  // Already paid and not checking for refund -> short-circuit unless explicit staff recheck
  if (payment.status === "PAID" && options?.source !== "manual_recheck") {
    return {
      paymentId: payment.id,
      transactionUuid: payment.transactionUuid,
      companyId: payment.companyId,
      companySlug: payment.company.slug,
      shipmentId: payment.shipmentId,
      trackingNumber: payment.shipment.trackingNumber,
      status: "PAID",
      amountPaisa: payment.amountPaisa,
      receiptNumber: payment.receiptNumber,
      failureReason: null,
    };
  }

  if (!payment.pidx) {
    const isStale = Date.now() - payment.createdAt.getTime() > 30 * 60 * 1000;
    if (payment.status === "PENDING" && isStale) {
      await syncNonPaidPaymentStatus({
        paymentId: payment.id,
        companyId: payment.companyId,
        toStatus: "EXPIRED",
        failureReason: "Payment session expired before gateway checkout started.",
        actorId: options?.actorId ?? null,
        eventType: "payment.expired",
        eventPayload: { source: options?.source ?? "reconcile" },
      });
      return {
        paymentId: payment.id,
        transactionUuid: payment.transactionUuid,
        companyId: payment.companyId,
        companySlug: payment.company.slug,
        shipmentId: payment.shipmentId,
        trackingNumber: payment.shipment.trackingNumber,
        status: "EXPIRED",
        amountPaisa: payment.amountPaisa,
        receiptNumber: null,
        failureReason: "Payment session expired before gateway checkout started.",
      };
    }

    return {
      paymentId: payment.id,
      transactionUuid: payment.transactionUuid,
      companyId: payment.companyId,
      companySlug: payment.company.slug,
      shipmentId: payment.shipmentId,
      trackingNumber: payment.shipment.trackingNumber,
      status: payment.status,
      amountPaisa: payment.amountPaisa,
      receiptNumber: payment.receiptNumber,
      failureReason: payment.failureReason,
    };
  }

  const config = await resolveTenantPaymentConfig(payment.companyId);
  if (!config.khaltiSecretKey) {
    throw new AppError(
      "Khalti credentials are missing; cannot verify payment status.",
      "GATEWAY_CONFIG_MISSING",
      500
    );
  }

  const lookup = await lookupKhaltiPayment(
    {
      mode: config.mode,
      secretKey: config.khaltiSecretKey,
      pidx: payment.pidx,
    },
    fetchFn
  );

  const mapped = evaluateKhaltiLookupResult({
    lookup,
    expectedPidx: payment.pidx,
    expectedAmountPaisa: payment.amountPaisa,
  });

  const maskedMobile = maskPayerMobile(options?.callbackMobile);
  const sanitizedLookup = sanitizePaymentEventPayload(
    lookup.rawResponse ?? {
      pidx: lookup.pidx,
      status: lookup.status,
      total_amount: lookup.total_amount,
      transaction_id: lookup.transaction_id,
      fee: lookup.fee,
      refunded: lookup.refunded,
    }
  );

  if (mapped.status === "PAID") {
    const finalized = await finalizeGatewayPaymentPaid({
      paymentId: payment.id,
      companyId: payment.companyId,
      providerRef: lookup.transaction_id,
      khaltiTransactionId: lookup.transaction_id,
      txStatus: "COMPLETED",
      payerMobile: maskedMobile,
      fee: lookup.fee,
      rawLookupJson: sanitizedLookup,
      verifiedByUserId: options?.actorId ?? null,
      eventSource: options?.source ?? "khalti.lookup",
      eventMeta: {
        pidx: lookup.pidx,
        khaltiStatus: lookup.status,
        fee: lookup.fee,
      },
    });

    return {
      paymentId: payment.id,
      transactionUuid: payment.transactionUuid,
      companyId: payment.companyId,
      companySlug: payment.company.slug,
      shipmentId: payment.shipmentId,
      trackingNumber: payment.shipment.trackingNumber,
      status: "PAID",
      amountPaisa: finalized.amountPaisa,
      receiptNumber: finalized.receiptNumber,
      failureReason: null,
    };
  }

  // If still Initiated/Pending well past expiry (> 90 min), expire stale session
  const expiredByWallClock =
    mapped.status === "PENDING" &&
    lookup.status.trim().toLowerCase() === "initiated" &&
    ((payment.expiresAt &&
      Date.now() > payment.expiresAt.getTime() + 15 * 60 * 1000) ||
      Date.now() - payment.createdAt.getTime() > 90 * 60 * 1000);

  const targetStatus: Exclude<GatewayPaymentStatus, "PAID"> = expiredByWallClock
    ? "EXPIRED"
    : mapped.status;
  const targetTxStatus: KhaltiTransactionStatus = expiredByWallClock
    ? "EXPIRED"
    : mapped.txStatus;
  const reason = expiredByWallClock
    ? "Khalti payment link expired without completion."
    : mapped.failureReason;

  await syncNonPaidPaymentStatus({
    paymentId: payment.id,
    companyId: payment.companyId,
    toStatus: targetStatus,
    txStatus: targetTxStatus,
    providerRef: lookup.transaction_id,
    khaltiTransactionId: lookup.transaction_id,
    payerMobile: maskedMobile,
    fee: lookup.fee,
    rawLookupJson: sanitizedLookup,
    failureReason: reason,
    actorId: options?.actorId ?? null,
    eventType:
      targetStatus === "REVIEW"
        ? "khalti.flagged_for_review"
        : "khalti.lookup_synced",
    eventPayload: {
      source: options?.source ?? "khalti.lookup",
      pidx: lookup.pidx,
      khaltiStatus: lookup.status,
      txStatus: targetTxStatus,
      totalAmount: lookup.total_amount,
      fee: lookup.fee,
      refunded: lookup.refunded,
    },
  });

  return {
    paymentId: payment.id,
    transactionUuid: payment.transactionUuid,
    companyId: payment.companyId,
    companySlug: payment.company.slug,
    shipmentId: payment.shipmentId,
    trackingNumber: payment.shipment.trackingNumber,
    status: targetStatus,
    amountPaisa: payment.amountPaisa,
    receiptNumber: payment.receiptNumber,
    failureReason: reason,
  };
}

/**
 * Automatically re-checks any PENDING Khalti payments for a shipment when opened
 * (skipping brand-new sessions < 5s old unless forced). Never throws on transient
 * gateway failure so viewing the page never crashes.
 */
export async function reconcilePendingPaymentsForShipment(
  companyId: string,
  shipmentId: string,
  fetchFn?: FetchLike
): Promise<void> {
  const pending = await prisma.gatewayPayment.findMany({
    where: {
      companyId,
      shipmentId,
      method: "KHALTI",
      status: "PENDING",
      createdAt: { lte: new Date(Date.now() - 5_000) },
    },
    orderBy: { createdAt: "desc" },
    take: 3,
    select: { id: true },
  });

  for (const row of pending) {
    await reconcileKhaltiPaymentById(
      row.id,
      { source: "auto_open_recheck" },
      fetchFn
    ).catch((err) => {
      console.warn("[payments] Auto re-check failed", {
        paymentId: row.id,
        message: err instanceof Error ? err.message : String(err),
      });
    });
  }
}

export async function reconcileStalePendingPayments(
  options?: { batchSize?: number; minAgeMinutes?: number; now?: Date },
  fetchFn?: FetchLike
): Promise<{
  scanned: number;
  paid: number;
  expiredOrCancelled: number;
  stillPending: number;
  errors: number;
  expiredBookings: number;
  confirmedBookings: number;
}> {
  const nowDate = options?.now ?? new Date();
  const batchSize = Math.min(100, Math.max(1, options?.batchSize ?? 40));
  const minAgeMs = (options?.minAgeMinutes ?? 5) * 60 * 1000;
  const cutoff = new Date(nowDate.getTime() - minAgeMs);

  const stale = await prisma.gatewayPayment.findMany({
    where: {
      method: "KHALTI",
      status: "PENDING",
      createdAt: { lte: cutoff },
    },
    orderBy: { createdAt: "asc" },
    take: batchSize,
    select: { id: true },
  });

  let paid = 0;
  let expiredOrCancelled = 0;
  let stillPending = 0;
  let errors = 0;

  for (const row of stale) {
    try {
      const res = await reconcileKhaltiPaymentById(
        row.id,
        { source: "cron_reconcile" },
        fetchFn
      );
      if (res.status === "PAID") paid += 1;
      else if (res.status === "PENDING") stillPending += 1;
      else expiredOrCancelled += 1;
    } catch {
      errors += 1;
    }
  }

  // Expire unconfirmed PENDING_PAYMENT bookings past tenant expiry window,
  // FIRST re-checking any PENDING Khalti payment so completed transactions are never wrongly expired.
  const pendingBookings = await prisma.shipment.findMany({
    where: {
      bookingConfirmation: "PENDING_PAYMENT",
      currentStatus: { not: "CANCELLED" },
    },
    orderBy: { createdAt: "asc" },
    take: batchSize,
    include: {
      company: {
        select: {
          paymentSettings: { select: { pendingPaymentExpiryMinutes: true } },
        },
      },
      gatewayPayments: {
        where: { method: "KHALTI", status: "PENDING" },
        orderBy: { createdAt: "desc" },
        select: { id: true, pidx: true },
      },
    },
  });

  let expiredBookings = 0;
  let confirmedBookings = 0;

  for (const ship of pendingBookings) {
    const expiryMinutes =
      ship.company.paymentSettings?.pendingPaymentExpiryMinutes ?? 60;
    const expiryCutoffMs = ship.createdAt.getTime() + expiryMinutes * 60_000;
    if (nowDate.getTime() < expiryCutoffMs) {
      continue;
    }

    // Step 1: check any PENDING Khalti attempts on this shipment first
    let confirmedNow = false;
    let lookupErrored = false;
    for (const gp of ship.gatewayPayments) {
      if (!gp.pidx) continue;
      try {
        const res = await reconcileKhaltiPaymentById(
          gp.id,
          { source: "cron_expiry_check" },
          fetchFn
        );
        if (res.status === "PAID") {
          confirmedNow = true;
          confirmedBookings += 1;
          break;
        }
      } catch {
        lookupErrored = true;
        errors += 1;
      }
    }

    if (confirmedNow || lookupErrored) {
      continue;
    }

    // Re-read authoritative confirmation state before expiring
    const fresh = await prisma.shipment.findUnique({
      where: { id: ship.id },
      select: { bookingConfirmation: true, paymentStatus: true, onlinePaymentStatus: true },
    });
    if (!fresh || fresh.bookingConfirmation !== "PENDING_PAYMENT") {
      continue;
    }
    if (fresh.paymentStatus === "PAID" || fresh.onlinePaymentStatus === "PAID") {
      continue;
    }

    // Step 2: atomically mark booking EXPIRED (never delete rows or reuse tracking numbers)
    await prisma.$transaction(async (tx) => {
      const updated = await tx.shipment.updateMany({
        where: { id: ship.id, bookingConfirmation: "PENDING_PAYMENT" },
        data: {
          bookingConfirmation: "EXPIRED",
          onlinePaymentStatus: "FAILED",
        },
      });
      if (updated.count === 0) return;

      const leftoverPending = await tx.gatewayPayment.findMany({
        where: { shipmentId: ship.id, status: "PENDING" },
        select: { id: true },
      });

      if (leftoverPending.length > 0) {
        await tx.gatewayPayment.updateMany({
          where: { shipmentId: ship.id, status: "PENDING" },
          data: {
            status: "EXPIRED",
            txStatus: "EXPIRED",
            failureReason: "Booking expired before online payment was completed.",
          },
        });
        await tx.gatewayPaymentEvent.createMany({
          data: leftoverPending.map((gp) => ({
            companyId: ship.companyId,
            paymentId: gp.id,
            eventType: "booking.expired",
            fromStatus: "PENDING",
            toStatus: "EXPIRED",
            payload: { shipmentId: ship.id, expiryMinutes },
          })),
        });
      }

      expiredBookings += 1;
    }, PAYMENT_TX_OPTIONS);
  }

  return {
    scanned: stale.length,
    paid,
    expiredOrCancelled,
    stillPending,
    errors,
    expiredBookings,
    confirmedBookings,
  };
}

export interface SubmitBankTransferResult {
  paymentId: string;
  transactionUuid: string;
  status: GatewayPaymentStatus;
  amountPaisa: number;
  reused: boolean;
}

export async function submitBankTransferProof(params: {
  companyId: string;
  fields: z.infer<typeof submitBankTransferFieldsSchema>;
  slipBuffer: Buffer;
  slipOriginalName: string;
  initiatedByUserId?: string | null;
}): Promise<SubmitBankTransferResult> {
  const input = submitBankTransferFieldsSchema.parse(params.fields);

  const [config, shipment, bankAccount, existingByKey] = await Promise.all([
    resolveTenantPaymentConfig(params.companyId),
    prisma.shipment.findFirst({
      where: { id: input.shipmentId, companyId: params.companyId },
    }),
    prisma.bankAccount.findFirst({
      where: {
        id: input.bankAccountId,
        companyId: params.companyId,
        isActive: true,
      },
    }),
    prisma.gatewayPayment.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    }),
  ]);

  if (!shipment) {
    throw new NotFoundError("Shipment not found");
  }

  if (existingByKey) {
    if (
      existingByKey.companyId !== params.companyId ||
      existingByKey.shipmentId !== shipment.id
    ) {
      throw new ConflictError("Idempotency key belongs to another request.");
    }
    return {
      paymentId: existingByKey.id,
      transactionUuid: existingByKey.transactionUuid,
      status: existingByKey.status,
      amountPaisa: existingByKey.amountPaisa,
      reused: true,
    };
  }

  if (!config.bankTransferEnabled) {
    throw new ValidationError(
      "Bank transfer payments are not enabled for this courier workspace."
    );
  }

  if (!bankAccount) {
    throw new ValidationError(
      "Selected bank account is invalid or inactive."
    );
  }

  if (
    bankAccount.bank !== "NABIL_BANK" &&
    bankAccount.bank !== "GLOBAL_IME_BANK"
  ) {
    throw new ValidationError(
      "Only Nabil Bank and Global IME Bank transfers are supported."
    );
  }

  const payablePaisa = assertShipmentPayableInNpr(shipment);
  const reportedPaisa = toMinorUnits(input.amountNpr);
  if (reportedPaisa !== payablePaisa) {
    throw new ValidationError(
      `Deposited amount must match the exact payable amount of NPR ${fromMinorUnits(payablePaisa).toFixed(2)}.`,
      {
        amountNpr: [
          `Enter exact payable amount: ${fromMinorUnits(payablePaisa).toFixed(2)}`,
        ],
      }
    );
  }

  const depositDate = new Date(`${input.depositDate}T00:00:00.000Z`);
  if (Number.isNaN(depositDate.getTime())) {
    throw new ValidationError("Invalid deposit date", {
      depositDate: ["Enter a valid date"],
    });
  }

  const detectedMime = validateUploadedBuffer(params.slipBuffer);
  const ext = MIME_EXTENSIONS[detectedMime] ?? "bin";
  const now = new Date();
  const ym = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const storageKey = path.posix.join(
    params.companyId,
    "payment-slips",
    ym,
    `${crypto.randomUUID()}.${ext}`
  );
  const safeName = sanitizeFilename(params.slipOriginalName);

  const storage = getStorageProvider();
  await storage.save(storageKey, params.slipBuffer);

  try {
    const created = await runWithTransientRetry("createBankProof", () =>
      prisma.$transaction(async (tx) => {
        const payment = await tx.gatewayPayment.create({
          data: {
            companyId: params.companyId,
            shipmentId: shipment.id,
            method: "BANK_TRANSFER",
            status: "AWAITING_VERIFICATION",
            amountPaisa: payablePaisa,
            currency: "NPR",
            transactionUuid: crypto.randomUUID(),
            providerRef: input.bankReferenceNo,
            idempotencyKey: input.idempotencyKey,
            initiatedByUserId: params.initiatedByUserId ?? null,
          },
        });

        await tx.bankTransferProof.create({
          data: {
            companyId: params.companyId,
            paymentId: payment.id,
            bankAccountId: bankAccount.id,
            depositorName: input.depositorName,
            bankReferenceNo: input.bankReferenceNo,
            amountPaisa: payablePaisa,
            depositDate,
            slipStorageKey: storageKey,
            slipOriginalName: safeName,
            slipMimeType: detectedMime,
            slipSize: params.slipBuffer.length,
            status: "SUBMITTED",
          },
        });

        await tx.gatewayPaymentEvent.create({
          data: {
            companyId: params.companyId,
            paymentId: payment.id,
            eventType: "bank_proof.submitted",
            toStatus: "AWAITING_VERIFICATION",
            actorId: params.initiatedByUserId ?? null,
            payload: sanitizePaymentEventPayload({
              bank: bankAccount.bank,
              bankReferenceNo: input.bankReferenceNo,
              amountPaisa: payablePaisa,
              depositDate: input.depositDate,
            }),
          },
        });

        if (shipment.onlinePaymentStatus !== "PAID") {
          await tx.shipment.update({
            where: { id: shipment.id },
            data: { onlinePaymentStatus: "PENDING" },
          });
        }

        return payment;
      }, PAYMENT_TX_OPTIONS)
    );

    return {
      paymentId: created.id,
      transactionUuid: created.transactionUuid,
      status: created.status,
      amountPaisa: created.amountPaisa,
      reused: false,
    };
  } catch (err) {
    if (isUniqueConstraintError(err, "idempotencyKey")) {
      await storage.delete(storageKey).catch(() => undefined);
      const existing = await prisma.gatewayPayment.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
      });
      if (existing && existing.companyId === params.companyId) {
        return {
          paymentId: existing.id,
          transactionUuid: existing.transactionUuid,
          status: existing.status,
          amountPaisa: existing.amountPaisa,
          reused: true,
        };
      }
    }
    await storage.delete(storageKey).catch(() => undefined);
    throw err;
  }
}

export interface VerificationQueueItemDTO {
  paymentId: string;
  proofId: string;
  transactionUuid: string;
  shipmentId: string;
  trackingNumber: string;
  senderName: string;
  receiverName: string;
  amountPaisa: number;
  currency: string;
  paymentStatus: GatewayPaymentStatus;
  proofStatus: BankTransferProofStatus;
  bank: SupportedNepalBank;
  bankLabel: string;
  accountName: string;
  accountNumber: string;
  depositorName: string;
  bankReferenceNo: string;
  depositDate: string;
  slipOriginalName: string;
  slipMimeType: string;
  reviewNote: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export async function listBankVerificationQueue(
  ctx: TenantAuthContext,
  filterStatus?: BankTransferProofStatus | "ALL"
): Promise<VerificationQueueItemDTO[]> {
  if (
    !ctx.permissions.has("payment.verify") &&
    !ctx.permissions.has("finance.view")
  ) {
    throw new ForbiddenError("Missing permission to view payment verification queue");
  }

  const branchFilter =
    isBranchScopedRole(ctx.role) && ctx.branchId
      ? {
          payment: {
            shipment: {
              OR: [
                { originBranchId: ctx.branchId },
                { destinationBranchId: ctx.branchId },
                { currentBranchId: ctx.branchId },
              ],
            },
          },
        }
      : {};

  const rows = await ctx.db.bankTransferProof.findMany({
    where: {
      ...(filterStatus && filterStatus !== "ALL"
        ? { status: filterStatus }
        : {}),
      ...branchFilter,
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 100,
    include: {
      bankAccount: true,
      reviewedBy: { select: { name: true } },
      payment: {
        include: {
          shipment: {
            select: {
              id: true,
              trackingNumber: true,
              senderName: true,
              receiverName: true,
            },
          },
        },
      },
    },
  });

  return rows.map((r) => ({
    paymentId: r.paymentId,
    proofId: r.id,
    transactionUuid: r.payment.transactionUuid,
    shipmentId: r.payment.shipment.id,
    trackingNumber: r.payment.shipment.trackingNumber,
    senderName: r.payment.shipment.senderName,
    receiverName: r.payment.shipment.receiverName,
    amountPaisa: r.amountPaisa,
    currency: r.payment.currency,
    paymentStatus: r.payment.status,
    proofStatus: r.status,
    bank: r.bankAccount.bank,
    bankLabel: NEPAL_BANK_LABELS[r.bankAccount.bank],
    accountName: r.bankAccount.accountName,
    accountNumber: r.bankAccount.accountNumber,
    depositorName: r.depositorName,
    bankReferenceNo: r.bankReferenceNo,
    depositDate: r.depositDate.toISOString(),
    slipOriginalName: r.slipOriginalName,
    slipMimeType: r.slipMimeType,
    reviewNote: r.reviewNote,
    reviewedByName: r.reviewedBy?.name ?? null,
    reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function reviewBankTransferProof(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof reviewBankTransferSchema>
): Promise<{
  paymentId: string;
  status: GatewayPaymentStatus;
  receiptNumber: string | null;
}> {
  assertPermission(ctx, "payment.verify");
  const input = reviewBankTransferSchema.parse(rawInput);

  const payment = await ctx.db.gatewayPayment.findFirst({
    where: { id: input.paymentId },
    include: {
      bankProof: true,
      shipment: {
        select: {
          id: true,
          trackingNumber: true,
          originBranchId: true,
          destinationBranchId: true,
          currentBranchId: true,
          senderEmail: true,
          senderPhone: true,
          paymentStatus: true,
          onlinePaymentStatus: true,
        },
      },
    },
  });

  if (!payment || payment.method !== "BANK_TRANSFER" || !payment.bankProof) {
    throw new NotFoundError("Bank transfer submission not found");
  }

  if (isBranchScopedRole(ctx.role) && ctx.branchId) {
    const s = payment.shipment;
    if (
      s.originBranchId !== ctx.branchId &&
      s.destinationBranchId !== ctx.branchId &&
      s.currentBranchId !== ctx.branchId
    ) {
      throw new ForbiddenError("You can only verify payments for your branch");
    }
  }

  const now = new Date();
  const note = input.reviewNote?.trim() || null;

  if (input.decision === "APPROVE") {
    if (payment.status === "PAID") {
      return {
        paymentId: payment.id,
        status: "PAID",
        receiptNumber: payment.receiptNumber,
      };
    }

    if (
      payment.shipment.paymentStatus === "PAID" ||
      payment.shipment.onlinePaymentStatus === "PAID"
    ) {
      throw new ConflictError(
        "This shipment has already been paid by another transaction."
      );
    }

    await ctx.db.bankTransferProof.update({
      where: { id: payment.bankProof.id },
      data: {
        status: "APPROVED",
        reviewedById: ctx.userId,
        reviewedAt: now,
        reviewNote: note,
      },
    });

    const finalized = await finalizeGatewayPaymentPaid({
      paymentId: payment.id,
      companyId: ctx.companyId,
      providerRef: payment.bankProof.bankReferenceNo,
      verifiedByUserId: ctx.userId,
      eventSource: "bank_proof.approved",
      eventMeta: {
        proofId: payment.bankProof.id,
        bankReferenceNo: payment.bankProof.bankReferenceNo,
      },
    });

    await writeAuditLog(ctx.db, {
      companyId: ctx.companyId,
      actorId: ctx.userId,
      action: "payment.bank_transfer.approved",
      entityType: "GatewayPayment",
      entityId: payment.id,
      metadata: {
        shipmentId: payment.shipmentId,
        trackingNumber: payment.shipment.trackingNumber,
        amountPaisa: payment.amountPaisa,
        receiptNumber: finalized.receiptNumber,
      },
    });

    return {
      paymentId: payment.id,
      status: "PAID",
      receiptNumber: finalized.receiptNumber,
    };
  }

  // REJECT
  if (payment.status === "PAID") {
    throw new ConflictError("Cannot reject an already approved & paid bank transfer.");
  }

  await runWithTransientRetry("rejectBankProof", () =>
    prisma.$transaction(async (tx) => {
      await tx.bankTransferProof.update({
        where: { id: payment.bankProof!.id },
        data: {
          status: "REJECTED",
          reviewedById: ctx.userId,
          reviewedAt: now,
          reviewNote: note,
        },
      });

      await tx.gatewayPayment.update({
        where: { id: payment.id },
        data: {
          status: "FAILED",
          verifiedByUserId: ctx.userId,
          failureReason: note ?? "Bank transfer proof rejected during verification.",
        },
      });

      await tx.gatewayPaymentEvent.create({
        data: {
          companyId: ctx.companyId,
          paymentId: payment.id,
          eventType: "bank_proof.rejected",
          fromStatus: payment.status,
          toStatus: "FAILED",
          actorId: ctx.userId,
          payload: sanitizePaymentEventPayload({
            proofId: payment.bankProof!.id,
            reviewNote: note,
          }),
        },
      });

      if (payment.shipment.paymentStatus !== "PAID") {
        await tx.shipment.update({
          where: { id: payment.shipmentId },
          data: { onlinePaymentStatus: "FAILED" },
        });
      }

      const recipient =
        payment.shipment.senderEmail || payment.shipment.senderPhone;
      if (recipient) {
        await tx.notification.create({
          data: {
            companyId: ctx.companyId,
            channel: payment.shipment.senderEmail ? "EMAIL" : "IN_APP",
            status: "PENDING",
            recipient,
            eventType: "payment.bank_transfer.rejected",
            subject: `Bank transfer verification update for shipment ${payment.shipment.trackingNumber}`,
            payload: {
              shipmentId: payment.shipmentId,
              trackingNumber: payment.shipment.trackingNumber,
              reason: note,
            },
          },
        });
      }
    }, PAYMENT_TX_OPTIONS)
  );

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "payment.bank_transfer.rejected",
    entityType: "GatewayPayment",
    entityId: payment.id,
    metadata: {
      shipmentId: payment.shipmentId,
      trackingNumber: payment.shipment.trackingNumber,
      reason: note,
    },
  });

  return {
    paymentId: payment.id,
    status: "FAILED",
    receiptNumber: null,
  };
}

export async function getBankProofSlipForStaff(
  ctx: AuthContext | null,
  proofId: string
): Promise<{
  buffer: Buffer;
  mimeType: string;
  originalName: string;
}> {
  if (!ctx || !ctx.companyId) {
    throw new ForbiddenError("Staff authentication required");
  }
  if (
    !ctx.permissions.has("payment.verify") &&
    !ctx.permissions.has("finance.view") &&
    !ctx.permissions.has("settings.manage")
  ) {
    throw new ForbiddenError("Missing permission to view bank deposit slips");
  }

  const proof = await prisma.bankTransferProof.findFirst({
    where: { id: proofId, companyId: ctx.companyId },
  });
  if (!proof) {
    throw new NotFoundError("Deposit slip not found");
  }

  const buffer = await getStorageProvider().read(proof.slipStorageKey);
  return {
    buffer,
    mimeType: proof.slipMimeType,
    originalName: proof.slipOriginalName,
  };
}

export interface ShipmentGatewayPaymentSummaryDTO {
  id: string;
  transactionUuid: string;
  method: GatewayPaymentMethod;
  status: GatewayPaymentStatus;
  amountPaisa: number;
  currency: string;
  providerRef: string | null;
  receiptNumber: string | null;
  paidAt: string | null;
  failureReason: string | null;
  createdAt: string;
  bankLabel: string | null;
  bankReferenceNo: string | null;
}

export interface CheckoutPaymentOptionsDTO {
  companyId: string;
  companyName: string;
  companySlug: string;
  mode: PaymentGatewayMode;
  shipmentId: string;
  trackingNumber: string;
  originCity: string;
  destinationCity: string;
  destinationCountry: string;
  currency: string;
  isNprSupported: boolean;
  totalPaisa: number;
  paidPaisa: number;
  payablePaisa: number;
  isAlreadyPaid: boolean;
  isCancelled: boolean;
  bookingConfirmation: BookingConfirmation;
  onlinePaymentStatus: ShipmentOnlinePaymentStatus;
  khaltiAvailable: boolean;
  khaltiMinPaisa: number;
  bankTransferAvailable: boolean;
  bankAccounts: BankAccountDTO[];
  recentPayments: ShipmentGatewayPaymentSummaryDTO[];
  shareablePayUrl?: string;
  shareablePayExpiresAt?: string;
}

async function buildCheckoutOptionsForShipment(params: {
  company: { id: string; name: string; slug: string };
  shipmentId: string;
  includeShareUrl: boolean;
  appBaseUrl?: string;
}): Promise<CheckoutPaymentOptionsDTO> {
  // Automatically re-check any stale PENDING Khalti session on open
  await reconcilePendingPaymentsForShipment(
    params.company.id,
    params.shipmentId
  );

  const [config, shipment, activeBanks, payments] = await Promise.all([
    resolveTenantPaymentConfig(params.company.id),
    prisma.shipment.findFirst({
      where: { id: params.shipmentId, companyId: params.company.id },
    }),
    prisma.bankAccount.findMany({
      where: { companyId: params.company.id, isActive: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.gatewayPayment.findMany({
      where: { companyId: params.company.id, shipmentId: params.shipmentId },
      orderBy: { createdAt: "desc" },
      take: 10,
      include: {
        bankProof: {
          include: { bankAccount: { select: { bank: true } } },
        },
      },
    }),
  ]);

  if (!shipment) {
    throw new NotFoundError("Shipment not found");
  }

  const { totalPaisa, paidPaisa, payablePaisa, isAlreadyPaid } =
    computeShipmentPayable(shipment);
  const isNprSupported = shipment.currency.toUpperCase() === "NPR";
  const bankAccounts = activeBanks.map(toBankAccountDTO);

  let shareablePayUrl: string | undefined;
  let shareablePayExpiresAt: string | undefined;
  if (params.includeShareUrl) {
    const minted = createPublicPaymentToken({
      companyId: params.company.id,
      companySlug: params.company.slug,
      shipmentId: shipment.id,
      ttlHours: config.paymentLinkTtlHours,
    });
    shareablePayUrl = `${resolveAppBaseUrl(params.appBaseUrl)}/c/${params.company.slug}/pay/${minted.token}`;
    shareablePayExpiresAt = minted.expiresAt.toISOString();
  }

  return {
    companyId: params.company.id,
    companyName: params.company.name,
    companySlug: params.company.slug,
    mode: config.mode,
    shipmentId: shipment.id,
    trackingNumber: shipment.trackingNumber,
    originCity: shipment.originCity,
    destinationCity: shipment.destinationCity,
    destinationCountry: shipment.destinationCountry,
    currency: shipment.currency,
    isNprSupported,
    totalPaisa,
    paidPaisa,
    payablePaisa,
    isAlreadyPaid,
    isCancelled: shipment.currentStatus === "CANCELLED",
    bookingConfirmation: shipment.bookingConfirmation,
    onlinePaymentStatus: shipment.onlinePaymentStatus,
    khaltiAvailable:
      isNprSupported &&
      config.khaltiEnabled &&
      payablePaisa >= KHALTI_MIN_AMOUNT_PAISA,
    khaltiMinPaisa: KHALTI_MIN_AMOUNT_PAISA,
    bankTransferAvailable:
      isNprSupported &&
      config.bankTransferEnabled &&
      bankAccounts.length > 0,
    bankAccounts,
    recentPayments: payments.map((p) => ({
      id: p.id,
      transactionUuid: p.transactionUuid,
      method: p.method,
      status: p.status,
      amountPaisa: p.amountPaisa,
      currency: p.currency,
      providerRef: p.providerRef,
      receiptNumber: p.receiptNumber,
      paidAt: p.paidAt ? p.paidAt.toISOString() : null,
      failureReason: p.failureReason,
      createdAt: p.createdAt.toISOString(),
      bankLabel: p.bankProof
        ? NEPAL_BANK_LABELS[p.bankProof.bankAccount.bank]
        : null,
      bankReferenceNo: p.bankProof?.bankReferenceNo ?? null,
    })),
    shareablePayUrl,
    shareablePayExpiresAt,
  };
}

export async function getStaffShipmentPaymentContext(
  ctx: TenantAuthContext,
  shipmentId: string
): Promise<CheckoutPaymentOptionsDTO> {
  if (
    !ctx.permissions.has("shipment.view") &&
    !ctx.permissions.has("shipment.create") &&
    !ctx.permissions.has("payment.verify")
  ) {
    throw new ForbiddenError("Missing permission to view shipment payments");
  }

  if (isBranchScopedRole(ctx.role) && ctx.branchId) {
    const allowed = await ctx.db.shipment.findFirst({
      where: {
        id: shipmentId,
        OR: [
          { originBranchId: ctx.branchId },
          { destinationBranchId: ctx.branchId },
          { currentBranchId: ctx.branchId },
        ],
      },
      select: { id: true },
    });
    if (!allowed) {
      throw new ForbiddenError("Shipment is outside your assigned branch");
    }
  }

  return buildCheckoutOptionsForShipment({
    company: {
      id: ctx.company.id,
      name: ctx.company.name,
      slug: ctx.company.slug,
    },
    shipmentId,
    includeShareUrl: true,
  });
}

export async function getPublicPaymentCheckoutContext(
  slug: string,
  token: string
): Promise<CheckoutPaymentOptionsDTO> {
  const claims = verifyPublicPaymentToken(token, { expectedSlug: slug });

  const company = await prisma.company.findUnique({
    where: { id: claims.cid },
    select: { id: true, name: true, slug: true, status: true },
  });
  if (!company || company.slug !== slug || company.status === "SUSPENDED") {
    throw new NotFoundError("Courier workspace not found");
  }

  return buildCheckoutOptionsForShipment({
    company,
    shipmentId: claims.sid,
    includeShareUrl: false,
  });
}

export async function generateShipmentPaymentLink(
  ctx: TenantAuthContext,
  shipmentId: string
): Promise<{ url: string; expiresAt: string }> {
  if (
    !ctx.permissions.has("shipment.view") &&
    !ctx.permissions.has("shipment.create") &&
    !ctx.permissions.has("payment.verify")
  ) {
    throw new ForbiddenError("Missing permission to share payment links");
  }

  const shipment = await ctx.db.shipment.findFirst({
    where: { id: shipmentId },
    select: {
      id: true,
      originBranchId: true,
      destinationBranchId: true,
      currentBranchId: true,
    },
  });
  if (!shipment) {
    throw new NotFoundError("Shipment not found");
  }

  if (isBranchScopedRole(ctx.role) && ctx.branchId) {
    if (
      shipment.originBranchId !== ctx.branchId &&
      shipment.destinationBranchId !== ctx.branchId &&
      shipment.currentBranchId !== ctx.branchId
    ) {
      throw new ForbiddenError("Shipment is outside your assigned branch");
    }
  }

  const config = await resolveTenantPaymentConfig(ctx.companyId);
  const { token, expiresAt } = createPublicPaymentToken({
    companyId: ctx.companyId,
    companySlug: ctx.company.slug,
    shipmentId: shipment.id,
    ttlHours: config.paymentLinkTtlHours,
  });

  return {
    url: `${resolveAppBaseUrl()}/c/${ctx.company.slug}/pay/${token}`,
    expiresAt: expiresAt.toISOString(),
  };
}

export interface PaymentReceiptViewDTO {
  paymentId: string;
  transactionUuid: string;
  companyName: string;
  companySlug: string;
  companyPhone: string | null;
  companyEmail: string | null;
  companyAddress: string | null;
  brandPrimary: string;
  brandSecondary: string;
  receiptFooter: string | null;
  shipmentId: string;
  trackingNumber: string;
  originCity: string;
  destinationCity: string;
  destinationCountry: string;
  method: GatewayPaymentMethod;
  status: GatewayPaymentStatus;
  bookingConfirmation: BookingConfirmation;
  amountPaisa: number;
  currency: string;
  receiptNumber: string | null;
  providerRef: string | null;
  paidAt: string | null;
  failureReason: string | null;
  createdAt: string;
  bankLabel: string | null;
}

/**
 * Loads a payment result / printable receipt by its unguessable 128-bit `transactionUuid`.
 * Automatically re-checks Khalti if still PENDING. Exposes zero customer PII or secrets.
 */
export async function getPaymentResultByTransactionUuid(
  transactionUuid: string
): Promise<PaymentReceiptViewDTO> {
  const initial = await prisma.gatewayPayment.findUnique({
    where: { transactionUuid },
    select: { id: true, method: true, status: true },
  });
  if (!initial) {
    throw new NotFoundError("Payment record not found");
  }

  if (initial.method === "KHALTI" && initial.status === "PENDING") {
    await reconcileKhaltiPaymentById(initial.id, {
      source: "result_page_open",
    }).catch(() => undefined);
  }

  const row = await prisma.gatewayPayment.findUnique({
    where: { transactionUuid },
    include: {
      company: {
        include: { settings: true },
      },
      shipment: {
        select: {
          id: true,
          trackingNumber: true,
          originCity: true,
          destinationCity: true,
          destinationCountry: true,
          bookingConfirmation: true,
        },
      },
      bankProof: {
        include: { bankAccount: { select: { bank: true } } },
      },
    },
  });

  if (!row || !row.company.settings) {
    throw new NotFoundError("Payment record not found");
  }

  return {
    paymentId: row.id,
    transactionUuid: row.transactionUuid,
    companyName: row.company.name,
    companySlug: row.company.slug,
    companyPhone: row.company.phone,
    companyEmail: row.company.email,
    companyAddress: [row.company.addressLine, row.company.city]
      .filter(Boolean)
      .join(", ") || null,
    brandPrimary: row.company.settings.brandPrimary,
    brandSecondary: row.company.settings.brandSecondary,
    receiptFooter: row.company.settings.receiptFooter,
    shipmentId: row.shipment.id,
    trackingNumber: row.shipment.trackingNumber,
    originCity: row.shipment.originCity,
    destinationCity: row.shipment.destinationCity,
    destinationCountry: row.shipment.destinationCountry,
    method: row.method,
    status: row.status,
    bookingConfirmation: row.shipment.bookingConfirmation,
    amountPaisa: row.amountPaisa,
    currency: row.currency,
    receiptNumber: row.receiptNumber,
    providerRef: row.providerRef,
    paidAt: row.paidAt ? row.paidAt.toISOString() : null,
    failureReason: row.failureReason,
    createdAt: row.createdAt.toISOString(),
    bankLabel: row.bankProof
      ? NEPAL_BANK_LABELS[row.bankProof.bankAccount.bank]
      : null,
  };
}

export interface GatewayPaymentAdminItemDTO {
  id: string;
  transactionUuid: string;
  shipmentId: string;
  trackingNumber: string;
  originCity: string;
  destinationCity: string;
  senderName: string;
  receiverName: string;
  method: GatewayPaymentMethod;
  status: GatewayPaymentStatus;
  txStatus: KhaltiTransactionStatus | null;
  bookingConfirmation: BookingConfirmation;
  amountPaisa: number;
  currency: string;
  purchaseOrderId: string | null;
  pidx: string | null;
  providerRef: string | null;
  khaltiTransactionId: string | null;
  payerMobile: string | null;
  fee: number | null;
  receiptNumber: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
  rawInitJson: unknown;
  rawLookupJson: unknown;
  events: Array<{
    id: string;
    eventType: string;
    fromStatus: GatewayPaymentStatus | null;
    toStatus: GatewayPaymentStatus | null;
    payload: unknown;
    createdAt: string;
  }>;
}

export async function listGatewayPaymentsForAdmin(
  ctx: TenantAuthContext,
  filters?: {
    status?: GatewayPaymentStatus | "ALL";
    method?: GatewayPaymentMethod | "ALL";
    q?: string;
    dateFrom?: string;
    dateTo?: string;
  }
): Promise<GatewayPaymentAdminItemDTO[]> {
  if (
    !ctx.permissions.has("payment.verify") &&
    !ctx.permissions.has("finance.view") &&
    !ctx.permissions.has("shipment.view")
  ) {
    throw new ForbiddenError("Missing permission to view payment transactions");
  }

  const branchFilter: Prisma.GatewayPaymentWhereInput =
    isBranchScopedRole(ctx.role) && ctx.branchId
      ? {
          shipment: {
            OR: [
              { originBranchId: ctx.branchId },
              { destinationBranchId: ctx.branchId },
              { currentBranchId: ctx.branchId },
            ],
          },
        }
      : {};

  const query = filters?.q?.trim();
  const createdAtFilter: Prisma.DateTimeFilter = {};
  if (filters?.dateFrom) {
    const parsedFrom = new Date(`${filters.dateFrom}T00:00:00.000Z`);
    if (!Number.isNaN(parsedFrom.getTime())) {
      createdAtFilter.gte = parsedFrom;
    }
  }
  if (filters?.dateTo) {
    const parsedTo = new Date(`${filters.dateTo}T23:59:59.999Z`);
    if (!Number.isNaN(parsedTo.getTime())) {
      createdAtFilter.lte = parsedTo;
    }
  }

  const rows = await ctx.db.gatewayPayment.findMany({
    where: {
      ...branchFilter,
      ...(filters?.status && filters.status !== "ALL"
        ? { status: filters.status }
        : {}),
      ...(filters?.method && filters.method !== "ALL"
        ? { method: filters.method }
        : {}),
      ...(Object.keys(createdAtFilter).length > 0
        ? { createdAt: createdAtFilter }
        : {}),
      ...(query
        ? {
            OR: [
              { pidx: { contains: query, mode: "insensitive" } },
              { purchaseOrderId: { contains: query, mode: "insensitive" } },
              { khaltiTransactionId: { contains: query, mode: "insensitive" } },
              { providerRef: { contains: query, mode: "insensitive" } },
              { receiptNumber: { contains: query, mode: "insensitive" } },
              { transactionUuid: { contains: query, mode: "insensitive" } },
              {
                shipment: {
                  trackingNumber: { contains: query, mode: "insensitive" },
                },
              },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      shipment: {
        select: {
          id: true,
          trackingNumber: true,
          originCity: true,
          destinationCity: true,
          senderName: true,
          receiverName: true,
          bookingConfirmation: true,
        },
      },
      events: {
        orderBy: { createdAt: "desc" },
        take: 15,
        select: {
          id: true,
          eventType: true,
          fromStatus: true,
          toStatus: true,
          payload: true,
          createdAt: true,
        },
      },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    transactionUuid: r.transactionUuid,
    shipmentId: r.shipment.id,
    trackingNumber: r.shipment.trackingNumber,
    originCity: r.shipment.originCity,
    destinationCity: r.shipment.destinationCity,
    senderName: r.shipment.senderName,
    receiverName: r.shipment.receiverName,
    method: r.method,
    status: r.status,
    txStatus: r.txStatus,
    bookingConfirmation: r.shipment.bookingConfirmation,
    amountPaisa: r.amountPaisa,
    currency: r.currency,
    purchaseOrderId: r.purchaseOrderId,
    pidx: r.pidx,
    providerRef: r.providerRef,
    khaltiTransactionId: r.khaltiTransactionId,
    payerMobile: r.payerMobile,
    fee: r.fee,
    receiptNumber: r.receiptNumber,
    expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
    paidAt: r.paidAt ? r.paidAt.toISOString() : null,
    failureReason: r.failureReason,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    rawInitJson: r.rawInitJson,
    rawLookupJson: r.rawLookupJson,
    events: r.events.map((e) => ({
      id: e.id,
      eventType: e.eventType,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      payload: e.payload,
      createdAt: e.createdAt.toISOString(),
    })),
  }));
}
