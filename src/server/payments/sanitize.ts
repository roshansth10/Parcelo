import type { Prisma } from "@prisma/client";

const REDACTED_KEY_PATTERN =
  /secret|token|authorization|password|apikey|api_key|signature|mobile|phone|email|cookie/i;

export function sanitizePaymentEventPayload(
  input: Record<string, unknown>
): Prisma.InputJsonValue {
  const walk = (val: unknown, depth: number): unknown => {
    if (depth > 4) return "[truncated]";
    if (
      val === null ||
      typeof val === "boolean" ||
      typeof val === "number"
    ) {
      return val;
    }
    if (typeof val === "string") {
      return val.length > 300 ? `${val.slice(0, 300)}...` : val;
    }
    if (Array.isArray(val)) {
      return val.slice(0, 25).map((item) => walk(item, depth + 1));
    }
    if (val && typeof val === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (REDACTED_KEY_PATTERN.test(k)) {
          out[k] = "[REDACTED]";
        } else if (v !== undefined) {
          out[k] = walk(v, depth + 1);
        }
      }
      return out;
    }
    return String(val);
  };

  return walk(input, 0) as Prisma.InputJsonValue;
}
