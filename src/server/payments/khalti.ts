import "server-only";
import type { GatewayPaymentStatus, PaymentGatewayMode } from "@prisma/client";
import { AppError, ValidationError } from "@/server/errors";

/**
 * Official Khalti ePayment (KPG-2 Web Checkout) endpoints & rules verified from:
 * - https://docs.khalti.com/khalti-epayment/
 * - https://docs.khalti.com/getting-started/
 * - https://docs.khalti.com/gotchas/
 */
export const KHALTI_ENDPOINTS: Record<PaymentGatewayMode, string> = {
  SANDBOX: "https://dev.khalti.com/api/v2",
  LIVE: "https://khalti.com/api/v2",
};

/** Minimum payable amount documented by Khalti: Rs. 10 = 1000 paisa. */
export const KHALTI_MIN_AMOUNT_PAISA = 1000;

export type FetchLike = typeof fetch;

export interface KhaltiInitiateRequest {
  mode: PaymentGatewayMode;
  secretKey: string;
  returnUrl: string;
  websiteUrl: string;
  amountPaisa: number;
  purchaseOrderId: string;
  purchaseOrderName: string;
  customerInfo?: {
    name?: string | null;
    email?: string | null;
    phone?: string | null;
  };
}

export interface KhaltiInitiateResponse {
  pidx: string;
  payment_url: string;
  expires_at: string;
  expires_in: number;
}

export interface KhaltiLookupResponse {
  pidx: string;
  total_amount: number;
  status: string;
  transaction_id: string | null;
  fee: number;
  refunded: boolean;
}

export function formatKhaltiAuthHeader(rawSecretKey: string): string {
  const cleaned = rawSecretKey.trim().replace(/^key\s+/i, "").trim();
  if (!cleaned) {
    throw new ValidationError("Khalti secret key is not configured");
  }
  return `Key ${cleaned}`;
}

function extractKhaltiErrorMessage(
  body: unknown,
  fallbackStatus: number
): string {
  if (!body || typeof body !== "object") {
    return `Khalti gateway returned HTTP ${fallbackStatus}`;
  }
  const obj = body as Record<string, unknown>;
  if (typeof obj.detail === "string" && obj.detail.trim()) {
    return obj.detail.trim();
  }
  for (const [key, val] of Object.entries(obj)) {
    if (key === "error_key" || key === "status_code") continue;
    if (Array.isArray(val) && typeof val[0] === "string") {
      return `${key}: ${val[0]}`;
    }
    if (typeof val === "string" && val.trim()) {
      return `${key}: ${val.trim()}`;
    }
  }
  return `Khalti request failed (HTTP ${fallbackStatus})`;
}

