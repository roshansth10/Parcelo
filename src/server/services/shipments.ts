import type {
  BookingConfirmation,
  ContentType,
  CustomerMatchRule,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  ShipmentOnlinePaymentStatus,
  ShipmentScope,
  ShipmentStatus,
} from "@prisma/client";
import type { TenantAuthContext } from "@/server/auth/context";
import { assertPermission } from "@/server/auth/context";
import type { TenantDbOrTx } from "@/server/tenant-db";
import { AppError, ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { isBranchScopedRole } from "@/server/rbac/permissions";
import { getStatusLabel } from "@/server/rbac/workflow";
import { addDays } from "@/lib/dates";
import { normalizeEmail, normalizePhone } from "@/lib/format";
import { fromMinorUnits, toMinorUnits } from "@/lib/money";
import {
  shipmentCreateSchema,
} from "@/lib/validators/shipment";
import type { z } from "zod";
import {
  getPrismaErrorCode,
  isTransientDbError,
  isUniqueConstraintError,
} from "@/server/prisma-errors";
import {
  calculateShipmentQuote,
  computeChargeableWeights,
} from "./pricing";
import { KHALTI_MIN_AMOUNT_PAISA } from "@/server/payments/khalti";
import {
  deriveSequencePeriod,
  generateTrackingNumber,
  nextSequence,
} from "./sequences";
import { writeAuditLog } from "./audit";

export type ShipmentCreateInput = z.infer<typeof shipmentCreateSchema>;

export interface CreateShipmentResult {
  id: string;
  trackingNumber: string;
  totalAmount: number;
  currency: string;
  bookingConfirmation: BookingConfirmation;
  onlinePaymentSkippedReason?: string | null;
  alreadyExisted?: boolean;
}

export interface CreateShipmentOptions {
  /** Override backoff delays (ms) between transient DB retries; primarily for tests. */
  retryDelaysMs?: readonly number[];
}

const BOOKING_TX_OPTIONS = {
  maxWait: 10_000,
  timeout: 20_000,
} as const;

const DEFAULT_TRANSIENT_RETRY_DELAYS_MS = [200, 500, 1000] as const;
const MAX_TRACKING_COLLISION_RETRIES = 3;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface ShipmentListFilters {
  q?: string;
  statuses?: ShipmentStatus[];
  dateFrom?: string;
  dateTo?: string;
  destination?: string;
  scope?: ShipmentScope;
  branchId?: string;
  paymentStatus?: PaymentStatus;
  bookingConfirmation?: BookingConfirmation;
  missingAwb?: boolean;
  partnerId?: string;
  sort?: string;
  dir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export interface ShipmentListItemDTO {
  id: string;
  trackingNumber: string;
  createdAt: string;
  senderName: string;
  senderPhone: string;
  receiverName: string;
  receiverPhone: string;
  originCity: string;
  originCountry: string;
  destinationCity: string;
  destinationCountry: string;
  scope: ShipmentScope;
  contentType: ContentType;
  serviceTypeName: string;
  weight: number;
  chargeableWeight: number;
  currency: string;
  totalAmount: number;
  amountPaid: number;
  paymentStatus: PaymentStatus;
  onlinePaymentStatus: ShipmentOnlinePaymentStatus;
  bookingConfirmation: BookingConfirmation;
  currentStatus: ShipmentStatus;
  statusLabel: string;
  originBranchId: string;
  originBranchName: string;
  destinationBranchId: string | null;
  destinationBranchName: string | null;
  currentBranchId: string | null;
  currentBranchName: string | null;
  courierPartnerName: string | null;
  awbNumber: string | null;
  customsPurpose: string | null;
}

export function derivePaymentStatus(
  amountPaid: number,
  totalAmount: number
): PaymentStatus {
  const paidMinor = toMinorUnits(amountPaid);
  const totalMinor = toMinorUnits(totalAmount);
  if (paidMinor <= 0) return "UNPAID";
  if (paidMinor >= totalMinor) return "PAID";
  return "PARTIAL";
}

export function buildShipmentWhere(
  ctx: TenantAuthContext,
  filters: ShipmentListFilters
): Prisma.ShipmentWhereInput {
  const andConditions: Prisma.ShipmentWhereInput[] = [];

  if (isBranchScopedRole(ctx.role)) {
    if (!ctx.branchId) {
      andConditions.push({ id: "__no_branch__" });
    } else {
      andConditions.push({
        OR: [
          { originBranchId: ctx.branchId },
          { destinationBranchId: ctx.branchId },
          { currentBranchId: ctx.branchId },
        ],
      });
    }
  } else if (ctx.role === "DELIVERY_AGENT") {
    andConditions.push({
      deliveryAssignments: {
        some: { agentId: ctx.userId },
      },
    });
  } else if (ctx.role === "CUSTOMER") {
    if (!ctx.customerId) {
      andConditions.push({ id: "__no_customer__" });
    } else {
      andConditions.push({
        bookingConfirmation: "CONFIRMED",
        OR: [
          { senderCustomerId: ctx.customerId },
          { receiverCustomerId: ctx.customerId },
        ],
      });
    }
  }

  if (filters.q?.trim()) {
    const q = filters.q.trim();
    andConditions.push({
      OR: [
        { trackingNumber: { contains: q, mode: "insensitive" } },
        { senderName: { contains: q, mode: "insensitive" } },
        { senderPhone: { contains: q, mode: "insensitive" } },
        { receiverName: { contains: q, mode: "insensitive" } },
        { receiverPhone: { contains: q, mode: "insensitive" } },
        { destinationCity: { contains: q, mode: "insensitive" } },
      ],
    });
  }

  if (filters.statuses && filters.statuses.length > 0) {
    andConditions.push({ currentStatus: { in: filters.statuses } });
  }

  if (filters.scope) {
    andConditions.push({ scope: filters.scope });
  }

  if (filters.paymentStatus) {
    andConditions.push({ paymentStatus: filters.paymentStatus });
  }

  if (filters.bookingConfirmation) {
    andConditions.push({ bookingConfirmation: filters.bookingConfirmation });
  }

  if (filters.branchId) {
    andConditions.push({
      OR: [
        { originBranchId: filters.branchId },
        { destinationBranchId: filters.branchId },
        { currentBranchId: filters.branchId },
      ],
    });
  }

  if (filters.destination?.trim()) {
    const dest = filters.destination.trim();
    andConditions.push({
      OR: [
        { destinationCity: { contains: dest, mode: "insensitive" } },
        { destinationCountry: { equals: dest.toUpperCase() } },
      ],
    });
  }

  if (filters.dateFrom) {
    const d = new Date(filters.dateFrom);
    if (!Number.isNaN(d.getTime())) {
      andConditions.push({ createdAt: { gte: d } });
    }
  }

  if (filters.dateTo) {
    const d = new Date(filters.dateTo);
    if (!Number.isNaN(d.getTime())) {
      d.setUTCHours(23, 59, 59, 999);
      andConditions.push({ createdAt: { lte: d } });
    }
  }

  if (filters.partnerId) {
    andConditions.push({ courierPartnerId: filters.partnerId });
  }

  if (filters.missingAwb) {
    andConditions.push({
      partnerReferences: {
        none: {
          awbNumber: { not: null },
        },
      },
    });
  }

  return andConditions.length > 0 ? { AND: andConditions } : {};
}

function buildShipmentOrderBy(
  sort?: string,
  dir: "asc" | "desc" = "desc"
): Prisma.ShipmentOrderByWithRelationInput {
  switch (sort) {
    case "trackingNumber":
      return { trackingNumber: dir };
    case "senderName":
      return { senderName: dir };
    case "receiverName":
      return { receiverName: dir };
    case "destinationCity":
      return { destinationCity: dir };
    case "weight":
      return { weight: dir };
    case "totalAmount":
      return { totalAmount: dir };
    case "currentStatus":
      return { currentStatus: dir };
    case "paymentStatus":
      return { paymentStatus: dir };
    case "createdAt":
    default:
      return { createdAt: dir };
  }
}

export async function listShipments(
  ctx: TenantAuthContext,
  filters: ShipmentListFilters = {}
) {
  assertPermission(ctx, "shipment.view");

  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 20));
  const where = buildShipmentWhere(ctx, filters);
  const orderBy = buildShipmentOrderBy(filters.sort, filters.dir ?? "desc");

  const [total, rows] = await Promise.all([
    ctx.db.shipment.count({ where }),
    ctx.db.shipment.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        serviceType: { select: { name: true } },
        originBranch: { select: { name: true } },
        destinationBranch: { select: { name: true } },
        currentBranch: { select: { name: true } },
        courierPartner: { select: { name: true } },
        customsDeclaration: { select: { purpose: true } },
        partnerReferences: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { awbNumber: true },
        },
      },
    }),
  ]);

  const items: ShipmentListItemDTO[] = rows.map((r) => ({
    id: r.id,
    trackingNumber: r.trackingNumber,
    createdAt: r.createdAt.toISOString(),
    senderName: r.senderName,
    senderPhone: r.senderPhone,
    receiverName: r.receiverName,
    receiverPhone: r.receiverPhone,
    originCity: r.originCity,
    originCountry: r.originCountry,
    destinationCity: r.destinationCity,
    destinationCountry: r.destinationCountry,
    scope: r.scope,
    contentType: r.contentType,
    serviceTypeName: r.serviceType.name,
    weight: Number(r.weight),
    chargeableWeight: Number(r.chargeableWeight),
    currency: r.currency,
    totalAmount: Number(r.totalAmount),
    amountPaid: Number(r.amountPaid),
    paymentStatus: r.paymentStatus,
    onlinePaymentStatus: r.onlinePaymentStatus,
    bookingConfirmation: r.bookingConfirmation,
    currentStatus: r.currentStatus,
    statusLabel: getStatusLabel(ctx.settings.statusWorkflow, r.currentStatus),
    originBranchId: r.originBranchId,
    originBranchName: r.originBranch.name,
    destinationBranchId: r.destinationBranchId,
    destinationBranchName: r.destinationBranch?.name ?? null,
    currentBranchId: r.currentBranchId,
    currentBranchName: r.currentBranch?.name ?? null,
    courierPartnerName: r.courierPartner?.name ?? null,
    awbNumber: r.partnerReferences[0]?.awbNumber ?? null,
    customsPurpose: r.customsDeclaration?.purpose ?? null,
  }));

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getShipmentExportRows(
  ctx: TenantAuthContext,
  filters: ShipmentListFilters = {}
): Promise<ShipmentListItemDTO[]> {
  assertPermission(ctx, "shipment.export");
  const where = buildShipmentWhere(ctx, filters);
  const orderBy = buildShipmentOrderBy(filters.sort, filters.dir ?? "desc");

  const rows = await ctx.db.shipment.findMany({
    where,
    orderBy,
    take: 10_000,
    include: {
      serviceType: { select: { name: true } },
      originBranch: { select: { name: true } },
      destinationBranch: { select: { name: true } },
      currentBranch: { select: { name: true } },
      courierPartner: { select: { name: true } },
      customsDeclaration: { select: { purpose: true } },
      partnerReferences: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { awbNumber: true },
      },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    trackingNumber: r.trackingNumber,
    createdAt: r.createdAt.toISOString(),
    senderName: r.senderName,
    senderPhone: r.senderPhone,
    receiverName: r.receiverName,
    receiverPhone: r.receiverPhone,
    originCity: r.originCity,
    originCountry: r.originCountry,
    destinationCity: r.destinationCity,
    destinationCountry: r.destinationCountry,
    scope: r.scope,
    contentType: r.contentType,
    serviceTypeName: r.serviceType.name,
    weight: Number(r.weight),
    chargeableWeight: Number(r.chargeableWeight),
    currency: r.currency,
    totalAmount: Number(r.totalAmount),
    amountPaid: Number(r.amountPaid),
    paymentStatus: r.paymentStatus,
    onlinePaymentStatus: r.onlinePaymentStatus,
    bookingConfirmation: r.bookingConfirmation,
    currentStatus: r.currentStatus,
    statusLabel: getStatusLabel(ctx.settings.statusWorkflow, r.currentStatus),
    originBranchId: r.originBranchId,
    originBranchName: r.originBranch.name,
    destinationBranchId: r.destinationBranchId,
    destinationBranchName: r.destinationBranch?.name ?? null,
    currentBranchId: r.currentBranchId,
    currentBranchName: r.currentBranch?.name ?? null,
    courierPartnerName: r.courierPartner?.name ?? null,
    awbNumber: r.partnerReferences[0]?.awbNumber ?? null,
    customsPurpose: r.customsDeclaration?.purpose ?? null,
  }));
}

