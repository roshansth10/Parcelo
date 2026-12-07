"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { PaymentGatewayMode } from "@prisma/client";
import { getSession, requireTenantAuth } from "@/server/auth/context";
import { ForbiddenError } from "@/server/errors";
import { checkRateLimit } from "@/server/security/rate-limit";
import { verifyPublicPaymentToken } from "@/server/payments/token";
import {
  deleteTenantBankAccount,
  generateShipmentPaymentLink,
  getStaffShipmentPaymentContext,
  initiateKhaltiForShipment,
  reconcileKhaltiPaymentById,
  reviewBankTransferProof,
  testTenantKhaltiGateway,
  updateTenantPaymentSettings,
  upsertTenantBankAccount,
} from "@/server/services/payments";
import {
  bankAccountUpsertSchema,
  initiateKhaltiPaymentSchema,
  paymentSettingsUpdateSchema,
  recheckPaymentSchema,
  reviewBankTransferSchema,
} from "@/lib/validators/payment";
import type { z } from "zod";
import { runAction } from "./_wrap";

async function resolveClientIpKey(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return h.get("x-real-ip")?.trim() || "unknown";
}

export async function updatePaymentSettingsAction(
  rawInput: z.infer<typeof paymentSettingsUpdateSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    checkRateLimit(`pay-settings:${ctx.userId}`, 20, 60_000);
    const updated = await updateTenantPaymentSettings(ctx, rawInput);
    revalidatePath("/settings");
    return updated;
  });
}

export async function testKhaltiConnectionAction(rawInput?: {
  mode?: PaymentGatewayMode;
  unsavedSecretKey?: string;
}) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    checkRateLimit(`pay-test:${ctx.userId}`, 10, 60_000);
    return testTenantKhaltiGateway(ctx, rawInput);
  });
}

export async function upsertBankAccountAction(
  rawInput: z.infer<typeof bankAccountUpsertSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    checkRateLimit(`bank-upsert:${ctx.userId}`, 20, 60_000);
    const saved = await upsertTenantBankAccount(ctx, rawInput);
    revalidatePath("/settings");
    return saved;
  });
}

export async function deleteBankAccountAction(bankAccountId: string) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    checkRateLimit(`bank-del:${ctx.userId}`, 20, 60_000);
    const res = await deleteTenantBankAccount(ctx, bankAccountId);
    revalidatePath("/settings");
    return res;
  });
}

export async function getStaffShipmentPaymentOptionsAction(shipmentId: string) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    return getStaffShipmentPaymentContext(ctx, shipmentId);
  });
}

export async function generatePublicPaymentLinkAction(shipmentId: string) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    checkRateLimit(`pay-link:${ctx.userId}`, 30, 60_000);
    return generateShipmentPaymentLink(ctx, shipmentId);
  });
}

export async function initiateKhaltiPaymentAction(
  rawInput: z.infer<typeof initiateKhaltiPaymentSchema>
) {
  return runAction(async () => {
    const input = initiateKhaltiPaymentSchema.parse(rawInput);
    const ip = await resolveClientIpKey();

    if (input.publicToken) {
      checkRateLimit(`pay-init-pub:${ip}`, 15, 60_000);
      const claims = verifyPublicPaymentToken(input.publicToken, {
        expectedShipmentId: input.shipmentId,
      });
      return initiateKhaltiForShipment({
        companyId: claims.cid,
        companySlug: claims.slug,
        shipmentId: claims.sid,
        idempotencyKey: input.idempotencyKey,
        publicToken: input.publicToken,
      });
    }

    const ctx = await requireTenantAuth({ redirectOnFail: false });
    checkRateLimit(`pay-init-staff:${ctx.userId}`, 20, 60_000);
    return initiateKhaltiForShipment({
      companyId: ctx.companyId,
      companySlug: ctx.company.slug,
      shipmentId: input.shipmentId,
      idempotencyKey: input.idempotencyKey,
      initiatedByUserId: ctx.userId,
    });
  });
}

export async function recheckPaymentStatusAction(
  rawInput: z.infer<typeof recheckPaymentSchema>
) {
  return runAction(async () => {
    const input = recheckPaymentSchema.parse(rawInput);
    const ip = await resolveClientIpKey();

    if (input.publicToken) {
      checkRateLimit(`pay-recheck-pub:${ip}`, 15, 60_000);
      const claims = verifyPublicPaymentToken(input.publicToken);
      const res = await reconcileKhaltiPaymentById(input.paymentId, {
        source: "public_recheck",
      });
      if (res.companyId !== claims.cid || res.shipmentId !== claims.sid) {
        throw new ForbiddenError("Payment does not belong to this shipment");
      }
      return res;
    }

    const ctx = await getSession();
    if (!ctx || !ctx.companyId) {
      throw new ForbiddenError("Authentication required");
    }
    checkRateLimit(`pay-recheck-staff:${ctx.userId}`, 30, 60_000);
    const res = await reconcileKhaltiPaymentById(input.paymentId, {
      actorId: ctx.userId,
      source: "manual_recheck",
    });
    if (res.companyId !== ctx.companyId) {
      throw new ForbiddenError("Cross-tenant access denied");
    }
    revalidatePath(`/shipments/${res.shipmentId}`);
    revalidatePath("/shipments");
    revalidatePath("/payments");
    revalidatePath("/dashboard");
    return res;
  });
}

export async function reviewBankTransferAction(
  rawInput: z.infer<typeof reviewBankTransferSchema>
) {
  return runAction(async () => {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    checkRateLimit(`pay-review:${ctx.userId}`, 30, 60_000);
    const res = await reviewBankTransferProof(ctx, rawInput);
    revalidatePath("/payments");
    revalidatePath("/shipments");
    revalidatePath("/dashboard");
    return res;
  });
}
