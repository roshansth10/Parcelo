import "server-only";
import crypto from "node:crypto";
import { ValidationError } from "@/server/errors";

export interface PublicPaymentTokenPayload {
  v: 1;
  cid: string; // companyId
  slug: string; // company slug
  sid: string; // shipmentId
  exp: number; // unix epoch seconds
  jti: string; // random nonce
}

function getSigningKey(): Buffer {
  const customSecret = process.env.PAYMENT_LINK_SECRET?.trim();
  if (customSecret && customSecret.length >= 32) {
    return crypto.createHash("sha256").update(customSecret, "utf8").digest();
  }

  const rawAppKey = process.env.APP_ENCRYPTION_KEY;
  if (!rawAppKey) {
    throw new Error("APP_ENCRYPTION_KEY is not configured");
  }
  const master = Buffer.from(rawAppKey, "base64");
  if (master.length !== 32) {
    throw new Error("APP_ENCRYPTION_KEY must decode to 32 bytes");
  }
  return Buffer.from(
    crypto.hkdfSync(
      "sha256",
      master,
      Buffer.alloc(0),
      Buffer.from("parcelo-public-payment-link-v1", "utf8"),
      32
    )
  );
}

function signEncodedPayload(encodedPayload: string): string {
  const key = getSigningKey();
  return crypto
    .createHmac("sha256", key)
    .update(encodedPayload, "utf8")
    .digest("base64url");
}

export function createPublicPaymentToken(params: {
  companyId: string;
  companySlug: string;
  shipmentId: string;
  ttlHours?: number;
  now?: Date;
}): { token: string; expiresAt: Date } {
  const nowSec = Math.floor((params.now ?? new Date()).getTime() / 1000);
  const ttlHours = Math.max(1, Math.min(720, params.ttlHours ?? 168));
  const exp = nowSec + ttlHours * 3600;

  const payload: PublicPaymentTokenPayload = {
    v: 1,
    cid: params.companyId,
    slug: params.companySlug,
    sid: params.shipmentId,
    exp,
    jti: crypto.randomBytes(8).toString("hex"),
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = signEncodedPayload(encoded);
  return {
    token: `${encoded}.${sig}`,
    expiresAt: new Date(exp * 1000),
  };
}

export function verifyPublicPaymentToken(
  token: string,
  options?: { expectedSlug?: string; expectedShipmentId?: string; now?: Date }
): PublicPaymentTokenPayload {
  if (!token || typeof token !== "string") {
    throw new ValidationError("Invalid payment link");
  }
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new ValidationError("Malformed payment link");
  }

  const [encoded, providedSig] = parts;
  const expectedSig = signEncodedPayload(encoded);

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    throw new ValidationError("Invalid or tampered payment link");
  }

  let parsed: PublicPaymentTokenPayload;
  try {
    parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as PublicPaymentTokenPayload;
  } catch {
    throw new ValidationError("Invalid payment link payload");
  }

  if (
    parsed.v !== 1 ||
    typeof parsed.cid !== "string" ||
    typeof parsed.slug !== "string" ||
    typeof parsed.sid !== "string" ||
    typeof parsed.exp !== "number"
  ) {
    throw new ValidationError("Invalid payment link claims");
  }

  const nowSec = Math.floor((options?.now ?? new Date()).getTime() / 1000);
  if (parsed.exp <= nowSec) {
    throw new ValidationError(
      "This payment link has expired. Please request a fresh payment link from the courier office."
    );
  }

  if (options?.expectedSlug && parsed.slug !== options.expectedSlug) {
    throw new ValidationError("Payment link does not match this courier portal");
  }

  if (
    options?.expectedShipmentId &&
    parsed.sid !== options.expectedShipmentId
  ) {
    throw new ValidationError("Payment link does not match this shipment");
  }

  return parsed;
}
