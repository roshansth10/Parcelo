import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Role } from "@prisma/client";
import { prisma } from "@/server/db";
import { handleKhaltiReturnGet } from "@/server/payments/khalti-callback";
import { getTenantDb } from "@/server/tenant-db";
import { resolveEffectivePermissions } from "@/server/rbac/permissions";
import { getDashboardData } from "@/server/queries/analytics";
import {
  getBranchById,
  listBranches,
} from "@/server/services/branches";
import {
  getPlatformMetrics,
  listCompanies,
} from "@/server/services/companies";
import { listDeliveryBoard } from "@/server/services/delivery";
import { listDispatchBoard } from "@/server/services/dispatch";
import {
  finalizeGatewayPaymentPaid,
  initiateKhaltiForShipment,
  listGatewayPaymentsForAdmin,
  reconcileKhaltiPaymentById,
  reconcileStalePendingPayments,
  updateTenantPaymentSettings,
} from "@/server/services/payments";
import { updateShipmentStatus } from "@/server/services/shipment-status";
import {
  buildShipmentWhere,
  createShipment,
  listShipments,
} from "@/server/services/shipments";
import { lookupPublicTracking } from "@/server/services/tracking";
import {
  buildTestTenant,
  cleanupTestTenant,
  sampleBookingInput,
  type TestTenant,
} from "../helpers/tenant";

let tenantA: TestTenant;
let tenantB: TestTenant;

function makeRoleCtx(
  base: TestTenant,
  user: { id: string; name: string; email: string; role: Role; customerId?: string | null }
) {
  return {
    ...base.adminCtx,
    sessionId: `sess-${user.id}`,
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    role: user.role,
    customerId: user.customerId ?? null,
    permissions: resolveEffectivePermissions(user.role),
    db: getTenantDb(base.companyId),
  };
}

