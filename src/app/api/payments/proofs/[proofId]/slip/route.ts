import { NextResponse } from "next/server";
import { getSession } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { getBankProofSlipForStaff } from "@/server/services/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ proofId: string }> }
) {
  try {
    const { proofId } = await context.params;
    const ctx = await getSession();
    const slip = await getBankProofSlipForStaff(ctx, proofId);

    return new NextResponse(new Uint8Array(slip.buffer), {
      status: 200,
      headers: {
        "Content-Type": slip.mimeType,
        "Content-Disposition": `inline; filename="${encodeURIComponent(slip.originalName)}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    console.error("[Payment Slip Serve Error]", {
      message: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Unable to load deposit slip" },
      { status: 500 }
    );
  }
}