async function matchOrCreateCustomer(
  tx: TenantDbOrTx,
  companyId: string,
  matchRule: CustomerMatchRule,
  party: {
    customerId?: string | null;
    name: string;
    phone: string;
    email?: string | null;
    address: string;
    city: string;
    country: string;
    postalCode?: string | null;
  }
): Promise<string> {
  if (party.customerId) {
    const existing = await tx.customer.findUnique({
      where: { id: party.customerId },
    });
    if (!existing) {
      throw new ValidationError("Referenced customer does not exist");
    }
    return existing.id;
  }

  const phoneNorm = normalizePhone(party.phone);
  const emailNorm = normalizeEmail(party.email);

  if (matchRule !== "NONE") {
    const orClauses: Prisma.CustomerWhereInput[] = [];
    if (
      (matchRule === "PHONE" || matchRule === "PHONE_OR_EMAIL") &&
      phoneNorm.length >= 5
    ) {
      orClauses.push({ phoneNormalized: phoneNorm });
    }
    if (
      (matchRule === "EMAIL" || matchRule === "PHONE_OR_EMAIL") &&
      emailNorm
    ) {
      orClauses.push({ emailNormalized: emailNorm });
    }

    if (orClauses.length > 0) {
      const matched = await tx.customer.findFirst({
        where: { OR: orClauses },
        orderBy: { createdAt: "asc" },
      });
      if (matched) {
        return matched.id;
      }
    }
  }

  const created = await tx.customer.create({
    data: {
      companyId,
      type: "INDIVIDUAL",
      name: party.name.trim(),
      phone: party.phone.trim(),
      phoneNormalized: phoneNorm || party.phone.trim(),
      email: party.email?.trim() || null,
      emailNormalized: emailNorm,
      addresses: {
        create: {
          companyId,
          label: "Primary",
          line1: party.address.trim(),
          city: party.city.trim(),
          postalCode: party.postalCode?.trim() || null,
          country: party.country.toUpperCase(),
          isDefault: true,
        },
      },
    },
    select: { id: true },
  });

  return created.id;
}