describe("Pay-first Khalti booking flow (integration)", () => {
  beforeAll(async () => {
    if (!process.env.APP_ENCRYPTION_KEY) {
      process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
    }

    [tenantA, tenantB] = await Promise.all([
      buildTestTenant("pfA"),
      buildTestTenant("pfB"),
    ]);

    await updateTenantPaymentSettings(tenantA.adminCtx, {
      mode: "SANDBOX",
      khaltiEnabled: true,
      bankTransferEnabled: false,
      khaltiSecretKey: "05bf95cc57244045b8df5fad06748dab",
      clearKhaltiSecret: false,
      paymentLinkTtlHours: 48,
      requirePaymentBeforeConfirm: true,
      pendingPaymentExpiryMinutes: 10,
    });
  });

  afterAll(async () => {
    await Promise.all([
      cleanupTestTenant(tenantA.companyId),
      cleanupTestTenant(tenantB.companyId),
    ]);
  });

  it("creates PENDING_PAYMENT when enabled for NPR >= 1000 paisa and deduplicates double-submit via idempotencyKey", async () => {
    const idem = crypto.randomUUID();
    const first = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, {
        idempotencyKey: idem,
        weight: 2, // 100 + 40 + 10 = 150 NPR
      })
    );

    expect(first.bookingConfirmation).toBe("PENDING_PAYMENT");
    expect(first.alreadyExisted).toBe(false);
    expect(first.totalAmount).toBe(150);

    const second = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, {
        idempotencyKey: idem,
        weight: 2,
      })
    );

    expect(second.alreadyExisted).toBe(true);
    expect(second.id).toBe(first.id);
    expect(second.trackingNumber).toBe(first.trackingNumber);
    expect(second.bookingConfirmation).toBe("PENDING_PAYMENT");
  });

  it("skips pay-first (CONFIRMED immediately) for disabled flag, COD, cash-at-counter, < 1000 paisa, and non-NPR currency", async () => {
    // 1. COD & Cash at counter while setting is enabled
    const cod = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, {
        idempotencyKey: crypto.randomUUID(),
        paymentCollectionMode: "COD",
        paymentMethod: "CREDIT_ACCOUNT",
      })
    );
    expect(cod.bookingConfirmation).toBe("CONFIRMED");
    expect(cod.onlinePaymentSkippedReason).toBe("COD");

    const cashCounter = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, {
        idempotencyKey: crypto.randomUUID(),
        paymentCollectionMode: "CASH_AT_COUNTER",
        paymentMethod: "CASH",
        amountPaid: 130,
      })
    );
    expect(cashCounter.bookingConfirmation).toBe("CONFIRMED");
    expect(cashCounter.onlinePaymentSkippedReason).toBe("CASH_AT_COUNTER");

    // 2. Below Khalti minimum (< 1000 paisa = < 10 NPR) via admin override
    // (manualBaseCharge 5 + handlingFee 10 - discount 10 => 5 NPR = 500 paisa)
    const belowMin = await createShipment(
      tenantA.adminCtx,
      sampleBookingInput(tenantA, {
        idempotencyKey: crypto.randomUUID(),
        manualBaseCharge: 5,
        discount: 10,
      })
    );
    expect(belowMin.totalAmount).toBe(5);
    expect(belowMin.bookingConfirmation).toBe("CONFIRMED");
    expect(belowMin.onlinePaymentSkippedReason).toBe("BELOW_MIN_AMOUNT");

    // 3. Non-NPR currency (AUD)
    await prisma.companySettings.update({
      where: { companyId: tenantA.companyId },
      data: { currency: "AUD" },
    });
    const audCtx = {
      ...tenantA.bookingCtx,
      settings: { ...tenantA.bookingCtx.settings, currency: "AUD" },
    };
    const nonNpr = await createShipment(
      audCtx,
      sampleBookingInput(tenantA, { idempotencyKey: crypto.randomUUID() })
    );
    expect(nonNpr.bookingConfirmation).toBe("CONFIRMED");
    expect(nonNpr.onlinePaymentSkippedReason).toBe("NON_NPR");

    await prisma.companySettings.update({
      where: { companyId: tenantA.companyId },
      data: { currency: "NPR" },
    });

    // 4. Tenant with requirePaymentBeforeConfirm = false (tenantB)
    const disabled = await createShipment(
      tenantB.bookingCtx,
      sampleBookingInput(tenantB, { idempotencyKey: crypto.randomUUID() })
    );
    expect(disabled.bookingConfirmation).toBe("CONFIRMED");
  });

  it("confirms shipment inside PAID transaction on Khalti Completed, leaves PENDING_PAYMENT on cancel/fail, and supports retry", async () => {
    const shipment = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, {
        idempotencyKey: crypto.randomUUID(),
        weight: 1, // 100 + 20 + 10 = 130 NPR = 13000 paisa
      })
    );
    expect(shipment.bookingConfirmation).toBe("PENDING_PAYMENT");

    const expectedPaisa = Math.round(shipment.totalAmount * 100);
    const pidxCancel = `pidx_cancel_${crypto.randomBytes(4).toString("hex")}`;
    const pidxOk = `pidx_ok_${crypto.randomBytes(4).toString("hex")}`;
    let step = 0;

    const mockInitiateFetch: typeof fetch = async (_url, init) => {
      step += 1;
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body.amount).toBe(expectedPaisa);
      const pidx = step === 1 ? pidxCancel : pidxOk;
      return new Response(
        JSON.stringify({
          pidx,
          payment_url: `https://test-pay.khalti.com/?pidx=${pidx}`,
          expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          expires_in: 1800,
        }),
        { status: 200 }
      );
    };

    // Attempt 1: user cancels at Khalti
    const attempt1 = await initiateKhaltiForShipment(
      {
        companyId: tenantA.companyId,
        companySlug: tenantA.slug,
        shipmentId: shipment.id,
        idempotencyKey: crypto.randomUUID(),
        initiatedByUserId: tenantA.bookingCtx.userId,
        appBaseUrl: "http://localhost:3000",
      },
      mockInitiateFetch
    );

    const canceledRes = await reconcileKhaltiPaymentById(
      attempt1.paymentId,
      {
        callbackPidx: pidxCancel,
        callbackPurchaseOrderId: attempt1.paymentId,
      },
      async () =>
        new Response(
          JSON.stringify({
            pidx: pidxCancel,
            total_amount: expectedPaisa,
            status: "User canceled",
            transaction_id: null,
            fee: 0,
            refunded: false,
          }),
          { status: 200 }
        )
    );
    expect(canceledRes.status).toBe("CANCELLED");

    const stillPending = await prisma.shipment.findUniqueOrThrow({
      where: { id: shipment.id },
    });
    expect(stillPending.bookingConfirmation).toBe("PENDING_PAYMENT");
    expect(stillPending.paymentStatus).toBe("UNPAID");

    // Attempt 2: user retries on the SAME shipment and succeeds
    const attempt2 = await initiateKhaltiForShipment(
      {
        companyId: tenantA.companyId,
        companySlug: tenantA.slug,
        shipmentId: shipment.id,
        idempotencyKey: crypto.randomUUID(),
        initiatedByUserId: tenantA.bookingCtx.userId,
        appBaseUrl: "http://localhost:3000",
      },
      mockInitiateFetch
    );
    const attempt2Row = await prisma.gatewayPayment.findUniqueOrThrow({
      where: { id: attempt2.paymentId },
    });
    expect(attempt2Row.shipmentId).toBe(shipment.id);

    const paidRes = await reconcileKhaltiPaymentById(
      attempt2.paymentId,
      {
        callbackPidx: pidxOk,
        callbackPurchaseOrderId: attempt2.paymentId,
      },
      async () =>
        new Response(
          JSON.stringify({
            pidx: pidxOk,
            total_amount: expectedPaisa,
            status: "Completed",
            transaction_id: `tx_${crypto.randomBytes(4).toString("hex")}`,
            fee: 200,
            refunded: false,
          }),
          { status: 200 }
        )
    );
    expect(paidRes.status).toBe("PAID");

    // Concurrent duplicate finalisation must stay idempotent and confirmed
    await Promise.all([
      finalizeGatewayPaymentPaid({
        paymentId: attempt2.paymentId,
        companyId: tenantA.companyId,
        eventSource: "test.concurrent",
      }),
      finalizeGatewayPaymentPaid({
        paymentId: attempt2.paymentId,
        companyId: tenantA.companyId,
        eventSource: "test.concurrent",
      }),
    ]);

    const confirmed = await prisma.shipment.findUniqueOrThrow({
      where: { id: shipment.id },
    });
    expect(confirmed.bookingConfirmation).toBe("CONFIRMED");
    expect(confirmed.paymentStatus).toBe("PAID");
    expect(Number(confirmed.amountPaid)).toBe(shipment.totalAmount);
  });

  it("hides PENDING_PAYMENT and EXPIRED from metrics, analytics, tracking, queues & /my while showing in staff list", async () => {
    const customer = await prisma.customer.create({
      data: {
        companyId: tenantA.companyId,
        name: "Portal Customer",
        phone: "9800000111",
        phoneNormalized: "9800000111",
      },
    });
    const custUser = await prisma.user.create({
      data: {
        companyId: tenantA.companyId,
        role: "CUSTOMER",
        customerId: customer.id,
        name: "Portal User",
        email: `cust-${crypto.randomBytes(4).toString("hex")}@test.local`,
        passwordHash: "hash",
      },
    });
    const custCtx = makeRoleCtx(tenantA, {
      id: custUser.id,
      name: custUser.name,
      email: custUser.email,
      role: "CUSTOMER",
      customerId: customer.id,
    });

    const pendingShip = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, {
        idempotencyKey: crypto.randomUUID(),
        customerId: customer.id,
        weight: 3, // 170 NPR
      })
    );
    expect(pendingShip.bookingConfirmation).toBe("PENDING_PAYMENT");

    // Staff list sees it
    const staffList = await listShipments(tenantA.bookingCtx, {
      q: pendingShip.trackingNumber,
    });
    expect(staffList.items.some((i) => i.id === pendingShip.id)).toBe(true);
    expect(
      staffList.items.find((i) => i.id === pendingShip.id)?.bookingConfirmation
    ).toBe("PENDING_PAYMENT");

    // Customer portal (/my uses buildShipmentWhere with ctx.role === "CUSTOMER") hides it
    const custShipments = await custCtx.db.shipment.findMany({
      where: buildShipmentWhere(custCtx, {}),
    });
    expect(custShipments.some((i) => i.id === pendingShip.id)).toBe(false);

    // Public tracking hides it
    const pubTrack = await lookupPublicTracking(
      tenantA.slug,
      pendingShip.trackingNumber
    );
    expect(pubTrack).toBeNull();

    // Status update other than CANCELLED rejects PENDING_PAYMENT
    await expect(
      updateShipmentStatus(
        tenantA.adminCtx,
        pendingShip.id,
        "READY_FOR_DISPATCH"
      )
    ).rejects.toThrow(/payment is confirmed/i);

    // Dispatch and delivery boards hide it even if currentStatus were set
    await prisma.shipment.update({
      where: { id: pendingShip.id },
      data: { currentStatus: "READY_FOR_DISPATCH" },
    });
    const dispatchBoard = await listDispatchBoard(tenantA.adminCtx);
    expect(dispatchBoard.readyShipments.some((s) => s.id === pendingShip.id)).toBe(
      false
    );

    await prisma.shipment.update({
      where: { id: pendingShip.id },
      data: { currentStatus: "ARRIVED_AT_HUB" },
    });
    const deliveryBoard = await listDeliveryBoard(tenantA.adminCtx);
    expect(deliveryBoard.toAssign.some((s) => s.id === pendingShip.id)).toBe(
      false
    );

    // Dashboard metrics, branch analytics & platform metrics exclude it
    const dashBefore = await getDashboardData(tenantA.adminCtx, {
      dateFrom: new Date(Date.now() - 24 * 60 * 60 * 1000),
      dateTo: new Date(Date.now() + 60 * 1000),
    });
    const confirmedCountA = await prisma.shipment.count({
      where: { companyId: tenantA.companyId, bookingConfirmation: "CONFIRMED" },
    });
    expect(dashBefore.stats.totalShipments).toBe(confirmedCountA);

    const branchList = await listBranches(tenantA.adminCtx);
    const branchA = branchList.find((b) => b.id === tenantA.branchId)!;
    expect(branchA.outgoingCount).toBe(confirmedCountA);

    const branchDetail = await getBranchById(tenantA.adminCtx, tenantA.branchId);
    expect(branchDetail.outgoingShipments.some((s) => s.id === pendingShip.id)).toBe(
      false
    );

    const superCtx = {
      ...tenantA.adminCtx,
      role: "SUPER_ADMIN" as const,
      permissions: resolveEffectivePermissions("SUPER_ADMIN"),
    };
    const [platformMetrics, companiesList] = await Promise.all([
      getPlatformMetrics(superCtx),
      listCompanies(superCtx),
    ]);
    const compA = companiesList.find((c) => c.id === tenantA.companyId)!;
    expect(compA.shipmentCount).toBe(confirmedCountA);
    expect(platformMetrics.totalShipments).toBeGreaterThanOrEqual(confirmedCountA);
  });

  it("cron expiry checks Khalti lookup FIRST (confirms Completed), expires only truly unpaid stale bookings, and never deletes rows", async () => {
    const overduePaid = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, { idempotencyKey: crypto.randomUUID(), weight: 2 })
    );
    const overdueUnpaid = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, { idempotencyKey: crypto.randomUUID(), weight: 2 })
    );
    const pastWindow = new Date(Date.now() - 30 * 60 * 1000); // > 10 min setting

    await prisma.shipment.updateMany({
      where: { id: { in: [overduePaid.id, overdueUnpaid.id] } },
      data: { createdAt: pastWindow },
    });

    const pidxCompleted = `pidx_exp_ok_${crypto.randomBytes(4).toString("hex")}`;
    const pidxFailed = `pidx_exp_fail_${crypto.randomBytes(4).toString("hex")}`;
    await Promise.all([
      prisma.gatewayPayment.create({
        data: {
          companyId: tenantA.companyId,
          shipmentId: overduePaid.id,
          method: "KHALTI",
          status: "PENDING",
          amountPaisa: Math.round(overduePaid.totalAmount * 100),
          currency: "NPR",
          transactionUuid: crypto.randomUUID(),
          pidx: pidxCompleted,
          idempotencyKey: crypto.randomUUID(),
          createdAt: pastWindow,
        },
      }),
      prisma.gatewayPayment.create({
        data: {
          companyId: tenantA.companyId,
          shipmentId: overdueUnpaid.id,
          method: "KHALTI",
          status: "PENDING",
          amountPaisa: Math.round(overdueUnpaid.totalAmount * 100),
          currency: "NPR",
          transactionUuid: crypto.randomUUID(),
          pidx: pidxFailed,
          idempotencyKey: crypto.randomUUID(),
          createdAt: pastWindow,
        },
      }),
    ]);

    const mockCronFetch: typeof fetch = async (_url, init) => {
      const { pidx } = JSON.parse(String(init?.body)) as { pidx: string };
      if (pidx === pidxCompleted) {
        return new Response(
          JSON.stringify({
            pidx,
            total_amount: Math.round(overduePaid.totalAmount * 100),
            status: "Completed",
            transaction_id: "tx_cron_saved",
            fee: 0,
            refunded: false,
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          pidx,
          total_amount: Math.round(overdueUnpaid.totalAmount * 100),
          status: "Expired",
          transaction_id: null,
          fee: 0,
          refunded: false,
        }),
        { status: 200 }
      );
    };

    const summary = await reconcileStalePendingPayments(
      { batchSize: 50, minAgeMinutes: 5 },
      mockCronFetch
    );
    expect(summary.paid).toBeGreaterThanOrEqual(1);
    expect(summary.expiredBookings).toBeGreaterThanOrEqual(1);

    const [savedRow, expiredRow] = await Promise.all([
      prisma.shipment.findUniqueOrThrow({ where: { id: overduePaid.id } }),
      prisma.shipment.findUniqueOrThrow({ where: { id: overdueUnpaid.id } }),
    ]);
    expect(savedRow.bookingConfirmation).toBe("CONFIRMED");
    expect(savedRow.paymentStatus).toBe("PAID");
    expect(expiredRow.bookingConfirmation).toBe("EXPIRED");
    expect(expiredRow.trackingNumber).toBe(overdueUnpaid.trackingNumber);

    // Tracking number cannot be reused
    const nextBooking = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, { idempotencyKey: crypto.randomUUID() })
    );
    expect(nextBooking.trackingNumber).not.toBe(overdueUnpaid.trackingNumber);

    // EXPIRED shipment rejects further payment initiation
    await expect(
      initiateKhaltiForShipment({
        companyId: tenantA.companyId,
        companySlug: tenantA.slug,
        shipmentId: overdueUnpaid.id,
        idempotencyKey: crypto.randomUUID(),
        initiatedByUserId: tenantA.bookingCtx.userId,
        appBaseUrl: "http://localhost:3000",
      })
    ).rejects.toThrow(/expired/i);
  });

  it("enforces settings.manage RBAC and cross-tenant isolation", async () => {
    await expect(
      updateTenantPaymentSettings(tenantA.bookingCtx, {
        mode: "SANDBOX",
        khaltiEnabled: true,
        bankTransferEnabled: false,
        clearKhaltiSecret: false,
        paymentLinkTtlHours: 48,
        requirePaymentBeforeConfirm: false,
        pendingPaymentExpiryMinutes: 30,
      })
    ).rejects.toThrow();

    const aPending = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, { idempotencyKey: crypto.randomUUID() })
    );

    await expect(
      initiateKhaltiForShipment({
        companyId: tenantB.companyId,
        companySlug: tenantB.slug,
        shipmentId: aPending.id,
        idempotencyKey: crypto.randomUUID(),
        initiatedByUserId: tenantB.adminCtx.userId,
        appBaseUrl: "http://localhost:3000",
      })
    ).rejects.toThrow();
  });

  it("enforces Pending->Completed atomic event/audit creation, Review flagging on amount mismatch, unique purchaseOrderId, and admin search", async () => {
    const ship = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, { idempotencyKey: crypto.randomUUID(), weight: 2 }) // 150 NPR = 15000 paisa
    );
    const expectedPaisa = 15000;
    const pidx1 = `pidx_pend_${crypto.randomBytes(4).toString("hex")}`;
    const pidx2 = `pidx_mismatch_${crypto.randomBytes(4).toString("hex")}`;

    let seq = 0;
    const init1 = await initiateKhaltiForShipment(
      {
        companyId: tenantA.companyId,
        companySlug: tenantA.slug,
        shipmentId: ship.id,
        idempotencyKey: crypto.randomUUID(),
        initiatedByUserId: tenantA.bookingCtx.userId,
        appBaseUrl: "https://parcelo.example.com",
      },
      async (_u, init) => {
        seq += 1;
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        expect(String(body.return_url)).toContain("/payments/khalti/return");
        expect(body.amount).toBe(expectedPaisa);
        return new Response(
          JSON.stringify({
            pidx: pidx1,
            payment_url: `https://test-pay.khalti.com/?pidx=${pidx1}`,
            expires_at: new Date(Date.now() + 3600_000).toISOString(),
            expires_in: 3600,
          }),
          { status: 200 }
        );
      }
    );

    const dbRowAfterInit = await prisma.gatewayPayment.findUniqueOrThrow({
      where: { id: init1.paymentId },
    });
    expect(dbRowAfterInit.purchaseOrderId).toBeTruthy();
    expect(dbRowAfterInit.txStatus).toBe("INITIATED");
    expect(dbRowAfterInit.rawInitJson).toBeTruthy();

    // Pending lookup must keep booking PENDING_PAYMENT
    const pendingRes = await reconcileKhaltiPaymentById(
      init1.paymentId,
      { callbackPidx: pidx1, callbackMobile: "9800000001" },
      async () =>
        new Response(
          JSON.stringify({
            pidx: pidx1,
            total_amount: expectedPaisa,
            status: "Pending",
            transaction_id: null,
            fee: 0,
            refunded: false,
          }),
          { status: 200 }
        )
    );
    expect(pendingRes.status).toBe("PENDING");
    const stillUnconfirmed = await prisma.shipment.findUniqueOrThrow({
      where: { id: ship.id },
    });
    expect(stillUnconfirmed.bookingConfirmation).toBe("PENDING_PAYMENT");

    // Amount mismatch on second attempt must flag REVIEW & hold shipment
    const init2 = await initiateKhaltiForShipment(
      {
        companyId: tenantA.companyId,
        companySlug: tenantA.slug,
        shipmentId: ship.id,
        idempotencyKey: crypto.randomUUID(),
        initiatedByUserId: tenantA.bookingCtx.userId,
        appBaseUrl: "https://parcelo.example.com",
      },
      async () => {
        seq += 1;
        return new Response(
          JSON.stringify({
            pidx: pidx2,
            payment_url: `https://test-pay.khalti.com/?pidx=${pidx2}`,
            expires_at: new Date(Date.now() + 3600_000).toISOString(),
            expires_in: 3600,
          }),
          { status: 200 }
        );
      }
    );
    expect(seq).toBe(2);
    const dbRow2 = await prisma.gatewayPayment.findUniqueOrThrow({
      where: { id: init2.paymentId },
    });
    expect(dbRow2.purchaseOrderId).not.toBe(dbRowAfterInit.purchaseOrderId);

    const mismatchRes = await reconcileKhaltiPaymentById(
      init2.paymentId,
      { callbackPidx: pidx2 },
      async () =>
        new Response(
          JSON.stringify({
            pidx: pidx2,
            total_amount: 1000, // tampered vs 15000 expected
            status: "Completed",
            transaction_id: "tx_mismatch_99",
            fee: 0,
            refunded: false,
          }),
          { status: 200 }
        )
    );
    expect(mismatchRes.status).toBe("REVIEW");
    const flaggedRow = await prisma.gatewayPayment.findUniqueOrThrow({
      where: { id: init2.paymentId },
    });
    expect(flaggedRow.status).toBe("REVIEW");
    expect(flaggedRow.txStatus).toBe("REVIEW");
    const heldShip = await prisma.shipment.findUniqueOrThrow({
      where: { id: ship.id },
    });
    expect(heldShip.bookingConfirmation).toBe("PENDING_PAYMENT");

    // First attempt completes -> atomic shipment event ("Payment received"), audit log, txStatus COMPLETED
    const khaltiTxnId = `tx_atomic_${crypto.randomBytes(4).toString("hex")}`;
    await reconcileKhaltiPaymentById(
      init1.paymentId,
      { callbackPidx: pidx1, callbackMobile: "9800000001" },
      async () =>
        new Response(
          JSON.stringify({
            pidx: pidx1,
            total_amount: expectedPaisa,
            status: "Completed",
            transaction_id: khaltiTxnId,
            fee: 150,
            refunded: false,
          }),
          { status: 200 }
        )
    );

    // Hit duplicate callback cleanly -> zero duplicate events or audit logs
    await reconcileKhaltiPaymentById(init1.paymentId, { callbackPidx: pidx1 });

    const [paidRow, shipEvents, auditLogs, adminList] = await Promise.all([
      prisma.gatewayPayment.findUniqueOrThrow({ where: { id: init1.paymentId } }),
      prisma.shipmentEvent.findMany({
        where: { shipmentId: ship.id, remarks: { contains: "Payment received" } },
      }),
      prisma.auditLog.findMany({
        where: {
          companyId: tenantA.companyId,
          entityId: init1.paymentId,
          action: "payment.completed",
        },
      }),
      listGatewayPaymentsForAdmin(tenantA.adminCtx, {
        q: pidx1,
        method: "KHALTI",
        status: "PAID",
      }),
    ]);

    expect(paidRow.status).toBe("PAID");
    expect(paidRow.txStatus).toBe("COMPLETED");
    expect(paidRow.khaltiTransactionId).toBe(khaltiTxnId);
    expect(paidRow.fee).toBe(150);
    expect(paidRow.payerMobile).toMatch(/^98X+001$/);
    expect(paidRow.rawLookupJson).toBeTruthy();
    expect(shipEvents).toHaveLength(1);
    expect(auditLogs).toHaveLength(1);
    expect(adminList.some((i) => i.id === init1.paymentId)).toBe(true);

    // Cross-tenant admin query never exposes tenantA pidx
    const tenantBList = await listGatewayPaymentsForAdmin(tenantB.adminCtx, {
      q: pidx1,
    });
    expect(tenantBList).toHaveLength(0);

    // Callback tampering: forged query status=Completed with unknown or missing pidx is ignored safely
    const forgedMissingPidx = await handleKhaltiReturnGet(
      new NextRequest(
        "http://localhost:3000/payments/khalti/return?status=Completed&total_amount=15000&purchase_order_id=" +
          dbRowAfterInit.purchaseOrderId
      )
    );
    expect(forgedMissingPidx.headers.get("location")).toContain(
      "/pay/result/invalid"
    );

    const forgedUnknownPidx = await handleKhaltiReturnGet(
      new NextRequest(
        "http://localhost:3000/payments/khalti/return?pidx=forged_unknown_pidx_999&status=Completed&total_amount=15000"
      )
    );
    expect(forgedUnknownPidx.headers.get("location")).toContain(
      "/pay/result/not-found"
    );
  });
});
