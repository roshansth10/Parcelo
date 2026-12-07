import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { requireTenantAuth } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { assertSameOrigin } from "@/server/security/origin";
import { checkRateLimit } from "@/server/security/rate-limit";
import { verifyPublicPaymentToken } from "@/server/payments/token";
import { submitBankTransferProof } from "@/server/services/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);

    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip")?.trim() ||
      "unknown";

    const formData = await request.formData();
    const slipFile = formData.get("slip");
    if (!(slipFile instanceof File)) {
      return NextResponse.json(
        { ok: false, error: "Deposit slip file (image or PDF) is required." },
        { status: 400 }
      );
    }

    const publicToken = String(formData.get("publicToken") ?? "").trim();
    const shipmentId = String(formData.get("shipmentId") ?? "").trim();

    let companyId: string;
    let initiatedByUserId: string | null = null;

    if (publicToken) {
      checkRateLimit(`bank-submit-pub:${ip}`, 10, 60_000);
      const claims = verifyPublicPaymentToken(publicToken, {
        expectedShipmentId: shipmentId || undefined,
      });
      companyId = claims.cid;
    } else {
      const ctx = await requireTenantAuth({ redirectOnFail: false });
      checkRateLimit(`bank-submit-staff:${ctx.userId}`, 20, 60_000);
      companyId = ctx.companyId;
      initiatedByUserId = ctx.userId;
    }

    const arrayBuf = await slipFile.arrayBuffer();
    const slipBuffer = Buffer.from(arrayBuf);

    const saved = await submitBankTransferProof({
      companyId,
      initiatedByUserId,
      slipBuffer,
      slipOriginalName: slipFile.name,
      fields: {
        shipmentId,
        idempotencyKey: String(formData.get("idempotencyKey") ?? "").trim(),
        bankAccountId: String(formData.get("bankAccountId") ?? "").trim(),
        depositorName: String(formData.get("depositorName") ?? "").trim(),
        bankReferenceNo: String(formData.get("bankReferenceNo") ?? "").trim(),
        amountNpr: Number(formData.get("amountNpr") ?? 0),
        depositDate: String(formData.get("depositDate") ?? "").trim(),
        publicToken,
      },
    });

    return NextResponse.json({ ok: true, data: saved }, { status: 201 });
  } catch (err) {
    if (err instanceof ZodError) {
      const flattened = err.flatten();
      const first =
        Object.values(flattened.fieldErrors).flat()[0] ||
        flattened.formErrors[0] ||
        "Invalid bank transfer details";
      return NextResponse.json(
        {
          ok: false,
          error: first,
          fieldErrors: flattened.fieldErrors,
        },
        { status: 400 }
      );
    }
    if (err instanceof AppError) {
      return NextResponse.json(
        {
          ok: false,
          error: err.message,
          code: err.code,
          fieldErrors: err.fieldErrors,
        },
        { status: err.statusCode }
      );
    }
    console.error("[BankTransfer Submit Error]", {
      message: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      {
        ok: false,
        error: "Unable to submit bank transfer proof. Please try again.",
      },
      { status: 500 }
    );
  }
}