export async function createShipment(
  ctx: TenantAuthContext,
  rawInput: ShipmentCreateInput,
  options?: CreateShipmentOptions
): Promise<CreateShipmentResult> {
  assertPermission(ctx, "shipment.create");
  const input = shipmentCreateSchema.parse(rawInput);

  if (isBranchScopedRole(ctx.role) && ctx.branchId) {
    if (input.originBranchId !== ctx.branchId) {
      throw new ForbiddenError(
        "Branch-scoped users can only book shipments from their assigned branch"
      );
    }
  }

  const idempotencyKey = input.idempotencyKey?.trim() || null;
  const retryDelaysMs =
    options?.retryDelaysMs ?? DEFAULT_TRANSIENT_RETRY_DELAYS_MS;

  const { chargeableWeight } = computeChargeableWeights({
    weight: input.weight,
    length: input.length,
    width: input.width,
    height: input.height,
    volumetricDivisor: ctx.settings.volumetricDivisor,
  });

  const senderPhoneNorm = normalizePhone(input.senderPhone);
  const receiverPhoneNorm = normalizePhone(input.receiverPhone);
  const senderEmailNorm = normalizeEmail(input.senderEmail);
  const receiverEmailNorm = normalizeEmail(input.receiverEmail);
  const partiesMightCollide =
    !input.senderCustomerId &&
    !input.receiverCustomerId &&
    ctx.settings.customerMatchRule !== "NONE" &&
    ((senderPhoneNorm.length >= 5 && senderPhoneNorm === receiverPhoneNorm) ||
      (Boolean(senderEmailNorm) && senderEmailNorm === receiverEmailNorm));

  const runBookingTransaction = (): Promise<CreateShipmentResult> =>
    ctx.db.$transaction(async (tx) => {
      const uniqueDocFileIds =
        input.documents.length > 0
          ? Array.from(new Set(input.documents.map((d) => d.fileId)))
          : [];

      // Fetch all prerequisite records + idempotency check in parallel
      const [
        existingShipment,
        originBranch,
        destBranch,
        partner,
        serviceType,
        candidateRates,
        files,
        pickup,
        tenantPaymentSettings,
      ] = await Promise.all([
        idempotencyKey
          ? tx.shipment.findFirst({
              where: { idempotencyKey },
              select: {
                id: true,
                trackingNumber: true,
                totalAmount: true,
                currency: true,
                bookingConfirmation: true,
              },
            })
          : Promise.resolve(null),
        tx.branch.findUnique({ where: { id: input.originBranchId } }),
        input.destinationBranchId
          ? tx.branch.findUnique({ where: { id: input.destinationBranchId } })
          : Promise.resolve(null),
        input.courierPartnerId
          ? tx.courierPartner.findUnique({
              where: { id: input.courierPartnerId },
            })
          : Promise.resolve(null),
        tx.serviceType.findUnique({ where: { id: input.serviceTypeId } }),
        tx.shippingRate.findMany({
          where: {
            scope: input.scope,
            serviceTypeId: input.serviceTypeId,
            isActive: true,
            minWeight: { lte: chargeableWeight },
            maxWeight: { gte: chargeableWeight },
          },
          orderBy: { createdAt: "desc" },
        }),
        uniqueDocFileIds.length > 0
          ? tx.storedFile.findMany({
              where: { id: { in: uniqueDocFileIds } },
              select: { id: true },
            })
          : Promise.resolve([]),
        input.pickupRequestId
          ? tx.pickupRequest.findUnique({
              where: { id: input.pickupRequestId },
              select: { id: true },
            })
          : Promise.resolve(null),
        tx.tenantPaymentSettings.findUnique({
          where: { companyId: ctx.companyId },
          select: {
            requirePaymentBeforeConfirm: true,
          },
        }),
      ]);

      // Idempotent fast-path: return the previously created shipment
      if (existingShipment) {
        return {
          id: existingShipment.id,
          trackingNumber: existingShipment.trackingNumber,
          totalAmount: Number(existingShipment.totalAmount),
          currency: existingShipment.currency,
          bookingConfirmation: existingShipment.bookingConfirmation,
          alreadyExisted: true,
        };
      }

      if (!originBranch || !originBranch.isActive) {
        throw new ValidationError("Origin branch is invalid or inactive", {
          originBranchId: ["Select an active origin branch"],
        });
      }

      let destinationBranchId: string | null = null;
      if (input.destinationBranchId) {
        if (!destBranch || !destBranch.isActive) {
          throw new ValidationError(
            "Destination branch is invalid or inactive",
            {
              destinationBranchId: ["Select an active destination branch"],
            }
          );
        }
        destinationBranchId = destBranch.id;
      }

      let courierPartnerId: string | null = null;
      if (input.courierPartnerId) {
        if (!partner || !partner.isActive) {
          throw new ValidationError(
            "Selected courier partner is invalid or inactive",
            {
              courierPartnerId: ["Select an active courier partner"],
            }
          );
        }
        courierPartnerId = partner.id;
      }

      if (!serviceType || !serviceType.isActive) {
        throw new ValidationError("Invalid service type", {
          serviceTypeId: ["Select an active service type"],
        });
      }

      if (uniqueDocFileIds.length > 0 && files.length !== uniqueDocFileIds.length) {
        throw new ValidationError("One or more uploaded documents are invalid");
      }

      if (input.pickupRequestId && !pickup) {
        throw new ValidationError("Referenced pickup request not found");
      }

      // Server-side pricing computation using preloaded serviceType & rates (0 extra queries)
      const quote = await calculateShipmentQuote({
        db: tx,
        settings: ctx.settings,
        allowPriceOverride: ctx.permissions.has("shipment.price.override"),
        preloadedServiceType: serviceType,
        preloadedRates: candidateRates,
        input: {
          scope: input.scope,
          serviceTypeId: input.serviceTypeId,
          destinationCountry: input.destinationCountry,
          destinationCity: input.destinationCity,
          weight: input.weight,
          length: input.length,
          width: input.width,
          height: input.height,
          additionalCharges: input.additionalCharges,
          discount: input.discount,
          manualBaseCharge: input.manualBaseCharge,
        },
      });

      const amountPaidMinor = toMinorUnits(input.amountPaid ?? 0);
      const totalMinor = toMinorUnits(quote.totalAmount);
      if (amountPaidMinor > totalMinor) {
        throw new ValidationError("Amount paid cannot exceed total amount", {
          amountPaid: ["Amount paid exceeds total shipment charge"],
        });
      }
      const amountPaid = fromMinorUnits(amountPaidMinor);
      const paymentStatus = derivePaymentStatus(amountPaid, quote.totalAmount);

      if (amountPaidMinor > 0 && !input.paymentMethod) {
        throw new ValidationError(
          "Select a payment method when recording an initial payment",
          { paymentMethod: ["Payment method is required"] }
        );
      }

      // Pay-first confirmation gating (server-computed amount & tenant setting)
      const isCashAtCounter =
        input.paymentCollectionMode === "CASH_AT_COUNTER" ||
        (amountPaidMinor > 0 && input.paymentMethod === "CASH") ||
        amountPaidMinor >= totalMinor;
      const isCodOrCredit =
        input.paymentCollectionMode === "COD" ||
        input.paymentMethod === "CREDIT_ACCOUNT";
      const requirePayBeforeConfirm = Boolean(
        tenantPaymentSettings?.requirePaymentBeforeConfirm
      );

      let bookingConfirmation: BookingConfirmation = "CONFIRMED";
      let onlinePaymentSkippedReason: string | null = null;
      if (requirePayBeforeConfirm) {
        if (quote.currency.toUpperCase() !== "NPR") {
          onlinePaymentSkippedReason = "NON_NPR";
        } else if (totalMinor < KHALTI_MIN_AMOUNT_PAISA) {
          onlinePaymentSkippedReason = "BELOW_MIN_AMOUNT";
        } else if (isCodOrCredit) {
          onlinePaymentSkippedReason = "COD";
        } else if (isCashAtCounter) {
          onlinePaymentSkippedReason = "CASH_AT_COUNTER";
        } else {
          bookingConfirmation = "PENDING_PAYMENT";
        }
      }

      const now = new Date();
      const senderParty = {
        customerId: input.senderCustomerId || null,
        name: input.senderName,
        phone: input.senderPhone,
        email: input.senderEmail,
        address: input.senderAddress,
        city: input.senderCity,
        country: input.senderCountry,
      };
      const receiverParty = {
        customerId: input.receiverCustomerId || null,
        name: input.receiverName,
        phone: input.receiverPhone,
        email: input.receiverEmail,
        address: input.receiverAddress,
        city: input.receiverCity,
        country: input.receiverCountry,
        postalCode: input.receiverPostalCode,
      };

      // Resolve sender/receiver customers and tracking number
      let senderCustomerId: string;
      let receiverCustomerId: string;
      let trackingNumber: string;

      if (partiesMightCollide) {
        senderCustomerId = await matchOrCreateCustomer(
          tx,
          ctx.companyId,
          ctx.settings.customerMatchRule,
          senderParty
        );
        [receiverCustomerId, trackingNumber] = await Promise.all([
          matchOrCreateCustomer(
            tx,
            ctx.companyId,
            ctx.settings.customerMatchRule,
            receiverParty
          ),
          generateTrackingNumber(
            tx,
            ctx.companyId,
            ctx.settings,
            originBranch.code,
            now
          ),
        ]);
      } else {
        [senderCustomerId, receiverCustomerId, trackingNumber] =
          await Promise.all([
            matchOrCreateCustomer(
              tx,
              ctx.companyId,
              ctx.settings.customerMatchRule,
              senderParty
            ),
            matchOrCreateCustomer(
              tx,
              ctx.companyId,
              ctx.settings.customerMatchRule,
              receiverParty
            ),
            generateTrackingNumber(
              tx,
              ctx.companyId,
              ctx.settings,
              originBranch.code,
              now
            ),
          ]);
      }

      const estimatedDeliveryDate = addDays(now, serviceType.estimatedDaysMax);

      const shipment = await tx.shipment.create({
        data: {
          companyId: ctx.companyId,
          trackingNumber,
          idempotencyKey,
          scope: input.scope,
          contentType: input.contentType,
          serviceTypeId: serviceType.id,
          originBranchId: originBranch.id,
          destinationBranchId,
          currentBranchId: originBranch.id,
          originCity: originBranch.city,
          originCountry: originBranch.country,
          destinationCity: input.destinationCity.trim(),
          destinationCountry: input.destinationCountry.toUpperCase(),
          senderCustomerId,
          senderName: input.senderName.trim(),
          senderPhone: input.senderPhone.trim(),
          senderEmail: input.senderEmail?.trim() || null,
          senderAddress: input.senderAddress.trim(),
          senderCity: input.senderCity.trim(),
          senderCountry: input.senderCountry.toUpperCase(),
          receiverCustomerId,
          receiverName: input.receiverName.trim(),
          receiverPhone: input.receiverPhone.trim(),
          receiverEmail: input.receiverEmail?.trim() || null,
          receiverAddress: input.receiverAddress.trim(),
          receiverCity: input.receiverCity.trim(),
          receiverCountry: input.receiverCountry.toUpperCase(),
          receiverPostalCode: input.receiverPostalCode?.trim() || null,
          weight: quote.actualWeight,
          chargeableWeight: quote.chargeableWeight,
          length: input.length ?? null,
          width: input.width ?? null,
          height: input.height ?? null,
          pieces: input.pieces,
          declaredValue: input.declaredValue ?? null,
          specialInstructions: input.specialInstructions?.trim() || null,
          currency: quote.currency,
          baseCharge: quote.baseCharge,
          additionalChargesTotal: quote.additionalChargesTotal,
          discount: quote.discount,
          taxAmount: quote.taxAmount,
          totalAmount: quote.totalAmount,
          amountPaid,
          paymentMethod: (input.paymentMethod as PaymentMethod | null) ?? null,
          paymentStatus,
          bookingConfirmation,
          currentStatus: "BOOKED",
          estimatedDeliveryDate,
          courierPartnerId,
          createdById: ctx.userId,
        },
        select: {
          id: true,
          trackingNumber: true,
          scope: true,
        },
      });

      // Charges breakdown
      const chargeRows: Prisma.ShipmentChargeCreateManyInput[] = [
        {
          companyId: ctx.companyId,
          shipmentId: shipment.id,
          type: "BASE",
          label: quote.matchedRateName
            ? `Base Freight (${quote.matchedRateName})`
            : "Base Freight (Manual)",
          amount: quote.baseCharge,
        },
      ];
      if (quote.handlingFee > 0) {
        chargeRows.push({
          companyId: ctx.companyId,
          shipmentId: shipment.id,
          type: "HANDLING",
          label: `${serviceType.name} Handling Fee`,
          amount: quote.handlingFee,
        });
      }
      for (const ch of input.additionalCharges) {
        if (ch.amount > 0) {
          chargeRows.push({
            companyId: ctx.companyId,
            shipmentId: shipment.id,
            type: ch.type,
            label: ch.label.trim(),
            amount: ch.amount,
          });
        }
      }

      // Execute all independent post-shipment inserts inside the same transaction
      const postWrites: Array<Promise<unknown>> = [
        tx.shipmentCharge.createMany({ data: chargeRows }),
        tx.shipmentEvent.create({
          data: {
            companyId: ctx.companyId,
            shipmentId: shipment.id,
            status: "BOOKED",
            location: `${originBranch.name}, ${originBranch.city}`,
            branchId: originBranch.id,
            remarks: "Shipment booked",
            isPublic: true,
            createdById: ctx.userId,
          },
        }),
        writeAuditLog(tx, {
          companyId: ctx.companyId,
          actorId: ctx.userId,
          action: "shipment.created",
          entityType: "Shipment",
          entityId: shipment.id,
          metadata: {
            trackingNumber: shipment.trackingNumber,
            scope: shipment.scope,
            totalAmount: quote.totalAmount,
            bookingConfirmation,
          },
        }),
      ];

      if (input.items.length > 0) {
        postWrites.push(
          tx.shipmentItem.createMany({
            data: input.items.map((item) => ({
              companyId: ctx.companyId,
              shipmentId: shipment.id,
              description: item.description.trim(),
              quantity: item.quantity,
              unitValue: item.unitValue,
              hsCode: item.hsCode?.trim() || null,
              originCountry: item.originCountry?.toUpperCase() || null,
              weight: item.weight ?? null,
            })),
          })
        );
      }

      if (
        input.scope === "INTERNATIONAL" &&
        input.customsPurpose &&
        input.customsContentsDescription
      ) {
        postWrites.push(
          tx.customsDeclaration.create({
            data: {
              companyId: ctx.companyId,
              shipmentId: shipment.id,
              purpose: input.customsPurpose,
              contentsDescription: input.customsContentsDescription.trim(),
              declaredValue: input.declaredValue ?? 0,
              currency: quote.currency,
              incoterm: input.customsIncoterm?.trim() || null,
            },
          })
        );
      }

      if (courierPartnerId) {
        postWrites.push(
          tx.partnerTrackingReference.create({
            data: {
              companyId: ctx.companyId,
              shipmentId: shipment.id,
              partnerId: courierPartnerId,
              awbNumber: input.awbNumber?.trim() || null,
            },
          })
        );
      }

      if (input.documents.length > 0) {
        postWrites.push(
          tx.shipmentDocument.createMany({
            data: input.documents.map((doc) => ({
              companyId: ctx.companyId,
              shipmentId: shipment.id,
              fileId: doc.fileId,
              type: doc.type,
              uploadedById: ctx.userId,
            })),
          }),
          tx.storedFile.updateMany({
            where: { id: { in: uniqueDocFileIds } },
            data: { attachedAt: now },
          })
        );
      }

      if (amountPaidMinor > 0 && input.paymentMethod) {
        postWrites.push(
          tx.payment.create({
            data: {
              companyId: ctx.companyId,
              shipmentId: shipment.id,
              amount: amountPaid,
              method: input.paymentMethod,
              reference: input.paymentReference?.trim() || null,
              receivedById: ctx.userId,
              receivedAt: now,
              notes: "Initial booking payment",
            },
          })
        );
      }

      if (input.pickupRequestId) {
        postWrites.push(
          tx.pickupRequest.update({
            where: { id: input.pickupRequestId },
            data: {
              status: "COMPLETED",
              shipmentId: shipment.id,
            },
          })
        );
      }

      await Promise.all(postWrites);

      return {
        id: shipment.id,
        trackingNumber: shipment.trackingNumber,
        totalAmount: quote.totalAmount,
        currency: quote.currency,
        bookingConfirmation,
        onlinePaymentSkippedReason,
        alreadyExisted: false,
      };
    }, BOOKING_TX_OPTIONS);

  let transientAttempt = 0;
  let trackingCollisionAttempt = 0;

  while (true) {
    try {
      return await runBookingTransaction();
    } catch (err) {
      // Concurrent double-submit with the same idempotencyKey: return existing shipment
      if (idempotencyKey && isUniqueConstraintError(err, "idempotencyKey")) {
        const existing = await ctx.db.shipment.findFirst({
          where: { idempotencyKey },
          select: {
            id: true,
            trackingNumber: true,
            totalAmount: true,
            currency: true,
            bookingConfirmation: true,
          },
        });
        if (existing) {
          return {
            id: existing.id,
            trackingNumber: existing.trackingNumber,
            totalAmount: Number(existing.totalAmount),
            currency: existing.currency,
            bookingConfirmation: existing.bookingConfirmation,
            alreadyExisted: true,
          };
        }
      }

      // Unique-constraint race on trackingNumber: advance sequence past collision and retry
      if (
        isUniqueConstraintError(err, "trackingNumber") &&
        trackingCollisionAttempt < MAX_TRACKING_COLLISION_RETRIES
      ) {
        trackingCollisionAttempt += 1;
        console.warn(
          "[createShipment] Tracking number collision, advancing sequence and retrying",
          {
            attempt: trackingCollisionAttempt,
            companyId: ctx.companyId,
          }
        );
        await nextSequence(
          ctx.db,
          ctx.companyId,
          "TRACKING",
          deriveSequencePeriod(ctx.settings.trackingFormat, new Date())
        );
        continue;
      }

      // Safe retry on transient DB connection errors (P1001, P1002, P1008, P1017)
      if (
        isTransientDbError(err) &&
        transientAttempt < retryDelaysMs.length
      ) {
        const delayMs = retryDelaysMs[transientAttempt] ?? 0;
        transientAttempt += 1;
        console.warn(
          "[createShipment] Transient DB connection error on booking write; retrying",
          {
            attempt: transientAttempt,
            maxRetries: retryDelaysMs.length,
            code: getPrismaErrorCode(err),
            delayMs,
            companyId: ctx.companyId,
            idempotencyKey,
          }
        );
        if (delayMs > 0) {
          await sleep(delayMs);
        }
        continue;
      }

      if (!(err instanceof AppError)) {
        console.error("[createShipment] Booking write failed", {
          code: getPrismaErrorCode(err),
          companyId: ctx.companyId,
          idempotencyKey,
          message: err instanceof Error ? err.message : String(err),
        });
      }
      throw err;
    }
  }
}

