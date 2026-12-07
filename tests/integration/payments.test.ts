import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Role } from "@prisma/client";
import { prisma } from "@/server/db";
import { getTenantDb } from "@/server/tenant-db";
import { resolveEffectivePermissions } from "@/server/rbac/permissions";
import { createShipment } from "@/server/services/shipments";
import { getDashboardData } from "@/server/queries/analytics";
import {
  finalizeGatewayPaymentPaid,
  getBankProofSlipForStaff,
  getStaffShipmentPaymentContext,
  initiateKhaltiForShipment,
  listBankVerificationQueue,
  reconcileKhaltiPaymentById,
  reconcileStalePendingPayments,
  reviewBankTransferProof,
  submitBankTransferProof,
  updateTenantPaymentSettings,
  upsertTenantBankAccount,
} from "@/server/services/payments";
import { bankAccountUpsertSchema } from "@/lib/validators/payment";
import {
  buildTestTenant,
  cleanupTestTenant,
  sampleBookingInput,
  type TestTenant,
} from "../helpers/tenant";

let tenantA: TestTenant;
let tenantB: TestTenant;

// Minimal valid 1x1 PNG buffer (passes magic-byte check)
const SAMPLE_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

function makeRoleCtx(
  base: TestTenant,
  user: { id: string; name: string; email: string; role: Role }
) {
  return {
    ...base.adminCtx,
    sessionId: `sess-${user.id}`,
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    role: user.role,
    permissions: resolveEffectivePermissions(user.role),
    db: getTenantDb(base.companyId),
  };
}

