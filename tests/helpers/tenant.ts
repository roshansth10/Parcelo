import crypto from "node:crypto";
import type { Prisma, Role } from "@prisma/client";
import { prisma } from "@/server/db";
import { getTenantDb } from "@/server/tenant-db";
import type { TenantAuthContext } from "@/server/auth/context";
import { resolveEffectivePermissions } from "@/server/rbac/permissions";
import { DEFAULT_STATUS_WORKFLOW } from "@/server/rbac/workflow";

export interface TestTenant {
  companyId: string;
  slug: string;
  branchId: string;
  serviceTypeId: string;
  adminCtx: TenantAuthContext;
  bookingCtx: TenantAuthContext;
}

/** Creates an isolated throw-away tenant (slug `test-<prefix>-<rand>`). */
export async function buildTestTenant(prefix: string): Promise<TestTenant> {
  const rand = crypto.randomBytes(4).toString("hex");
  const company = await prisma.company.create({
    data: {
      name: `Test ${prefix}`,
      slug: `test-${prefix}-${rand}`,
      country: "NP",
      status: "ACTIVE",
      plan: "STARTER",
    },
  });

  const settings = await prisma.companySettings.create({
    data: {
      companyId: company.id,
      currency: "NPR",
      timezone: "Asia/Kathmandu",
      trackingPrefix: prefix.slice(0, 4).toUpperCase(),
      trackingFormat: "{PREFIX}{YY}{MM}{SEQ:6}",
      taxEnabled: false,
      taxRate: 0,
      statusWorkflow: DEFAULT_STATUS_WORKFLOW as unknown as Prisma.InputJsonValue,
    },
  });

  const branch = await prisma.branch.create({
    data: {
      companyId: company.id,
      name: `${prefix} Hub`,
      code: "HQ",
      isHub: true,
      addressLine: "1 Test Way",
      city: "Kathmandu",
      country: "NP",
    },
  });

  const serviceType = await prisma.serviceType.create({
    data: {
      companyId: company.id,
      name: "Standard",
      code: "STD",
      scope: "DOMESTIC",
      estimatedDaysMin: 1,
      estimatedDaysMax: 3,
      handlingFee: 10,
    },
  });

  await prisma.shippingRate.create({
    data: {
      companyId: company.id,
      name: "Default",
      scope: "DOMESTIC",
      serviceTypeId: serviceType.id,
      minWeight: 0,
      maxWeight: 500,
      baseCharge: 100,
      perKgCharge: 20,
      minCharge: 100,
    },
  });

  const makeUser = (role: Role, tag: string) =>
    prisma.user.create({
      data: {
        companyId: company.id,
        branchId: branch.id,
        role,
        name: `${prefix} ${tag}`,
        email: `${tag}-${rand}@test.local`,
        passwordHash: "hash",
      },
    });

  const [admin, booking] = await Promise.all([
    makeUser("COMPANY_ADMIN", "admin"),
    makeUser("BOOKING_STAFF", "booking"),
  ]);

  const db = getTenantDb(company.id);
  const makeCtx = (u: {
    id: string;
    name: string;
    email: string;
    role: Role;
  }): TenantAuthContext => ({
    sessionId: `sess-${u.id}`,
    userId: u.id,
    userName: u.name,
    userEmail: u.email,
    role: u.role,
    userStatus: "ACTIVE",
    companyId: company.id,
    branchId: branch.id,
    branchName: branch.name,
    branchCity: branch.city,
    customerId: null,
    permissions: resolveEffectivePermissions(u.role),
    company: {
      id: company.id,
      name: company.name,
      slug: company.slug,
      legalName: null,
      registrationNo: null,
      taxId: null,
      email: null,
      phone: null,
      website: null,
      addressLine: null,
      city: null,
      country: company.country,
      status: company.status,
      plan: company.plan,
    },
    settings: {
      id: settings.id,
      companyId: company.id,
      currency: settings.currency,
      timezone: settings.timezone,
      dateFormat: settings.dateFormat,
      weightUnit: settings.weightUnit,
      dimensionUnit: settings.dimensionUnit,
      volumetricDivisor: settings.volumetricDivisor,
      trackingPrefix: settings.trackingPrefix,
      trackingFormat: settings.trackingFormat,
      taxEnabled: settings.taxEnabled,
      taxLabel: settings.taxLabel,
      taxRate: 0,
      customerMatchRule: settings.customerMatchRule,
      blockDuplicateCustomers: settings.blockDuplicateCustomers,
      statusWorkflow: DEFAULT_STATUS_WORKFLOW,
      brandPrimary: settings.brandPrimary,
      brandSecondary: settings.brandSecondary,
      logoFileId: null,
      faviconFileId: null,
      portalHeadline: null,
      portalTagline: null,
      receiptFooter: null,
    },
    db,
  });

  return {
    companyId: company.id,
    slug: company.slug,
    branchId: branch.id,
    serviceTypeId: serviceType.id,
    adminCtx: makeCtx(admin),
    bookingCtx: makeCtx(booking),
  };
}

