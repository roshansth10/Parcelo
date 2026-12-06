import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Prisma, Role } from "@prisma/client";
import { prisma } from "@/server/db";
import { getTenantDb } from "@/server/tenant-db";
import type { TenantAuthContext } from "@/server/auth/context";
import { resolveEffectivePermissions } from "@/server/rbac/permissions";
import { DEFAULT_STATUS_WORKFLOW } from "@/server/rbac/workflow";
import {
  createShipment,
  getShipmentById,
  listShipments,
} from "@/server/services/shipments";
import { updateShipmentStatus } from "@/server/services/shipment-status";
import { calculateShipmentQuote } from "@/server/services/pricing";
import { lookupPublicTracking } from "@/server/services/tracking";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";

interface SeededTestTenant {
  companyId: string;
  slug: string;
  branchId: string;
  serviceTypeId: string;
  adminUserId: string;
  bookingUserId: string;
  agentUserId: string;
  customerId: string;
  fileId: string;
  adminCtx: TenantAuthContext;
  bookingCtx: TenantAuthContext;
  agentCtx: TenantAuthContext;
}

const createdCompanyIds: string[] = [];

async function buildTestTenant(prefix: string): Promise<SeededTestTenant> {
  const rand = crypto.randomBytes(4).toString("hex");
  const slug = `test-${prefix}-${rand}`;

  const company = await prisma.company.create({
    data: {
      name: `Test Co ${prefix}`,
      slug,
      country: "US",
      status: "ACTIVE",
      plan: "STARTER",
    },
  });
  createdCompanyIds.push(company.id);

  const settings = await prisma.companySettings.create({
    data: {
      companyId: company.id,
      currency: "USD",
      timezone: "UTC",
      trackingPrefix: prefix.toUpperCase(),
      trackingFormat: "{PREFIX}{YY}{MM}{SEQ:6}",
      taxEnabled: true,
      taxLabel: "Tax",
      taxRate: 10,
      volumetricDivisor: 5000,
      statusWorkflow: DEFAULT_STATUS_WORKFLOW as unknown as Prisma.InputJsonValue,
    },
  });

  const branch = await prisma.branch.create({
    data: {
      companyId: company.id,
      name: `${prefix} Hub`,
      code: "HQ",
      isHub: true,
      addressLine: "100 Test Way",
      city: "TestCity",
      country: "US",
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
      handlingFee: 5,
    },
  });

  await prisma.shippingRate.create({
    data: {
      companyId: company.id,
      name: "Default Rate",
      scope: "DOMESTIC",
      serviceTypeId: serviceType.id,
      minWeight: 0,
      maxWeight: 500,
      baseCharge: 20,
      perKgCharge: 4,
      minCharge: 20,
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

  const [adminUser, bookingUser, agentUser] = await Promise.all([
    makeUser("COMPANY_ADMIN", "admin"),
    makeUser("BOOKING_STAFF", "booking"),
    makeUser("DELIVERY_AGENT", "agent"),
  ]);

  const customer = await prisma.customer.create({
    data: {
      companyId: company.id,
      type: "INDIVIDUAL",
      name: `${prefix} Customer`,
      phone: "+15550001111",
      phoneNormalized: "15550001111",
    },
  });

  const storedFile = await prisma.storedFile.create({
    data: {
      companyId: company.id,
      storageKey: `${company.id}/dummy-${rand}.png`,
      originalName: "doc.png",
      mimeType: "image/png",
      size: 128,
      visibility: "PRIVATE",
      uploadedById: adminUser.id,
    },
  });

  const db = getTenantDb(company.id);

  const makeCtx = (
    user: { id: string; name: string; email: string; role: Role }
  ): TenantAuthContext => ({
    sessionId: `sess-${user.id}`,
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    role: user.role,
    userStatus: "ACTIVE",
    companyId: company.id,
    branchId: branch.id,
    branchName: branch.name,
    branchCity: branch.city,
    customerId: null,
    permissions: resolveEffectivePermissions(user.role),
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
      taxRate: Number(settings.taxRate),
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
    adminUserId: adminUser.id,
    bookingUserId: bookingUser.id,
    agentUserId: agentUser.id,
    customerId: customer.id,
    fileId: storedFile.id,
    adminCtx: makeCtx(adminUser),
    bookingCtx: makeCtx(bookingUser),
    agentCtx: makeCtx(agentUser),
  };
}

let tenantA: SeededTestTenant;
let tenantB: SeededTestTenant;

beforeAll(async () => {
  tenantA = await buildTestTenant("tna");
  tenantB = await buildTestTenant("tnb");
});

afterAll(async () => {
  for (const companyId of createdCompanyIds) {
    await prisma.auditLog.deleteMany({ where: { companyId } });
    await prisma.shipmentEvent.deleteMany({ where: { companyId } });
    await prisma.shipmentDocument.deleteMany({ where: { companyId } });
    await prisma.shipmentCharge.deleteMany({ where: { companyId } });
    await prisma.shipmentItem.deleteMany({ where: { companyId } });
    await prisma.payment.deleteMany({ where: { companyId } });
    await prisma.shipment.deleteMany({ where: { companyId } });
    await prisma.storedFile.deleteMany({ where: { companyId } });
    await prisma.sequence.deleteMany({ where: { companyId } });
    await prisma.shippingRate.deleteMany({ where: { companyId } });
    await prisma.serviceType.deleteMany({ where: { companyId } });
    await prisma.user.deleteMany({ where: { companyId } });
    await prisma.customer.deleteMany({ where: { companyId } });
    await prisma.branch.deleteMany({ where: { companyId } });
    await prisma.companySettings.deleteMany({ where: { companyId } });
    await prisma.company.deleteMany({ where: { id: companyId } });
  }
  await prisma.$disconnect();
});

function buildSampleBookingInput(t: SeededTestTenant) {
  return {
    scope: "DOMESTIC" as const,
    contentType: "PARCEL" as const,
    serviceTypeId: t.serviceTypeId,
    originBranchId: t.branchId,
    destinationCountry: "US",
    destinationCity: "Austin",
    weight: 3,
    pieces: 1,
    senderName: "Private Sender Name",
    senderPhone: "+1-555-222-3333",
    senderEmail: "private-sender@example.com",
    senderAddress: "99 Secret Lane",
    senderCity: "TestCity",
    senderCountry: "US",
    receiverName: "Private Receiver Name",
    receiverPhone: "+1-555-444-5555",
    receiverEmail: "private-receiver@example.com",
    receiverAddress: "88 Hidden Ave",
    receiverCity: "Austin",
    receiverCountry: "US",
    additionalCharges: [],
    discount: 0,
    amountPaid: 0,
    items: [],
    documents: [],
  };
}

describe("Multi-tenant isolation, RBAC, workflow, concurrency, pricing & public DTO", () => {
  it("isolates shipments, customers, branches and files between tenants", async () => {
    const createdA = await createShipment(
      tenantA.adminCtx,
      buildSampleBookingInput(tenantA)
    );

    // Company B cannot list or fetch Company A's shipment
    const listB = await listShipments(tenantB.adminCtx, {});
    expect(listB.items.some((s) => s.id === createdA.id)).toBe(false);

    await expect(
      getShipmentById(tenantB.adminCtx, createdA.id)
    ).rejects.toBeInstanceOf(NotFoundError);

    // Direct tenantDb query with another companyId throws ForbiddenError
    await expect(
      tenantB.adminCtx.db.branch.findMany({
        where: { companyId: tenantA.companyId },
      })
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Company A cannot read Company B's customer or attach Company B's file
    const custB = await tenantA.adminCtx.db.customer.findUnique({
      where: { id: tenantB.customerId },
    });
    expect(custB).toBeNull();

    await expect(
      createShipment(tenantA.adminCtx, {
        ...buildSampleBookingInput(tenantA),
        senderCustomerId: tenantB.customerId,
      })
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      createShipment(tenantA.adminCtx, {
        ...buildSampleBookingInput(tenantA),
        documents: [{ fileId: tenantB.fileId, type: "SUPPORTING" }],
      })
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("enforces role permissions on booking and cancelling", async () => {
    await expect(
      createShipment(tenantA.agentCtx, buildSampleBookingInput(tenantA))
    ).rejects.toBeInstanceOf(ForbiddenError);

    const created = await createShipment(
      tenantA.bookingCtx,
      buildSampleBookingInput(tenantA)
    );

    await expect(
      updateShipmentStatus(tenantA.bookingCtx, created.id, "CANCELLED", {
        cancelReason: "Test cancel",
      })
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("rejects invalid workflow transitions and records one event per valid transition", async () => {
    const created = await createShipment(
      tenantA.adminCtx,
      buildSampleBookingInput(tenantA)
    );

    // BOOKED -> DELIVERED directly is invalid
    await expect(
      updateShipmentStatus(tenantA.adminCtx, created.id, "DELIVERED")
    ).rejects.toBeInstanceOf(ValidationError);

    // BOOKED -> RECEIVED is valid and creates 1 new event (total 2)
    await updateShipmentStatus(tenantA.adminCtx, created.id, "RECEIVED", {
      remarks: "Checked in at counter",
    });

    const detail = await getShipmentById(tenantA.adminCtx, created.id);
    expect(detail.currentStatus).toBe("RECEIVED");
    expect(detail.events.length).toBe(2);
    expect(detail.events[0].status).toBe("RECEIVED");
  });

  it("generates 20 unique sequential tracking numbers under concurrency", async () => {
    const bookings = await Promise.all(
      Array.from({ length: 20 }, () =>
        createShipment(tenantB.adminCtx, buildSampleBookingInput(tenantB))
      )
    );
    const trackingSet = new Set(bookings.map((b) => b.trackingNumber));
    expect(trackingSet.size).toBe(20);
  });

  it("computes pricing server-side and ignores any tampered client fields", async () => {
    // Weight 3kg, rate base 20 + 3*4 = 32, handlingFee 5 => subtotal 37, tax 10% = 3.70 => 40.70
    const quote = await calculateShipmentQuote({
      db: tenantA.adminCtx.db,
      settings: tenantA.adminCtx.settings,
      allowPriceOverride: false,
      input: {
        scope: "DOMESTIC",
        serviceTypeId: tenantA.serviceTypeId,
        destinationCountry: "US",
        destinationCity: "Austin",
        weight: 3,
      },
    });
    expect(quote.totalAmount).toBe(40.7);

    // Even if an attacker injects totalAmount into payload, server recalculates
    const payload = {
      ...buildSampleBookingInput(tenantA),
      totalAmount: 1,
      baseCharge: 1,
    };
    const created = await createShipment(tenantA.bookingCtx, payload);
    expect(created.totalAmount).toBe(40.7);
  });

  it("omits all sender/receiver PII from the public tracking DTO", async () => {
    const created = await createShipment(
      tenantA.adminCtx,
      buildSampleBookingInput(tenantA)
    );
    const pub = await lookupPublicTracking(tenantA.slug, created.trackingNumber);
    expect(pub).not.toBeNull();
    const json = JSON.stringify(pub);
    expect(json).not.toContain("Private Sender Name");
    expect(json).not.toContain("Private Receiver Name");
    expect(json).not.toContain("555-222-3333");
    expect(json).not.toContain("555-444-5555");
    expect(json).not.toContain("private-sender@example.com");
    expect(json).not.toContain("99 Secret Lane");
    expect(json).not.toContain("88 Hidden Ave");
  });
});
