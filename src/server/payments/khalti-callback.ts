import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/server/db";
import { checkRateLimit } from "@/server/security/rate-limit";
import { verifyPublicPaymentToken } from "@/server/payments/token";
import {
  reconcileKhaltiPaymentById,
  resolveAppBaseUrl,
} from "@/server/services/payments";

/**
 * Handles GET return callbacks from Khalti KPG-2 Web Checkout.
 * Security rule per Khalti docs: NEVER trust callback query parameters (status/amount/etc.).
 * Look up strictly by our stored `pidx`, then verify via server-side POST /epayment/lookup/.
 */
export async function handleKhaltiReturnGet(request: NextRequest) {
  const appBase = resolveAppBaseUrl(request.nextUrl.origin);
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown";

  try {
    checkRateLimit(`khalti-cb:${ip}`, 40, 60_000);
  } catch {
    return NextResponse.json(
      { error: "Too many callback requests. Please wait and refresh." },
      { status: 429 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const pidx = sp.get("pidx")?.trim() || null;
  const purchaseOrderId = sp.get("purchase_order_id")?.trim() || null;
  const mobile = sp.get("mobile")?.trim() || null;
  const publicToken = sp.get("token")?.trim() || null;

  if (!pidx) {
    return NextResponse.redirect(new URL("/pay/result/invalid", appBase));
  }

  try {
    // Look up strictly by stored unique pidx; ignore unknown pidx values cleanly.
    const candidate = await prisma.gatewayPayment.findUnique({
      where: { pidx },
      select: { id: true, transactionUuid: true },
    });

    if (!candidate) {
      return NextResponse.redirect(new URL("/pay/result/not-found", appBase));
    }

    // ALWAYS call Khalti's official lookup endpoint server-side; never trust callback query status
    const verified = await reconcileKhaltiPaymentById(candidate.id, {
      callbackPidx: pidx,
      callbackPurchaseOrderId: purchaseOrderId,
      callbackMobile: mobile,
      source: "khalti.callback",
    });

    // If initiated via a valid public payment link and payment failed/cancelled, allow immediate retry on the public link
    if (publicToken && verified.status !== "PAID") {
      try {
        const claims = verifyPublicPaymentToken(publicToken, {
          expectedShipmentId: verified.shipmentId,
        });
        if (claims.cid === verified.companyId) {
          const retryUrl = new URL(
            `/c/${verified.companySlug}/pay/${encodeURIComponent(publicToken)}`,
            appBase
          );
          retryUrl.searchParams.set("tx", verified.transactionUuid);
          return NextResponse.redirect(retryUrl);
        }
      } catch {
        // Token expired while user was on Khalti -> fall through to universal result page
      }
    }

    const destUrl = new URL(
      `/pay/result/${encodeURIComponent(verified.transactionUuid)}`,
      appBase
    );
    if (publicToken) {
      destUrl.searchParams.set("token", publicToken);
    }
    return NextResponse.redirect(destUrl);
  } catch (err) {
    console.error("[Khalti Callback Error]", {
      pidx,
      purchaseOrderId,
      message: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.redirect(new URL("/pay/result/error", appBase));
  }
}
