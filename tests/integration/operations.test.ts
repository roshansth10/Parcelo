import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Prisma, Role } from "@prisma/client";
import { prisma } from "@/server/db";
import { getTenantDb } from "@/server/tenant-db";
import type { TenantAuthContext } from "@/server/auth/context";
import { resolveEffectivePermissions } from "@/server/rbac/permissions";
import { DEFAULT_STATUS_WORKFLOW } from "@/server/rbac/workflow";
import { createShipment, getShipmentById } from "@/server/services/shipments";
import { updateShipmentStatus } from "@/server/services/shipment-status";
import {
  createManifest,
  dispatchManifest,
  markManifestInTransit,
  receiveManifest,
  getManifestById,
} from "@/server/services/dispatch";
import {
  assignDeliveries,
  completeDelivery,
  listAgentAssignments,
} from "@/server/services/delivery";
import { createCustomer } from "@/server/services/customers";
import { updateEmployee } from "@/server/services/employees";
import { ConflictError, ForbiddenError } from "@/server/errors";

let companyId = "";
let originBranchId = "";
let destBranchId = "";
let serviceTypeId = "";
let adminCtx: TenantAuthContext;
let agentCtx: TenantAuthContext;
let agentUserId = "";
let adminUserId = "";

beforeAll(async () => {
  const rand = crypto.randomBytes(4).toString("hex");
  const company = await prisma.company.create({
    data: {
      name: `Ops Test Co ${rand}`,
      slug: `test-ops-${rand}`,
      country: "NP",
      status: "ACTIVE",
      plan: "GROWTH",
    },
  });
  companyId = company.id;

  const settings = await prisma.companySettings.create({
    data: {
      companyId: company.id,
      currency: "NPR",
      timezone: "Asia/Kathmandu",
      trackingPrefix: "OPS",
      trackingFormat: "{PREFIX}{YY}{MM}{SEQ:6}",
      taxEnabled: false,
      taxRate: 0,
      customerMatchRule: "PHONE_OR_EMAIL",
      blockDuplicateCustomers: true,
      statusWorkflow: DEFAULT_STATUS_WORKFLOW as unknown as Prisma.InputJsonValue,
    },
  });

  const [originBranch, destBranch] = await Promise.all([
    prisma.branch.create({
      data: {
        companyId: company.id,
        name: "Origin Hub",
        code: "ORG",
        isHub: true,
        addressLine: "1 Main St",
        city: "Kathmandu",
        country: "NP",
      },
    }),
    prisma.branch.create({
      data: {
        companyId: company.id,
        name: "Dest Hub",
        code: "DST",
        isHub: false,
        addressLine: "2 Lake Rd",
        city: "Pokhara",
        country: "NP",
      },
    }),
  ]);
  originBranchId = originBranch.id;
  destBranchId = destBranch.id;

  const svc = await prisma.serviceType.create({
    data: {
      companyId: company.id,
      name: "Standard",
      code: "STD",
      scope: "DOMESTIC",
      estimatedDaysMin: 1,
      estimatedDaysMax: 3,
      handlingFee: 0,
    },
  });
  serviceTypeId = svc.id;

  await prisma.shippingRate.create({
    data: {
      companyId: company.id,
      name: "Default",
      scope: "DOMESTIC",
      serviceTypeId: svc.id,
      minWeight: 0,
      maxWeight: 500,
      baseCharge: 200,
      perKgCharge: 50,
      minCharge: 200,
    },
  });

  const [adminUser, agentUser] = await Promise.all([
    prisma.user.create({
      data: {
        companyId: company.id,
        branchId: originBranch.id,
        role: "COMPANY_ADMIN",
        name: "Ops Admin",
        email: `ops-admin-${rand}@test.local`,
        passwordHash: "hash",
      },
    }),
    prisma.user.create({
      data: {
        companyId: company.id,
        branchId: destBranch.id,
        role: "DELIVERY_AGENT",
        name: "Ops Rider",
        email: `ops-agent-${rand}@test.local`,
        passwordHash: "hash",
      },
    }),
  ]);
  adminUserId = adminUser.id;
  agentUserId = agentUser.id;

  const db = getTenantDb(company.id);

  const buildCtx = (u: {
    id: string;
    name: string;
    email: string;
    role: Role;
    branchId: string;
    branchName: string;
    branchCity: string;
  }): TenantAuthContext => ({
    sessionId: `sess-${u.id}`,
    userId: u.id,
    userName: u.name,
    userEmail: u.email,
    role: u.role,
    userStatus: "ACTIVE",
    companyId: company.id,
    branchId: u.branchId,
    branchName: u.branchName,
    branchCity: u.branchCity,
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

  adminCtx = buildCtx({
    id: adminUser.id,
    name: adminUser.name,
    email: adminUser.email,
    role: adminUser.role,
    branchId: originBranch.id,
    branchName: originBranch.name,
    branchCity: originBranch.city,
  });

  agentCtx = buildCtx({
    id: agentUser.id,
    name: agentUser.name,
    email: agentUser.email,
    role: agentUser.role,
    branchId: destBranch.id,
    branchName: destBranch.name,
    branchCity: destBranch.city,
  });
});

afterAll(async () => {
  if (companyId) {
    await prisma.auditLog.deleteMany({ where: { companyId } });
    await prisma.deliveryProof.deleteMany({ where: { companyId } });
    await prisma.deliveryAttempt.deleteMany({ where: { companyId } });
    await prisma.deliveryAssignment.deleteMany({ where: { companyId } });
    await prisma.handover.deleteMany({ where: { companyId } });
    await prisma.manifestItem.deleteMany({ where: { companyId } });
    await prisma.dispatchManifest.deleteMany({ where: { companyId } });
    await prisma.payment.deleteMany({ where: { companyId } });
    await prisma.shipmentEvent.deleteMany({ where: { companyId } });
    await prisma.shipmentCharge.deleteMany({ where: { companyId } });
    await prisma.shipment.deleteMany({ where: { companyId } });
    await prisma.sequence.deleteMany({ where: { companyId } });
    await prisma.shippingRate.deleteMany({ where: { companyId } });
    await prisma.serviceType.deleteMany({ where: { companyId } });
    await prisma.customerAddress.deleteMany({ where: { companyId } });
    await prisma.customer.deleteMany({ where: { companyId } });
    await prisma.user.deleteMany({ where: { companyId } });
    await prisma.branch.deleteMany({ where: { companyId } });
    await prisma.companySettings.deleteMany({ where: { companyId } });
    await prisma.company.deleteMany({ where: { id: companyId } });
  }
  await prisma.$disconnect();
});

describe("Operational workflows: dispatch/receive, delivery POD, customer duplicates, employee guards", () => {
  it("runs full end-to-end shipment lifecycle from booking -> manifest dispatch -> hub receive -> agent POD with COD collection", async () => {
    const booked = await createShipment(adminCtx, {
      scope: "DOMESTIC",
      contentType: "PARCEL",
      serviceTypeId,
      originBranchId,
      destinationBranchId: destBranchId,
      destinationCountry: "NP",
      destinationCity: "Pokhara",
      weight: 2,
      pieces: 1,
      senderName: "Sender Ops",
      senderPhone: "+977-9800001111",
      senderAddress: "Kathmandu Rd",
      senderCity: "Kathmandu",
      senderCountry: "NP",
      receiverName: "Receiver Ops",
      receiverPhone: "+977-9800002222",
      receiverAddress: "Lakeside 4",
      receiverCity: "Pokhara",
      receiverCountry: "NP",
      additionalCharges: [],
      discount: 0,
      amountPaid: 0,
      items: [],
      documents: [],
    });

    // Move BOOKED -> RECEIVED -> READY_FOR_DISPATCH
    await updateShipmentStatus(adminCtx, booked.id, "RECEIVED");
    await updateShipmentStatus(adminCtx, booked.id, "READY_FOR_DISPATCH");

    // Create & dispatch inter-branch manifest
    const mf = await createManifest(adminCtx, {
      type: "BRANCH_TRANSFER",
      originBranchId,
      destinationBranchId: destBranchId,
      shipmentIds: [booked.id],
    });

    await dispatchManifest(adminCtx, {
      manifestId: mf.id,
      receivedByName: "Linehaul Driver",
      awbs: [],
    });

    await markManifestInTransit(adminCtx, mf.id);

    const mfDetail = await getManifestById(adminCtx, mf.id);
    expect(mfDetail.status).toBe("IN_TRANSIT");

    // Receive at destination hub
    await receiveManifest(adminCtx, {
      manifestId: mf.id,
      receivedByName: "Dest Hub Officer",
      items: mfDetail.items.map((it) => ({
        manifestItemId: it.id,
        received: true,
      })),
    });

    const afterReceive = await getShipmentById(adminCtx, booked.id);
    expect(afterReceive.currentStatus).toBe("ARRIVED_AT_HUB");
    expect(afterReceive.currentBranchId).toBe(destBranchId);

    // Assign to delivery agent & complete POD with COD cash collection
    await assignDeliveries(adminCtx, {
      shipmentIds: [booked.id],
      agentId: agentUserId,
    });

    const agentRuns = await listAgentAssignments(agentCtx);
    const assignment = agentRuns.find((a) => a.shipment.id === booked.id);
    expect(assignment).toBeDefined();
    expect(assignment!.cashToCollect).toBe(booked.totalAmount);

    await completeDelivery(agentCtx, {
      assignmentId: assignment!.id,
      recipientName: "Receiver Ops",
      relationship: "Self",
      photoFileIds: [],
      collectedAmount: booked.totalAmount,
      remarks: "Delivered in good condition",
    });

    const finalShipment = await getShipmentById(adminCtx, booked.id);
    expect(finalShipment.currentStatus).toBe("DELIVERED");
    expect(finalShipment.paymentStatus).toBe("PAID");
    expect(finalShipment.amountPaid).toBe(booked.totalAmount);
    expect(finalShipment.deliveryAssignments[0].proof?.recipientName).toBe(
      "Receiver Ops"
    );
  });

  it("enforces duplicate customer blocking when blockDuplicateCustomers is true", async () => {
    await createCustomer(adminCtx, {
      type: "INDIVIDUAL",
      name: "Unique Person",
      phone: "+977-9812345678",
      email: "dupcheck@example.com",
      forceCreate: false,
    });

    await expect(
      createCustomer(adminCtx, {
        type: "INDIVIDUAL",
        name: "Duplicate Person",
        phone: "+977-9812345678",
        forceCreate: true,
      })
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("prevents an admin from changing their own role or deactivating themselves", async () => {
    await expect(
      updateEmployee(adminCtx, {
        id: adminUserId,
        name: "Ops Admin",
        role: "BOOKING_STAFF",
        branchId: originBranchId,
        status: "ACTIVE",
      })
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      updateEmployee(adminCtx, {
        id: adminUserId,
        name: "Ops Admin",
        role: "COMPANY_ADMIN",
        branchId: originBranchId,
        status: "INACTIVE",
      })
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});