/** Deletes every row of a throw-away tenant in FK-safe order. */
export async function cleanupTestTenant(companyId: string): Promise<void> {
  const where = { companyId };
  await prisma.bankTransferProof.deleteMany({ where });
  await prisma.gatewayPaymentEvent.deleteMany({ where });
  await prisma.gatewayPayment.deleteMany({ where });
  await prisma.bankAccount.deleteMany({ where });
  await prisma.tenantPaymentSettings.deleteMany({ where });
  await prisma.auditLog.deleteMany({ where });
  await prisma.pickupRequest.deleteMany({ where });
  await prisma.handover.deleteMany({ where });
  await prisma.manifestItem.deleteMany({ where });
  await prisma.dispatchManifest.deleteMany({ where });
  await prisma.deliveryProof.deleteMany({ where });
  await prisma.deliveryAttempt.deleteMany({ where });
  await prisma.deliveryAssignment.deleteMany({ where });
  await prisma.partnerTrackingReference.deleteMany({ where });
  await prisma.customsDeclaration.deleteMany({ where });
  await prisma.shipmentDocument.deleteMany({ where });
  await prisma.payment.deleteMany({ where });
  await prisma.shipmentEvent.deleteMany({ where });
  await prisma.shipmentCharge.deleteMany({ where });
  await prisma.shipmentItem.deleteMany({ where });
  await prisma.shipment.deleteMany({ where });
  await prisma.storedFile.deleteMany({ where });
  await prisma.sequence.deleteMany({ where });
  await prisma.shippingRate.deleteMany({ where });
  await prisma.serviceType.deleteMany({ where });
  await prisma.customerAddress.deleteMany({ where });
  await prisma.customer.deleteMany({ where });
  await prisma.user.deleteMany({ where });
  await prisma.branch.deleteMany({ where });
  await prisma.companySettings.deleteMany({ where });
  await prisma.company.deleteMany({ where: { id: companyId } });
}

/** A valid domestic booking payload for the tenant. */
export function sampleBookingInput(
  t: Pick<TestTenant, "branchId" | "serviceTypeId">,
  overrides: Record<string, unknown> = {}
) {
  return {
    scope: "DOMESTIC" as const,
    contentType: "PARCEL" as const,
    serviceTypeId: t.serviceTypeId,
    originBranchId: t.branchId,
    destinationCountry: "NP",
    destinationCity: "Pokhara",
    weight: 2,
    pieces: 1,
    senderName: "Sender Test",
    senderPhone: "+977-9800000001",
    senderAddress: "Kathmandu Road 1",
    senderCity: "Kathmandu",
    senderCountry: "NP",
    receiverName: "Receiver Test",
    receiverPhone: "+977-9800000002",
    receiverAddress: "Lakeside 4",
    receiverCity: "Pokhara",
    receiverCountry: "NP",
    additionalCharges: [],
    discount: 0,
    amountPaid: 0,
    items: [],
    documents: [],
    ...overrides,
  };
}