export async function updateShipment(
  ctx: TenantAuthContext,
  shipmentId: string,
  rawInput: ShipmentCreateInput
) {
  assertPermission(ctx, "shipment.update");
  const input = shipmentCreateSchema.parse(rawInput);

  return ctx.db.$transaction(async (tx) => {
    const existing = await tx.shipment.findUnique({
      where: { id: shipmentId },
    });
    if (!existing) {
      throw new NotFoundError("Shipment not found");
    }

    if (
      isBranchScopedRole(ctx.role) &&
      ctx.branchId &&
      existing.originBranchId !== ctx.branchId &&
      existing.currentBranchId !== ctx.branchId
    ) {
      throw new ForbiddenError("Branch access denied");
    }

    if (
      !["BOOKED", "RECEIVED", "PROCESSING"].includes(existing.currentStatus)
    ) {
      throw new ValidationError(
        `Shipment cannot be edited once it reaches ${existing.currentStatus}`
      );
    }

    const originBranch = await tx.branch.findUnique({
      where: { id: input.originBranchId },
    });
    if (!originBranch || !originBranch.isActive) {
      throw new ValidationError("Origin branch is invalid or inactive");
    }

    let destinationBranchId: string | null = null;
    if (input.destinationBranchId) {
      const destBranch = await tx.branch.findUnique({
        where: { id: input.destinationBranchId },
      });
      if (!destBranch || !destBranch.isActive) {
        throw new ValidationError("Destination branch is invalid or inactive");
      }
      destinationBranchId = destBranch.id;
    }

    let courierPartnerId: string | null = null;
    if (input.courierPartnerId) {
      const partner = await tx.courierPartner.findUnique({
        where: { id: input.courierPartnerId },
      });
      if (!partner || !partner.isActive) {
        throw new ValidationError("Courier partner is invalid or inactive");
      }
      courierPartnerId = partner.id;
    }

    const serviceType = await tx.serviceType.findUnique({
      where: { id: input.serviceTypeId },
    });
    if (!serviceType || !serviceType.isActive) {
      throw new ValidationError("Service type is invalid or inactive");
    }

    const quote = await calculateShipmentQuote({
      db: tx,
      settings: ctx.settings,
      allowPriceOverride: ctx.permissions.has("shipment.price.override"),
      input: {
        scope: input.scope,
        serviceTypeId: input.serviceTypeId,
        destinationCountry: input.destinationCountry,
        destinationCity: input.destinationCity,
        weight: input.weight,
        length: input.length,
        width: input.width,
        height: input.height,
        additionalCharges: input.additionalCharges,
        discount: input.discount,
        manualBaseCharge: input.manualBaseCharge,
      },
    });

    const amountPaid = Number(existing.amountPaid);
    const paymentStatus = derivePaymentStatus(amountPaid, quote.totalAmount);

    const updated = await tx.shipment.update({
      where: { id: shipmentId },
      data: {
        scope: input.scope,
        contentType: input.contentType,
        serviceTypeId: serviceType.id,
        originBranchId: originBranch.id,
        destinationBranchId,
        originCity: originBranch.city,
        originCountry: originBranch.country,
        destinationCity: input.destinationCity.trim(),
        destinationCountry: input.destinationCountry.toUpperCase(),
        senderName: input.senderName.trim(),
        senderPhone: input.senderPhone.trim(),
        senderEmail: input.senderEmail?.trim() || null,
        senderAddress: input.senderAddress.trim(),
        senderCity: input.senderCity.trim(),
        senderCountry: input.senderCountry.toUpperCase(),
        receiverName: input.receiverName.trim(),
        receiverPhone: input.receiverPhone.trim(),
        receiverEmail: input.receiverEmail?.trim() || null,
        receiverAddress: input.receiverAddress.trim(),
        receiverCity: input.receiverCity.trim(),
        receiverCountry: input.receiverCountry.toUpperCase(),
        receiverPostalCode: input.receiverPostalCode?.trim() || null,
        weight: quote.actualWeight,
        chargeableWeight: quote.chargeableWeight,
        length: input.length ?? null,
        width: input.width ?? null,
        height: input.height ?? null,
        pieces: input.pieces,
        declaredValue: input.declaredValue ?? null,
        specialInstructions: input.specialInstructions?.trim() || null,
        baseCharge: quote.baseCharge,
        additionalChargesTotal: quote.additionalChargesTotal,
        discount: quote.discount,
        taxAmount: quote.taxAmount,
        totalAmount: quote.totalAmount,
        paymentStatus,
        courierPartnerId,
      },
    });

    await tx.shipmentCharge.deleteMany({ where: { shipmentId } });
    const chargeRows: Prisma.ShipmentChargeCreateManyInput[] = [
      {
        companyId: ctx.companyId,
        shipmentId,
        type: "BASE",
        label: quote.matchedRateName
          ? `Base Freight (${quote.matchedRateName})`
          : "Base Freight (Manual)",
        amount: quote.baseCharge,
      },
    ];
    if (quote.handlingFee > 0) {
      chargeRows.push({
        companyId: ctx.companyId,
        shipmentId,
        type: "HANDLING",
        label: `${serviceType.name} Handling Fee`,
        amount: quote.handlingFee,
      });
    }
    for (const ch of input.additionalCharges) {
      if (ch.amount > 0) {
        chargeRows.push({
          companyId: ctx.companyId,
          shipmentId,
          type: ch.type,
          label: ch.label.trim(),
          amount: ch.amount,
        });
      }
    }
    await tx.shipmentCharge.createMany({ data: chargeRows });

    await tx.shipmentItem.deleteMany({ where: { shipmentId } });
    if (input.items.length > 0) {
      await tx.shipmentItem.createMany({
        data: input.items.map((item) => ({
          companyId: ctx.companyId,
          shipmentId,
          description: item.description.trim(),
          quantity: item.quantity,
          unitValue: item.unitValue,
          hsCode: item.hsCode?.trim() || null,
          originCountry: item.originCountry?.toUpperCase() || null,
          weight: item.weight ?? null,
        })),
      });
    }

    if (
      input.scope === "INTERNATIONAL" &&
      input.customsPurpose &&
      input.customsContentsDescription
    ) {
      await tx.customsDeclaration.upsert({
        where: { shipmentId },
        create: {
          companyId: ctx.companyId,
          shipmentId,
          purpose: input.customsPurpose,
          contentsDescription: input.customsContentsDescription.trim(),
          declaredValue: input.declaredValue ?? 0,
          currency: quote.currency,
          incoterm: input.customsIncoterm?.trim() || null,
        },
        update: {
          purpose: input.customsPurpose,
          contentsDescription: input.customsContentsDescription.trim(),
          declaredValue: input.declaredValue ?? 0,
          incoterm: input.customsIncoterm?.trim() || null,
        },
      });
    }

    await writeAuditLog(tx, {
      companyId: ctx.companyId,
      actorId: ctx.userId,
      action: "shipment.updated",
      entityType: "Shipment",
      entityId: shipmentId,
      metadata: {
        trackingNumber: existing.trackingNumber,
        totalAmount: quote.totalAmount,
      },
    });

    return {
      id: updated.id,
      trackingNumber: updated.trackingNumber,
      totalAmount: quote.totalAmount,
    };
  });
}

