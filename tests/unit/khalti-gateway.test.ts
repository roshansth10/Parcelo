import { beforeAll, describe, expect, it } from "vitest";
import {
  evaluateKhaltiLookupResult,
  formatKhaltiAuthHeader,
  initiateKhaltiPayment,
  lookupKhaltiPayment,
  testKhaltiCredentials,
} from "@/server/payments/khalti";
import {
  createPublicPaymentToken,
  verifyPublicPaymentToken,
} from "@/server/payments/token";
import { sanitizePaymentEventPayload } from "@/server/payments/sanitize";

describe("Khalti ePayment (KPG-2) core client & public payment link tokens", () => {
  beforeAll(() => {
    if (!process.env.APP_ENCRYPTION_KEY) {
      process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
    }
  });

  it("formats Authorization header as 'Key <secret>' and strips duplicate prefix", () => {
    expect(formatKhaltiAuthHeader("05bf95cc57244045b8df5fad06748dab")).toBe(
      "Key 05bf95cc57244045b8df5fad06748dab"
    );
    expect(
      formatKhaltiAuthHeader("  key live_secret_key_68791341fdd94846a146f0457ff7b455 ")
    ).toBe("Key live_secret_key_68791341fdd94846a146f0457ff7b455");
  });

  it("enforces Khalti minimum amount of 1000 paisa (NPR 10) and posts integer paisa to sandbox endpoint", async () => {
    await expect(
      initiateKhaltiPayment({
        mode: "SANDBOX",
        secretKey: "05bf95cc57244045b8df5fad06748dab",
        returnUrl: "https://example.com/api/payments/khalti/callback",
        websiteUrl: "https://example.com",
        amountPaisa: 999,
        purchaseOrderId: "pay_123",
        purchaseOrderName: "Shipment PRC2612000001",
      })
    ).rejects.toThrow(/1,000 paisa|NPR 10/i);

    let capturedUrl = "";
    let capturedAuth = "";
    let capturedBody: Record<string, unknown> = {};

    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedAuth =
        (init?.headers as Record<string, string>)?.Authorization ?? "";
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          pidx: "bZQLD9wRVWo4CdESSfuSsB",
          payment_url:
            "https://test-pay.khalti.com/?pidx=bZQLD9wRVWo4CdESSfuSsB",
          expires_at: "2026-12-07T20:00:00+05:45",
          expires_in: 1800,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const res = await initiateKhaltiPayment(
      {
        mode: "SANDBOX",
        secretKey: "05bf95cc57244045b8df5fad06748dab",
        returnUrl: "https://example.com/api/payments/khalti/callback",
        websiteUrl: "https://example.com",
        amountPaisa: 1300,
        purchaseOrderId: "pay_123",
        purchaseOrderName: "Shipment PRC2612000001",
        customerInfo: { name: "Khalti Bahadur", phone: "9800000001" },
      },
      mockFetch
    );

    expect(capturedUrl).toBe(
      "https://dev.khalti.com/api/v2/epayment/initiate/"
    );
    expect(capturedAuth).toBe("Key 05bf95cc57244045b8df5fad06748dab");
    expect(capturedBody.amount).toBe(1300);
    expect(capturedBody.purchase_order_id).toBe("pay_123");
    expect(res.pidx).toBe("bZQLD9wRVWo4CdESSfuSsB");
    expect(res.payment_url).toContain("test-pay.khalti.com");
  });

  it("handles Khalti lookup HTTP 200 Completed and HTTP 400 User canceled / Expired responses", async () => {
    const mockCanceledFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          pidx: "vNTeXkSEaEXK2J4i7cQU6e",
          total_amount: 1000,
          status: "User canceled",
          transaction_id: null,
          fee: 0,
          refunded: false,
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );

    const canceledLookup = await lookupKhaltiPayment(
      {
        mode: "SANDBOX",
        secretKey: "05bf95cc57244045b8df5fad06748dab",
        pidx: "vNTeXkSEaEXK2J4i7cQU6e",
      },
      mockCanceledFetch
    );
    expect(canceledLookup.status).toBe("User canceled");

    const canceledMapped = evaluateKhaltiLookupResult({
      lookup: canceledLookup,
      expectedPidx: "vNTeXkSEaEXK2J4i7cQU6e",
      expectedAmountPaisa: 1000,
    });
    expect(canceledMapped.status).toBe("CANCELLED");

    // Amount mismatch on Completed must reject -> FAILED
    const tamperedAmount = evaluateKhaltiLookupResult({
      lookup: {
        pidx: "HT6o6PEZRWFJ5ygavzHWd5",
        total_amount: 1000,
        status: "Completed",
        transaction_id: "GFq9PFS7b2iYvL8Lir9oXe",
        fee: 0,
        refunded: false,
      },
      expectedPidx: "HT6o6PEZRWFJ5ygavzHWd5",
      expectedAmountPaisa: 2500,
    });
    expect(tamperedAmount.status).toBe("FAILED");
    expect(tamperedAmount.failureReason).toMatch(/Amount mismatch/i);

    // Exact match -> PAID
    const validPaid = evaluateKhaltiLookupResult({
      lookup: {
        pidx: "HT6o6PEZRWFJ5ygavzHWd5",
        total_amount: 2500,
        status: "Completed",
        transaction_id: "GFq9PFS7b2iYvL8Lir9oXe",
        fee: 0,
        refunded: false,
      },
      expectedPidx: "HT6o6PEZRWFJ5ygavzHWd5",
      expectedAmountPaisa: 2500,
    });
    expect(validPaid.status).toBe("PAID");
    expect(validPaid.failureReason).toBeNull();

    // Expired & Refunded mappings
    expect(
      evaluateKhaltiLookupResult({
        lookup: {
          pidx: "H889Er9gq4j92oCrePrDwf",
          total_amount: 1000,
          status: "Expired",
          transaction_id: null,
          fee: 0,
          refunded: false,
        },
        expectedPidx: "H889Er9gq4j92oCrePrDwf",
        expectedAmountPaisa: 1000,
      }).status
    ).toBe("EXPIRED");

    expect(
      evaluateKhaltiLookupResult({
        lookup: {
          pidx: "HT6o6PEZRWFJ5ygavzHWd5",
          total_amount: 1000,
          status: "Refunded",
          transaction_id: "GFq9PFS7b2iYvL8Lir9oXe",
          fee: 0,
          refunded: true,
        },
        expectedPidx: "HT6o6PEZRWFJ5ygavzHWd5",
        expectedAmountPaisa: 1000,
      }).status
    ).toBe("REFUNDED");
  });

  it("tests Khalti credentials cleanly via lookup probe", async () => {
    const okProbe: typeof fetch = async () =>
      new Response(
        JSON.stringify({ detail: "Not found.", error_key: "validation_error" }),
        { status: 400 }
      );
    const res = await testKhaltiCredentials(
      { mode: "SANDBOX", secretKey: "05bf95cc57244045b8df5fad06748dab" },
      okProbe
    );
    expect(res.ok).toBe(true);

    const badProbe: typeof fetch = async () =>
      new Response(
        JSON.stringify({ detail: "Invalid token.", status_code: 401 }),
        { status: 401 }
      );
    await expect(
      testKhaltiCredentials({ mode: "SANDBOX", secretKey: "wrong" }, badProbe)
    ).rejects.toThrow(/rejected/i);
  });

  it("signs, verifies, and rejects expired or tampered public payment tokens", () => {
    const now = new Date("2026-12-07T12:00:00Z");
    const { token } = createPublicPaymentToken({
      companyId: "comp_1",
      companySlug: "swiftroute",
      shipmentId: "ship_1",
      ttlHours: 24,
      now,
    });

    const verified = verifyPublicPaymentToken(token, {
      expectedSlug: "swiftroute",
      expectedShipmentId: "ship_1",
      now: new Date("2026-12-07T18:00:00Z"),
    });
    expect(verified.cid).toBe("comp_1");
    expect(verified.sid).toBe("ship_1");

    // Expired
    expect(() =>
      verifyPublicPaymentToken(token, {
        now: new Date("2026-12-09T00:00:00Z"),
      })
    ).toThrow(/expired/i);

    // Tampered signature
    expect(() =>
      verifyPublicPaymentToken(`${token.slice(0, -3)}abc`, { now })
    ).toThrow(/tampered|invalid/i);

    // Wrong tenant slug
    expect(() =>
      verifyPublicPaymentToken(token, { expectedSlug: "northline", now })
    ).toThrow(/does not match/i);
  });

  it("redacts secrets and PII from payment event payloads", () => {
    const sanitized = sanitizePaymentEventPayload({
      pidx: "bZQLD9wRVWo4CdESSfuSsB",
      status: "Completed",
      secretKey: "super_secret",
      mobile: "9800000001",
      email: "user@example.com",
      nested: { authorization: "Key abc" },
    }) as Record<string, unknown>;

    expect(sanitized.pidx).toBe("bZQLD9wRVWo4CdESSfuSsB");
    expect(sanitized.secretKey).toBe("[REDACTED]");
    expect(sanitized.mobile).toBe("[REDACTED]");
    expect(sanitized.email).toBe("[REDACTED]");
    expect((sanitized.nested as Record<string, unknown>).authorization).toBe(
      "[REDACTED]"
    );
  });
});
