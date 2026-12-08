import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { reconcileStalePendingPayments } from "@/server/services/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isValidCronAuth(authHeader: string | null): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || !authHeader) return false;
  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  const actual = Buffer.from(authHeader.trim(), "utf8");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export async function GET(request: Request) {
  if (!isValidCronAuth(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const url = new URL(request.url);
    const rawMinAge = Number(url.searchParams.get("minAgeMinutes"));
    const minAgeMinutes =
      Number.isFinite(rawMinAge) && rawMinAge >= 1
        ? Math.min(1440, Math.floor(rawMinAge))
        : 5;
    const summary = await reconcileStalePendingPayments({
      batchSize: 40,
      minAgeMinutes,
    });
    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    console.error("[Payments Reconcile Cron Error]", {
      message: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { ok: false, error: "Reconciliation failed" },
      { status: 500 }
    );
  }
}