describe("Payments integration: Khalti, Bank Transfer, Concurrency, RBAC & Isolation", () => {
  const uploadedSlipKeys: string[] = [];

  beforeAll(async () => {
    if (!process.env.APP_ENCRYPTION_KEY) {
      process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
    }
    process.env.STORAGE_PROVIDER = "local";

    [tenantA, tenantB] = await Promise.all([
      buildTestTenant("payA"),
      buildTestTenant("payB"),
    ]);

    await updateTenantPaymentSettings(tenantA.adminCtx, {
      mode: "SANDBOX",
      khaltiEnabled: true,
      bankTransferEnabled: true,
      khaltiSecretKey: "05bf95cc57244045b8df5fad06748dab",
      clearKhaltiSecret: false,
      paymentLinkTtlHours: 48,
    });
  });

  afterAll(async () => {
    for (const key of uploadedSlipKeys) {
      const fullPath = path.resolve(
        process.env.STORAGE_DIR || "./storage/uploads",
        key
      );
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
    }
    await Promise.all([
      cleanupTestTenant(tenantA.companyId),
      cleanupTestTenant(tenantB.companyId),
    ]);
  });

  it("initiates Khalti idempotently with server-computed paisa and completes lookup verification -> PAID", async () => {
    const shipment = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, {
        idempotencyKey: crypto.randomUUID(),
        weight: 2, // baseCharge 100 + perKg 20*(2-0)=40 + handling 10 => 150 NPR = 15000 paisa
      })
    );
    const expectedPaisa = Math.round(shipment.totalAmount * 100);
    expect(expectedPaisa).toBe(15000);

    const idemKey = crypto.randomUUID();
    let initiateCalls = 0;
    const pidx = `pidx_${crypto.randomBytes(6).toString("hex")}`;

    const mockInitiateFetch: typeof fetch = async (_url, init) => {
      initiateCalls += 1;
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body.amount).toBe(expectedPaisa);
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

    const firstInit = await initiateKhaltiForShipment(
      {
        companyId: tenantA.companyId,
        companySlug: tenantA.slug,
        shipmentId: shipment.id,
        idempotencyKey: idemKey,
        initiatedByUserId: tenantA.bookingCtx.userId,
        appBaseUrl: "http://localhost:3000",
      },
      mockInitiateFetch
    );

    const secondInit = await initiateKhaltiForShipment(
      {
        companyId: tenantA.companyId,
        companySlug: tenantA.slug,
        shipmentId: shipment.id,
        idempotencyKey: idemKey,
        initiatedByUserId: tenantA.bookingCtx.userId,
        appBaseUrl: "http://localhost:3000",
      },
      mockInitiateFetch
    );

    expect(initiateCalls).toBe(1);
    expect(firstInit.reused).toBe(false);
    expect(secondInit.reused).toBe(true);
    expect(secondInit.paymentId).toBe(firstInit.paymentId);
    expect(secondInit.amountPaisa).toBe(expectedPaisa);

    // Mocked lookup returning Completed with matching pidx and amount
    const mockLookupFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          pidx,
          total_amount: expectedPaisa,
          status: "Completed",
          transaction_id: `tx_${crypto.randomBytes(4).toString("hex")}`,
          fee: 300,
          refunded: false,
        }),
        { status: 200 }
      );

    const reconciled = await reconcileKhaltiPaymentById(
      firstInit.paymentId,
      { callbackPidx: pidx, callbackPurchaseOrderId: firstInit.paymentId },
      mockLookupFetch
    );

    expect(reconciled.status).toBe("PAID");
    expect(reconciled.receiptNumber).toMatch(/^RCP-/);

    const dbShipment = await prisma.shipment.findUniqueOrThrow({
      where: { id: shipment.id },
    });
    expect(dbShipment.paymentStatus).toBe("PAID");
    expect(dbShipment.onlinePaymentStatus).toBe("PAID");
    expect(Number(dbShipment.amountPaid)).toBe(shipment.totalAmount);

    const events = await prisma.gatewayPaymentEvent.findMany({
      where: { paymentId: firstInit.paymentId },
    });
    expect(events.map((e) => e.eventType)).toContain("payment.paid");
  });

  it("finalises PAID idempotently under concurrent callbacks without double-counting amountPaid", async () => {
    const shipment = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, { idempotencyKey: crypto.randomUUID() })
    );
    const amountPaisa = Math.round(shipment.totalAmount * 100);

    // Two competing payment rows created for the same unpaid shipment
    const [p1, p2] = await Promise.all([
      prisma.gatewayPayment.create({
        data: {
          companyId: tenantA.companyId,
          shipmentId: shipment.id,
          method: "KHALTI",
          status: "PENDING",
          amountPaisa,
          currency: "NPR",
          transactionUuid: crypto.randomUUID(),
          pidx: `race1_${crypto.randomBytes(4).toString("hex")}`,
          idempotencyKey: crypto.randomUUID(),
        },
      }),
      prisma.gatewayPayment.create({
        data: {
          companyId: tenantA.companyId,
          shipmentId: shipment.id,
          method: "KHALTI",
          status: "PENDING",
          amountPaisa,
          currency: "NPR",
          transactionUuid: crypto.randomUUID(),
          pidx: `race2_${crypto.randomBytes(4).toString("hex")}`,
          idempotencyKey: crypto.randomUUID(),
        },
      }),
    ]);

    // Race both finalisations simultaneously (same payment + competing payment)
    const results = await Promise.all([
      finalizeGatewayPaymentPaid({
        paymentId: p1.id,
        companyId: tenantA.companyId,
        providerRef: "ref-race-1",
        eventSource: "test.race",
      }),
      finalizeGatewayPaymentPaid({
        paymentId: p1.id,
        companyId: tenantA.companyId,
        providerRef: "ref-race-1",
        eventSource: "test.race",
      }),
      finalizeGatewayPaymentPaid({
        paymentId: p2.id,
        companyId: tenantA.companyId,
        providerRef: "ref-race-2",
        eventSource: "test.race",
      }),
    ]);

    const freshWinners = results.filter((r) => !r.alreadyPaid);
    expect(freshWinners).toHaveLength(1);
    const uniqueReceipts = new Set(results.map((r) => r.receiptNumber));
    expect(uniqueReceipts.size).toBe(1);

    const dbShipment = await prisma.shipment.findUniqueOrThrow({
      where: { id: shipment.id },
    });
    expect(dbShipment.paymentStatus).toBe("PAID");
    expect(Number(dbShipment.amountPaid)).toBe(shipment.totalAmount);
  });

  it("supports Nabil/Global IME bank transfer submission, slip access, approval, rejection, and enforces bank enum + roles", async () => {
    // Disallow unsupported banks
    expect(() =>
      bankAccountUpsertSchema.parse({
        bank: "NIC_ASIA",
        accountName: "Test Co",
        accountNumber: "1234567890",
        branch: "Kathmandu",
      })
    ).toThrow(/Nabil Bank and Global IME Bank/i);

    const nabilAccount = await upsertTenantBankAccount(tenantA.adminCtx, {
      bank: "NABIL_BANK",
      accountName: "Test Courier Pvt Ltd",
      accountNumber: "00101017500123",
      branch: "Teendhara, Kathmandu",
      isActive: true,
    });
    const gimeAccount = await upsertTenantBankAccount(tenantA.adminCtx, {
      bank: "GLOBAL_IME_BANK",
      accountName: "Test Courier Pvt Ltd",
      accountNumber: "07501010004567",
      branch: "Kamaladi, Kathmandu",
      isActive: true,
    });

    const shipment1 = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, { idempotencyKey: crypto.randomUUID() })
    );
    const shipment2 = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, { idempotencyKey: crypto.randomUUID() })
    );

    // Mismatched amount rejected
    await expect(
      submitBankTransferProof({
        companyId: tenantA.companyId,
        fields: {
          shipmentId: shipment1.id,
          idempotencyKey: crypto.randomUUID(),
          bankAccountId: nabilAccount.id,
          depositorName: "Ram Sharma",
          bankReferenceNo: "NBL-999111",
          amountNpr: shipment1.totalAmount + 10,
          depositDate: "2026-12-07",
          publicToken: "",
        },
        slipBuffer: SAMPLE_PNG_BUFFER,
        slipOriginalName: "slip.png",
      })
    ).rejects.toThrow(/exact payable amount/i);

    // Valid submissions -> AWAITING_VERIFICATION
    const sub1 = await submitBankTransferProof({
      companyId: tenantA.companyId,
      fields: {
        shipmentId: shipment1.id,
        idempotencyKey: crypto.randomUUID(),
        bankAccountId: nabilAccount.id,
        depositorName: "Ram Sharma",
        bankReferenceNo: "NBL-882211",
        amountNpr: shipment1.totalAmount,
        depositDate: "2026-12-07",
        publicToken: "",
      },
      slipBuffer: SAMPLE_PNG_BUFFER,
      slipOriginalName: "nabil-slip.png",
    });
    expect(sub1.status).toBe("AWAITING_VERIFICATION");

    const sub2 = await submitBankTransferProof({
      companyId: tenantA.companyId,
      fields: {
        shipmentId: shipment2.id,
        idempotencyKey: crypto.randomUUID(),
        bankAccountId: gimeAccount.id,
        depositorName: "Sita Thapa",
        bankReferenceNo: "GIME-554433",
        amountNpr: shipment2.totalAmount,
        depositDate: "2026-12-07",
        publicToken: "",
      },
      slipBuffer: SAMPLE_PNG_BUFFER,
      slipOriginalName: "gime-slip.png",
    });

    const proofs = await prisma.bankTransferProof.findMany({
      where: { paymentId: { in: [sub1.paymentId, sub2.paymentId] } },
    });
    for (const p of proofs) uploadedSlipKeys.push(p.slipStorageKey);

    // Create accountant & booking staff user check
    const accountantUser = await prisma.user.create({
      data: {
        companyId: tenantA.companyId,
        role: "ACCOUNTANT",
        name: "Accountant User",
        email: `acct-${crypto.randomBytes(4).toString("hex")}@test.local`,
        passwordHash: "hash",
      },
    });
    const accountantCtx = makeRoleCtx(tenantA, accountantUser);

    // BOOKING_STAFF must NOT be allowed to approve/reject bank transfers or change settings
    await expect(
      reviewBankTransferProof(tenantA.bookingCtx, {
        paymentId: sub1.paymentId,
        decision: "APPROVE",
        reviewNote: "",
      })
    ).rejects.toThrow(/Missing permission/i);

    await expect(
      updateTenantPaymentSettings(tenantA.bookingCtx, {
        mode: "SANDBOX",
        khaltiEnabled: false,
        bankTransferEnabled: true,
        paymentLinkTtlHours: 24,
        clearKhaltiSecret: false,
      })
    ).rejects.toThrow(/Missing permission/i);

    // ACCOUNTANT downloads slip and approves sub1 -> PAID
    const queue = await listBankVerificationQueue(accountantCtx, "SUBMITTED");
    const targetProof = queue.find((q) => q.paymentId === sub1.paymentId);
    expect(targetProof).toBeTruthy();

    const slip = await getBankProofSlipForStaff(
      accountantCtx,
      targetProof!.proofId
    );
    expect(slip.mimeType).toBe("image/png");
    expect(slip.buffer.length).toBe(SAMPLE_PNG_BUFFER.length);

    const approved = await reviewBankTransferProof(accountantCtx, {
      paymentId: sub1.paymentId,
      decision: "APPROVE",
      reviewNote: "Verified in Nabil statement",
    });
    expect(approved.status).toBe("PAID");
    expect(approved.receiptNumber).toMatch(/^RCP-/);

    const rejected = await reviewBankTransferProof(accountantCtx, {
      paymentId: sub2.paymentId,
      decision: "REJECT",
      reviewNote: "Voucher reference not found in statement",
    });
    expect(rejected.status).toBe("FAILED");

    const [s1Db, s2Db] = await Promise.all([
      prisma.shipment.findUniqueOrThrow({ where: { id: shipment1.id } }),
      prisma.shipment.findUniqueOrThrow({ where: { id: shipment2.id } }),
    ]);
    expect(s1Db.paymentStatus).toBe("PAID");
    expect(s2Db.paymentStatus).toBe("UNPAID");
    expect(s2Db.onlinePaymentStatus).toBe("FAILED");

    // Cross-tenant isolation: Tenant B cannot inspect, download slip, or review Tenant A records
    await expect(
      getStaffShipmentPaymentContext(tenantB.adminCtx, shipment1.id)
    ).rejects.toThrow(/not found/i);

    await expect(
      getBankProofSlipForStaff(tenantB.adminCtx, targetProof!.proofId)
    ).rejects.toThrow(/not found/i);

    await expect(
      reviewBankTransferProof(tenantB.adminCtx, {
        paymentId: sub2.paymentId,
        decision: "APPROVE",
        reviewNote: "",
      })
    ).rejects.toThrow(/not found/i);
  });

  it("reconciles stale PENDING Khalti payments via cron helper and counts ONLY PAID revenue on dashboard", async () => {
    const stalePaidShip = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, { idempotencyKey: crypto.randomUUID() })
    );
    const staleExpiredShip = await createShipment(
      tenantA.bookingCtx,
      sampleBookingInput(tenantA, { idempotencyKey: crypto.randomUUID() })
    );

    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    const pidxPaid = `cron_paid_${crypto.randomBytes(4).toString("hex")}`;
    const pidxExpired = `cron_exp_${crypto.randomBytes(4).toString("hex")}`;

    await Promise.all([
      prisma.gatewayPayment.create({
        data: {
          companyId: tenantA.companyId,
          shipmentId: stalePaidShip.id,
          method: "KHALTI",
          status: "PENDING",
          amountPaisa: Math.round(stalePaidShip.totalAmount * 100),
          currency: "NPR",
          transactionUuid: crypto.randomUUID(),
          pidx: pidxPaid,
          idempotencyKey: crypto.randomUUID(),
          createdAt: tenMinutesAgo,
        },
      }),
      prisma.gatewayPayment.create({
        data: {
          companyId: tenantA.companyId,
          shipmentId: staleExpiredShip.id,
          method: "KHALTI",
          status: "PENDING",
          amountPaisa: Math.round(staleExpiredShip.totalAmount * 100),
          currency: "NPR",
          transactionUuid: crypto.randomUUID(),
          pidx: pidxExpired,
          idempotencyKey: crypto.randomUUID(),
          createdAt: tenMinutesAgo,
        },
      }),
    ]);

    const mockCronFetch: typeof fetch = async (_url, init) => {
      const { pidx } = JSON.parse(String(init?.body)) as { pidx: string };
      if (pidx === pidxPaid) {
        return new Response(
          JSON.stringify({
            pidx,
            total_amount: Math.round(stalePaidShip.totalAmount * 100),
            status: "Completed",
            transaction_id: "cron_tx_1",
            fee: 0,
            refunded: false,
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          pidx,
          total_amount: Math.round(staleExpiredShip.totalAmount * 100),
          status: "Expired",
          transaction_id: null,
          fee: 0,
          refunded: false,
        }),
        { status: 400 }
      );
    };

    const cronSummary = await reconcileStalePendingPayments(
      { batchSize: 20, minAgeMinutes: 5 },
      mockCronFetch
    );
    expect(cronSummary.paid).toBeGreaterThanOrEqual(1);
    expect(cronSummary.expiredOrCancelled).toBeGreaterThanOrEqual(1);

    const [sPaid, sExpired] = await Promise.all([
      prisma.shipment.findUniqueOrThrow({ where: { id: stalePaidShip.id } }),
      prisma.shipment.findUniqueOrThrow({
        where: { id: staleExpiredShip.id },
      }),
    ]);
    expect(sPaid.paymentStatus).toBe("PAID");
    expect(sExpired.paymentStatus).toBe("UNPAID");
    expect(sExpired.onlinePaymentStatus).toBe("FAILED");

    // Dashboard revenue must equal sum of PAID shipments only, with unpaid balances separate
    const dash = await getDashboardData(tenantA.adminCtx, {
      dateFrom: new Date(Date.now() - 24 * 60 * 60 * 1000),
      dateTo: new Date(Date.now() + 60 * 1000),
    });

    const allShipments = await prisma.shipment.findMany({
      where: { companyId: tenantA.companyId, currentStatus: { not: "CANCELLED" } },
      select: { paymentStatus: true, amountPaid: true, totalAmount: true },
    });
    const expectedPaid = allShipments
      .filter((s) => s.paymentStatus === "PAID")
      .reduce((acc, s) => acc + Number(s.amountPaid), 0);
    const expectedUnpaid = allShipments
      .filter((s) => s.paymentStatus === "UNPAID" || s.paymentStatus === "PARTIAL")
      .reduce((acc, s) => acc + Math.max(0, Number(s.totalAmount) - Number(s.amountPaid)), 0);

    expect(dash.stats.totalRevenue).toBeCloseTo(expectedPaid, 2);
    expect(dash.stats.outstandingRevenue).toBeCloseTo(expectedUnpaid, 2);
    expect(dash.stats.outstandingRevenue!).toBeGreaterThan(0);
  });
});
