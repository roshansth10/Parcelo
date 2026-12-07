import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { prisma, buildDatabaseUrl } from "@/server/db";
import { createShipment } from "@/server/services/shipments";
import { runAction } from "@/server/actions/_wrap";
import { formatSequenceString } from "@/lib/format";
import {
  buildTestTenant,
  cleanupTestTenant,
  sampleBookingInput,
  type TestTenant,
} from "../helpers/tenant";

let tenant: TestTenant;

function makePrismaKnownError(
  code: string,
  message: string,
  meta?: Record<string, unknown>
): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(message, {
    code,
    clientVersion: "6.19.3",
    meta,
  });
}

describe("Booking resilience, idempotency, and DB connection hardening", () => {
  beforeAll(async () => {
    tenant = await buildTestTenant("resil");
  });

  afterAll(async () => {
    await cleanupTestTenant(tenant.companyId);
  });

  it("prevents duplicates on sequential retries with the same idempotencyKey", async () => {
    const idempotencyKey = crypto.randomUUID();
    const payload = sampleBookingInput(tenant, {
      idempotencyKey,
      amountPaid: 50,
      paymentMethod: "CASH",
    });

    const first = await createShipment(tenant.bookingCtx, payload);
    const second = await createShipment(tenant.bookingCtx, payload);

    expect(first.alreadyExisted).toBe(false);
    expect(second.alreadyExisted).toBe(true);
    expect(second.id).toBe(first.id);
    expect(second.trackingNumber).toBe(first.trackingNumber);
    expect(second.totalAmount).toBe(first.totalAmount);

    const [shipments, events, payments] = await Promise.all([
      prisma.shipment.findMany({
        where: { companyId: tenant.companyId, idempotencyKey },
      }),
      prisma.shipmentEvent.findMany({
        where: { shipmentId: first.id },
      }),
      prisma.payment.findMany({
        where: { shipmentId: first.id },
      }),
    ]);

    expect(shipments).toHaveLength(1);
    expect(events).toHaveLength(1);
    expect(payments).toHaveLength(1);
  });

  it("handles concurrent double-submit with the same idempotencyKey without creating duplicates", async () => {
    const idempotencyKey = crypto.randomUUID();
    const payload = sampleBookingInput(tenant, {
      idempotencyKey,
      amountPaid: 100,
      paymentMethod: "CARD",
    });

    const [a, b] = await Promise.all([
      createShipment(tenant.bookingCtx, payload),
      createShipment(tenant.bookingCtx, payload),
    ]);

    expect(a.id).toBe(b.id);
    expect(a.trackingNumber).toBe(b.trackingNumber);

    const [shipments, events, payments] = await Promise.all([
      prisma.shipment.findMany({
        where: { companyId: tenant.companyId, idempotencyKey },
      }),
      prisma.shipmentEvent.findMany({ where: { shipmentId: a.id } }),
      prisma.payment.findMany({ where: { shipmentId: a.id } }),
    ]);

    expect(shipments).toHaveLength(1);
    expect(events).toHaveLength(1);
    expect(payments).toHaveLength(1);
  });

  it("retries transient DB connection errors (P1001, P1017) and succeeds on the first call", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const idempotencyKey = crypto.randomUUID();
    const payload = sampleBookingInput(tenant, {
      idempotencyKey,
      amountPaid: 25,
      paymentMethod: "CASH",
    });

    let attempts = 0;
    const realDb = tenant.bookingCtx.db;
    const flakyDb = new Proxy(realDb, {
      get(target, prop, receiver) {
        if (prop === "$transaction") {
          return async (...args: Parameters<typeof realDb.$transaction>) => {
            attempts += 1;
            if (attempts === 1) {
              throw makePrismaKnownError(
                "P1001",
                "Can't reach database server at ep-pooler.neon.tech:5432"
              );
            }
            if (attempts === 2) {
              throw makePrismaKnownError(
                "P1017",
                "Server has closed the connection."
              );
            }
            return (target.$transaction as (...a: unknown[]) => unknown)(
              ...args
            );
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    const flakyCtx = { ...tenant.bookingCtx, db: flakyDb };

    try {
      const result = await createShipment(flakyCtx, payload, {
        retryDelaysMs: [0, 0, 0],
      });

      expect(attempts).toBe(3);
      expect(result.trackingNumber).toBeTruthy();

      const [shipments, events, payments] = await Promise.all([
        prisma.shipment.findMany({
          where: { companyId: tenant.companyId, idempotencyKey },
        }),
        prisma.shipmentEvent.findMany({ where: { shipmentId: result.id } }),
        prisma.payment.findMany({ where: { shipmentId: result.id } }),
      ]);

      expect(shipments).toHaveLength(1);
      expect(events).toHaveLength(1);
      expect(payments).toHaveLength(1);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("does not duplicate a shipment if P1017 occurs right after commit", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const idempotencyKey = crypto.randomUUID();
    const payload = sampleBookingInput(tenant, { idempotencyKey });

    let attempts = 0;
    const realDb = tenant.bookingCtx.db;
    const dropAfterCommitDb = new Proxy(realDb, {
      get(target, prop, receiver) {
        if (prop === "$transaction") {
          return async (...args: Parameters<typeof realDb.$transaction>) => {
            attempts += 1;
            const res = await (
              target.$transaction as (...a: unknown[]) => Promise<unknown>
            )(...args);
            if (attempts === 1) {
              throw makePrismaKnownError(
                "P1017",
                "Server has closed the connection."
              );
            }
            return res;
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    const flakyCtx = { ...tenant.bookingCtx, db: dropAfterCommitDb };

    try {
      const result = await createShipment(flakyCtx, payload, {
        retryDelaysMs: [0, 0],
      });

      expect(attempts).toBe(2);
      expect(result.alreadyExisted).toBe(true);

      const shipments = await prisma.shipment.findMany({
        where: { companyId: tenant.companyId, idempotencyKey },
      });
      expect(shipments).toHaveLength(1);
      expect(shipments[0].id).toBe(result.id);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("recovers cleanly from a trackingNumber unique-constraint collision", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const freshTenant = await buildTestTenant("tcol");

    try {
      const now = new Date();
      // Predict the exact first tracking number that sequence=1 will generate
      const collidingTracking = formatSequenceString(
        freshTenant.bookingCtx.settings.trackingFormat,
        {
          prefix: freshTenant.bookingCtx.settings.trackingPrefix,
          branchCode: "HQ",
          seq: 1,
          date: now,
        }
      );

      // Seed a pre-existing shipment occupying seq=1 without advancing sequences
      await prisma.shipment.create({
        data: {
          companyId: freshTenant.companyId,
          trackingNumber: collidingTracking,
          scope: "DOMESTIC",
          contentType: "PARCEL",
          serviceTypeId: freshTenant.serviceTypeId,
          originBranchId: freshTenant.branchId,
          currentBranchId: freshTenant.branchId,
          originCity: "Kathmandu",
          originCountry: "NP",
          destinationCity: "Pokhara",
          destinationCountry: "NP",
          senderName: "Preseeded",
          senderPhone: "+977-9800000099",
          senderAddress: "Main St",
          senderCity: "Kathmandu",
          senderCountry: "NP",
          receiverName: "Preseeded Rec",
          receiverPhone: "+977-9800000098",
          receiverAddress: "Lake St",
          receiverCity: "Pokhara",
          receiverCountry: "NP",
          weight: 1,
          chargeableWeight: 1,
          currency: "NPR",
          baseCharge: 100,
          totalAmount: 100,
          createdById: freshTenant.bookingCtx.userId,
        },
      });

      const booked = await createShipment(
        freshTenant.bookingCtx,
        sampleBookingInput(freshTenant, { idempotencyKey: crypto.randomUUID() })
      );

      expect(booked.trackingNumber).not.toBe(collidingTracking);
      expect(booked.trackingNumber.endsWith("000002")).toBe(true);
    } finally {
      warnSpy.mockRestore();
      await cleanupTestTenant(freshTenant.companyId);
    }
  });

  it("normalizes Neon pooled DATABASE_URL with connect_timeout, pool_timeout, connection_limit, and pgbouncer", () => {
    const neonUrl =
      "postgresql://user:pass@ep-cool-sun-123-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";
    const built = buildDatabaseUrl(neonUrl, {
      nodeEnv: "production",
      vercel: "1",
    });
    expect(built).toBeTruthy();
    const parsed = new URL(built!);
    expect(parsed.searchParams.get("sslmode")).toBe("require");
    expect(parsed.searchParams.get("pgbouncer")).toBe("true");
    expect(parsed.searchParams.get("connect_timeout")).toBe("15");
    expect(parsed.searchParams.get("pool_timeout")).toBe("20");
    expect(parsed.searchParams.get("connection_limit")).toBe("5");

    // Respects explicitly provided values
    const custom = buildDatabaseUrl(
      `${neonUrl}&connect_timeout=30&connection_limit=10`,
      { nodeEnv: "production", vercel: "1" }
    );
    const parsedCustom = new URL(custom!);
    expect(parsedCustom.searchParams.get("connect_timeout")).toBe("30");
    expect(parsedCustom.searchParams.get("connection_limit")).toBe("10");
  });

  it("returns specific actionable errors in runAction instead of generic messages", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const p1001 = await runAction(async () => {
        throw makePrismaKnownError("P1001", "Can't reach database server");
      });
      expect(p1001.ok).toBe(false);
      if (!p1001.ok) {
        expect(p1001.code).toBe("P1001");
        expect(p1001.error).toMatch(/temporarily unavailable|cold start/i);
      }

      const p2028 = await runAction(async () => {
        throw makePrismaKnownError(
          "P2028",
          "Transaction API error: Transaction already closed"
        );
      });
      expect(p2028.ok).toBe(false);
      if (!p2028.ok) {
        expect(p2028.code).toBe("P2028");
        expect(p2028.error).toMatch(/timed out/i);
      }

      const p2002 = await runAction(async () => {
        throw makePrismaKnownError("P2002", "Unique constraint failed", {
          target: ["companyId", "trackingNumber"],
        });
      });
      expect(p2002.ok).toBe(false);
      if (!p2002.ok) {
        expect(p2002.code).toBe("P2002");
        expect(p2002.error).toMatch(/tracking number/i);
      }
    } finally {
      errSpy.mockRestore();
    }
  });
});