export async function getShipmentById(
  ctx: TenantAuthContext,
  shipmentId: string
) {
  if (ctx.role !== "CUSTOMER") {
    assertPermission(ctx, "shipment.view");
  }

  const shipment = await ctx.db.shipment.findUnique({
    where: { id: shipmentId },
    include: {
      serviceType: true,
      originBranch: true,
      destinationBranch: true,
      currentBranch: true,
      courierPartner: true,
      createdBy: { select: { id: true, name: true, email: true } },
      items: { orderBy: { createdAt: "asc" } },
      charges: { orderBy: { createdAt: "asc" } },
      events: {
        orderBy: { createdAt: "desc" },
        include: {
          createdBy: { select: { id: true, name: true } },
          branch: { select: { id: true, name: true } },
        },
      },
      documents: {
        orderBy: { createdAt: "desc" },
        include: {
          file: true,
          uploadedBy: { select: { id: true, name: true } },
        },
      },
      payments: {
        orderBy: { receivedAt: "desc" },
        include: {
          receivedBy: { select: { id: true, name: true } },
        },
      },
      customsDeclaration: true,
      partnerReferences: {
        orderBy: { createdAt: "desc" },
        include: { partner: true },
      },
      deliveryAssignments: {
        orderBy: { assignedAt: "desc" },
        include: {
          agent: { select: { id: true, name: true, phone: true } },
          assignedBy: { select: { id: true, name: true } },
          branch: { select: { id: true, name: true } },
          attempts: { orderBy: { createdAt: "desc" } },
          proof: true,
        },
      },
    },
  });

  if (!shipment) {
    throw new NotFoundError("Shipment not found");
  }

  if (ctx.role === "CUSTOMER") {
    if (
      !ctx.customerId ||
      (shipment.senderCustomerId !== ctx.customerId &&
        shipment.receiverCustomerId !== ctx.customerId)
    ) {
      throw new NotFoundError("Shipment not found");
    }
  } else if (isBranchScopedRole(ctx.role)) {
    const inScope =
      ctx.branchId &&
      (shipment.originBranchId === ctx.branchId ||
        shipment.destinationBranchId === ctx.branchId ||
        shipment.currentBranchId === ctx.branchId);
    if (!inScope) {
      throw new ForbiddenError("Branch access denied");
    }
  }

  const auditLogs =
    ctx.role !== "CUSTOMER"
      ? await ctx.db.auditLog.findMany({
          where: { entityType: "Shipment", entityId: shipment.id },
          orderBy: { createdAt: "desc" },
          take: 50,
          include: { actor: { select: { id: true, name: true } } },
        })
      : [];

  return {
    id: shipment.id,
    trackingNumber: shipment.trackingNumber,
    scope: shipment.scope,
    contentType: shipment.contentType,
    serviceTypeId: shipment.serviceTypeId,
    serviceTypeName: shipment.serviceType.name,
    originBranchId: shipment.originBranchId,
    originBranchName: shipment.originBranch.name,
    originBranchCode: shipment.originBranch.code,
    destinationBranchId: shipment.destinationBranchId,
    destinationBranchName: shipment.destinationBranch?.name ?? null,
    currentBranchId: shipment.currentBranchId,
    currentBranchName: shipment.currentBranch?.name ?? null,
    originCity: shipment.originCity,
    originCountry: shipment.originCountry,
    destinationCity: shipment.destinationCity,
    destinationCountry: shipment.destinationCountry,
    senderCustomerId: shipment.senderCustomerId,
    senderName: shipment.senderName,
    senderPhone: shipment.senderPhone,
    senderEmail: shipment.senderEmail,
    senderAddress: shipment.senderAddress,
    senderCity: shipment.senderCity,
    senderCountry: shipment.senderCountry,
    receiverCustomerId: shipment.receiverCustomerId,
    receiverName: shipment.receiverName,
    receiverPhone: shipment.receiverPhone,
    receiverEmail: shipment.receiverEmail,
    receiverAddress: shipment.receiverAddress,
    receiverCity: shipment.receiverCity,
    receiverCountry: shipment.receiverCountry,
    receiverPostalCode: shipment.receiverPostalCode,
    weight: Number(shipment.weight),
    chargeableWeight: Number(shipment.chargeableWeight),
    length: shipment.length ? Number(shipment.length) : null,
    width: shipment.width ? Number(shipment.width) : null,
    height: shipment.height ? Number(shipment.height) : null,
    pieces: shipment.pieces,
    declaredValue: shipment.declaredValue
      ? Number(shipment.declaredValue)
      : null,
    specialInstructions: shipment.specialInstructions,
    currency: shipment.currency,
    baseCharge: Number(shipment.baseCharge),
    additionalChargesTotal: Number(shipment.additionalChargesTotal),
    discount: Number(shipment.discount),
    taxAmount: Number(shipment.taxAmount),
    totalAmount: Number(shipment.totalAmount),
    amountPaid: Number(shipment.amountPaid),
    paymentMethod: shipment.paymentMethod,
    paymentStatus: shipment.paymentStatus,
    onlinePaymentStatus: shipment.onlinePaymentStatus,
    bookingConfirmation: shipment.bookingConfirmation,
    currentStatus: shipment.currentStatus,
    statusLabel: getStatusLabel(
      ctx.settings.statusWorkflow,
      shipment.currentStatus
    ),
    estimatedDeliveryDate:
      shipment.estimatedDeliveryDate?.toISOString() ?? null,
    deliveredAt: shipment.deliveredAt?.toISOString() ?? null,
    cancelledAt: shipment.cancelledAt?.toISOString() ?? null,
    cancelReason: shipment.cancelReason,
    courierPartnerId: shipment.courierPartnerId,
    courierPartnerName: shipment.courierPartner?.name ?? null,
    createdByName: shipment.createdBy.name,
    createdAt: shipment.createdAt.toISOString(),
    updatedAt: shipment.updatedAt.toISOString(),
    items: shipment.items.map((it) => ({
      id: it.id,
      description: it.description,
      quantity: it.quantity,
      unitValue: Number(it.unitValue),
      hsCode: it.hsCode,
      originCountry: it.originCountry,
      weight: it.weight ? Number(it.weight) : null,
    })),
    charges: shipment.charges.map((ch) => ({
      id: ch.id,
      type: ch.type,
      label: ch.label,
      amount: Number(ch.amount),
    })),
    events: shipment.events
      .filter((ev) => (ctx.role === "CUSTOMER" ? ev.isPublic : true))
      .map((ev) => ({
        id: ev.id,
        status: ev.status,
        statusLabel: getStatusLabel(ctx.settings.statusWorkflow, ev.status),
        location: ev.location,
        branchName: ev.branch?.name ?? null,
        remarks: ctx.role === "CUSTOMER" ? null : ev.remarks,
        isPublic: ev.isPublic,
        createdByName: ev.createdBy?.name ?? "System",
        createdAt: ev.createdAt.toISOString(),
      })),
    documents: shipment.documents.map((d) => ({
      id: d.id,
      fileId: d.fileId,
      type: d.type,
      originalName: d.file.originalName,
      mimeType: d.file.mimeType,
      size: d.file.size,
      uploadedByName: d.uploadedBy.name,
      createdAt: d.createdAt.toISOString(),
    })),
    payments: shipment.payments.map((p) => ({
      id: p.id,
      amount: Number(p.amount),
      method: p.method,
      reference: p.reference,
      receivedByName: p.receivedBy.name,
      receivedAt: p.receivedAt.toISOString(),
      notes: p.notes,
    })),
    customsDeclaration: shipment.customsDeclaration
      ? {
          id: shipment.customsDeclaration.id,
          purpose: shipment.customsDeclaration.purpose,
          contentsDescription:
            shipment.customsDeclaration.contentsDescription,
          declaredValue: Number(shipment.customsDeclaration.declaredValue),
          currency: shipment.customsDeclaration.currency,
          incoterm: shipment.customsDeclaration.incoterm,
        }
      : null,
    partnerReferences: shipment.partnerReferences.map((pr) => ({
      id: pr.id,
      partnerId: pr.partnerId,
      partnerName: pr.partner.name,
      partnerCode: pr.partner.code,
      trackingUrlTemplate: pr.partner.trackingUrlTemplate,
      integrationProvider: pr.partner.integrationProvider,
      awbNumber: pr.awbNumber,
      partnerReference: pr.partnerReference,
      handedOverAt: pr.handedOverAt?.toISOString() ?? null,
      notes: pr.notes,
    })),
    deliveryAssignments: shipment.deliveryAssignments.map((da) => ({
      id: da.id,
      status: da.status,
      attemptCount: da.attemptCount,
      agentName: da.agent.name,
      agentPhone: da.agent.phone,
      assignedByName: da.assignedBy.name,
      branchName: da.branch.name,
      assignedAt: da.assignedAt.toISOString(),
      startedAt: da.startedAt?.toISOString() ?? null,
      completedAt: da.completedAt?.toISOString() ?? null,
      attempts: da.attempts.map((att) => ({
        id: att.id,
        outcome: att.outcome,
        failureReason: att.failureReason,
        remarks: att.remarks,
        createdAt: att.createdAt.toISOString(),
      })),
      proof: da.proof
        ? {
            id: da.proof.id,
            recipientName: da.proof.recipientName,
            relationship: da.proof.relationship,
            signatureFileId: da.proof.signatureFileId,
            photoFileIds: da.proof.photoFileIds,
            collectedAmount: da.proof.collectedAmount
              ? Number(da.proof.collectedAmount)
              : null,
            remarks: da.proof.remarks,
            createdAt: da.proof.createdAt.toISOString(),
          }
        : null,
    })),
    auditLogs: auditLogs.map((a) => ({
      id: a.id,
      action: a.action,
      actorName: a.actor?.name ?? "System",
      metadata: a.metadata,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}