export async function initiateKhaltiPayment(
  params: KhaltiInitiateRequest,
  fetchFn: FetchLike = fetch
): Promise<KhaltiInitiateResponse> {
  if (
    !Number.isInteger(params.amountPaisa) ||
    params.amountPaisa < KHALTI_MIN_AMOUNT_PAISA
  ) {
    throw new ValidationError(
      "Khalti requires a minimum payable amount of NPR 10.00 (1,000 paisa)."
    );
  }

  const baseUrl = KHALTI_ENDPOINTS[params.mode];
  const customerInfo: Record<string, string> = {};
  if (params.customerInfo?.name?.trim()) {
    customerInfo.name = params.customerInfo.name.trim();
  }
  if (params.customerInfo?.email?.trim()) {
    customerInfo.email = params.customerInfo.email.trim();
  }
  if (params.customerInfo?.phone?.trim()) {
    customerInfo.phone = params.customerInfo.phone.trim();
  }

  const payload: Record<string, unknown> = {
    return_url: params.returnUrl,
    website_url: params.websiteUrl,
    amount: params.amountPaisa,
    purchase_order_id: params.purchaseOrderId,
    purchase_order_name: params.purchaseOrderName,
    ...(Object.keys(customerInfo).length > 0
      ? { customer_info: customerInfo }
      : {}),
  };

  let res: Response;
  try {
    res = await fetchFn(`${baseUrl}/epayment/initiate/`, {
      method: "POST",
      headers: {
        Authorization: formatKhaltiAuthHeader(params.secretKey),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new AppError(
      "Unable to reach Khalti payment gateway. Please try again.",
      "GATEWAY_UNAVAILABLE",
      502
    );
  }

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok) {
    const msg = extractKhaltiErrorMessage(body, res.status);
    if (res.status === 401) {
      throw new AppError(
        "Khalti authentication failed. Check the configured Khalti secret key and sandbox/live mode.",
        "GATEWAY_AUTH_ERROR",
        502
      );
    }
    throw new ValidationError(`Khalti could not start payment: ${msg}`);
  }

  const data = body as Partial<KhaltiInitiateResponse> | null;
  if (
    !data ||
    typeof data.pidx !== "string" ||
    !data.pidx ||
    typeof data.payment_url !== "string" ||
    !data.payment_url
  ) {
    throw new AppError(
      "Unexpected response from Khalti initiate API.",
      "GATEWAY_PROTOCOL_ERROR",
      502
    );
  }

  return {
    pidx: data.pidx,
    payment_url: data.payment_url,
    expires_at:
      typeof data.expires_at === "string"
        ? data.expires_at
        : new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    expires_in: typeof data.expires_in === "number" ? data.expires_in : 3600,
  };
}

/**
 * Calls Khalti's official POST /epayment/lookup/ verification endpoint.
 * Note from official docs ("Payment Status Code" table):
 * Khalti returns HTTP 400 (not 200) for valid lookup responses whose status is
 * "Expired" or "User canceled", with a JSON body containing { pidx, total_amount, status, ... }.
 */
export async function lookupKhaltiPayment(
  params: {
    mode: PaymentGatewayMode;
    secretKey: string;
    pidx: string;
  },
  fetchFn: FetchLike = fetch
): Promise<KhaltiLookupResponse> {
  if (!params.pidx?.trim()) {
    throw new ValidationError("Khalti pidx is required for lookup");
  }

  const baseUrl = KHALTI_ENDPOINTS[params.mode];
  let res: Response;
  try {
    res = await fetchFn(`${baseUrl}/epayment/lookup/`, {
      method: "POST",
      headers: {
        Authorization: formatKhaltiAuthHeader(params.secretKey),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ pidx: params.pidx.trim() }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new AppError(
      "Unable to reach Khalti verification service. Please try again.",
      "GATEWAY_UNAVAILABLE",
      502
    );
  }

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  const candidate = body as Record<string, unknown> | null;
  const hasLookupStatus =
    candidate !== null &&
    typeof candidate === "object" &&
    typeof candidate.status === "string" &&
    typeof candidate.pidx === "string";

  if (!res.ok && !hasLookupStatus) {
    if (res.status === 401) {
      throw new AppError(
        "Khalti verification failed due to invalid credentials.",
        "GATEWAY_AUTH_ERROR",
        502
      );
    }
    const msg = extractKhaltiErrorMessage(body, res.status);
    throw new AppError(
      `Khalti verification error: ${msg}`,
      "GATEWAY_LOOKUP_ERROR",
      502
    );
  }

  if (!hasLookupStatus || !candidate) {
    throw new AppError(
      "Malformed response from Khalti lookup API.",
      "GATEWAY_PROTOCOL_ERROR",
      502
    );
  }

  return {
    pidx: String(candidate.pidx),
    total_amount: Number(candidate.total_amount ?? 0),
    status: String(candidate.status),
    transaction_id:
      typeof candidate.transaction_id === "string" &&
      candidate.transaction_id.length > 0
        ? candidate.transaction_id
        : null,
    fee: Number(candidate.fee ?? 0),
    refunded: Boolean(candidate.refunded),
  };
}

export interface MappedKhaltiStatus {
  status: GatewayPaymentStatus;
  failureReason: string | null;
}

/**
 * Maps official Khalti lookup payloads to our internal GatewayPaymentStatus,
 * enforcing exact pidx, integer paisa amount, and non-refunded checks before PAID.
 */
export function evaluateKhaltiLookupResult(params: {
  lookup: KhaltiLookupResponse;
  expectedPidx: string;
  expectedAmountPaisa: number;
}): MappedKhaltiStatus {
  const { lookup, expectedPidx, expectedAmountPaisa } = params;

  if (lookup.pidx !== expectedPidx) {
    return {
      status: "FAILED",
      failureReason: "Khalti lookup pidx mismatch.",
    };
  }

  const normalized = lookup.status.trim().toLowerCase();

  if (
    lookup.refunded ||
    normalized === "refunded" ||
    normalized === "partially refunded"
  ) {
    return {
      status: "REFUNDED",
      failureReason: null,
    };
  }

  if (normalized === "completed") {
    if (
      !Number.isInteger(lookup.total_amount) ||
      lookup.total_amount !== expectedAmountPaisa
    ) {
      return {
        status: "FAILED",
        failureReason: `Amount mismatch: expected ${expectedAmountPaisa} paisa, Khalti reported ${lookup.total_amount} paisa.`,
      };
    }
    return {
      status: "PAID",
      failureReason: null,
    };
  }

  if (normalized === "pending" || normalized === "initiated") {
    return {
      status: "PENDING",
      failureReason: null,
    };
  }

  if (normalized === "user canceled" || normalized === "canceled") {
    return {
      status: "CANCELLED",
      failureReason: "Payment was cancelled by the payer on Khalti.",
    };
  }

  if (normalized === "expired") {
    return {
      status: "EXPIRED",
      failureReason: "Khalti payment session expired before completion.",
    };
  }

  if (normalized === "failed") {
    return {
      status: "FAILED",
      failureReason: "Khalti reported the payment as failed.",
    };
  }

  // Per official Khalti docs: "For status other than these, hold the transaction and contact KHALTI team."
  return {
    status: "PENDING",
    failureReason: `Unrecognized Khalti status "${lookup.status}" — held for review.`,
  };
}

/**
 * Verifies that a Khalti secret key authenticates against the selected environment
 * without creating a payment session, using a non-existent probe pidx on /epayment/lookup/.
 * - 401 -> invalid secret key
 * - 400 validation_error ("Not found.") -> credentials authenticated cleanly!
 */
export async function testKhaltiCredentials(
  params: { mode: PaymentGatewayMode; secretKey: string },
  fetchFn: FetchLike = fetch
): Promise<{ ok: true; mode: PaymentGatewayMode; endpoint: string }> {
  const baseUrl = KHALTI_ENDPOINTS[params.mode];
  let res: Response;
  try {
    res = await fetchFn(`${baseUrl}/epayment/lookup/`, {
      method: "POST",
      headers: {
        Authorization: formatKhaltiAuthHeader(params.secretKey),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ pidx: "parcelo_auth_probe_000000" }),
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new AppError(
      `Could not connect to Khalti (${baseUrl}).`,
      "GATEWAY_UNAVAILABLE",
      502
    );
  }

  let body: Record<string, unknown> | null = null;
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    body = null;
  }

  if (res.status === 401 || res.status === 403) {
    throw new ValidationError(
      `Khalti rejected the secret key for ${params.mode} mode (HTTP ${res.status}).`
    );
  }

  // Khalti returns 400 { detail: "Not found.", error_key: "validation_error" } when auth succeeds
  if (
    res.ok ||
    (res.status === 400 && body?.error_key === "validation_error")
  ) {
    return { ok: true, mode: params.mode, endpoint: baseUrl };
  }

  throw new AppError(
    `Unexpected response from Khalti (${res.status}).`,
    "GATEWAY_LOOKUP_ERROR",
    502
  );
}
