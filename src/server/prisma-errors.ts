import { Prisma } from "@prisma/client";

export const TRANSIENT_DB_ERROR_CODES = new Set([
  "P1001", // Can't reach database server
  "P1002", // Database server timed out
  "P1008", // Operations timed out
  "P1017", // Server has closed the connection
]);

const TRANSIENT_MESSAGE_PATTERNS = [
  /can't reach database server/i,
  /server has closed the connection/i,
  /connection terminated unexpectedly/i,
  /connection reset by peer/i,
  /timed out fetching a new connection/i,
  /operations timed out/i,
  /econnreset/i,
  /etimedout/i,
];

export function getPrismaErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== "object") return undefined;
  const e = err as { code?: unknown; errorCode?: unknown };
  if (typeof e.code === "string" && e.code.length > 0) return e.code;
  if (typeof e.errorCode === "string" && e.errorCode.length > 0) {
    return e.errorCode;
  }
  return undefined;
}

export function getPrismaErrorMeta(
  err: unknown
): Record<string, unknown> | undefined {
  if (!err || typeof err !== "object") return undefined;
  const meta = (err as { meta?: unknown }).meta;
  if (meta && typeof meta === "object") {
    return meta as Record<string, unknown>;
  }
  return undefined;
}

export function isTransientDbError(err: unknown): boolean {
  const code = getPrismaErrorCode(err);
  if (code && TRANSIENT_DB_ERROR_CODES.has(code)) {
    return true;
  }

  if (err instanceof Prisma.PrismaClientInitializationError) {
    // Initialization failures without a permanent auth/schema error code are typically cold-start / network issues
    if (!err.errorCode || TRANSIENT_DB_ERROR_CODES.has(err.errorCode)) {
      return true;
    }
  }

  if (err instanceof Error) {
    return TRANSIENT_MESSAGE_PATTERNS.some((pattern) =>
      pattern.test(err.message)
    );
  }

  return false;
}

export function getUniqueConstraintTargets(err: unknown): string[] {
  const meta = getPrismaErrorMeta(err);
  if (!meta) return [];
  const target = meta.target;
  if (Array.isArray(target)) {
    return target.map((t) => String(t));
  }
  if (typeof target === "string" && target.length > 0) {
    return [target];
  }
  return [];
}

export function isUniqueConstraintError(
  err: unknown,
  fieldHint?: string
): boolean {
  if (getPrismaErrorCode(err) !== "P2002") return false;
  if (!fieldHint) return true;
  const hint = fieldHint.toLowerCase();
  const targets = getUniqueConstraintTargets(err);
  if (targets.some((t) => t.toLowerCase().includes(hint))) {
    return true;
  }
  if (err instanceof Error && err.message.toLowerCase().includes(hint)) {
    return true;
  }
  return false;
}

export interface ClassifiedDbError {
  code: string;
  message: string;
}

export function classifyPrismaError(err: unknown): ClassifiedDbError | null {
  const code = getPrismaErrorCode(err);

  if (isTransientDbError(err)) {
    return {
      code: code ?? "DB_CONNECTION_ERROR",
      message:
        "The database connection was temporarily unavailable (cold start or network timeout). Please try again.",
    };
  }

  if (code === "P2028") {
    return {
      code: "P2028",
      message:
        "The database transaction timed out while saving your request. Please try again.",
    };
  }

  if (code === "P2002") {
    const targets = getUniqueConstraintTargets(err);
    const joined = targets.join(", ");
    if (targets.some((t) => t.toLowerCase().includes("trackingnumber"))) {
      return {
        code: "P2002",
        message:
          "A tracking number conflict occurred. Please try again to generate a new tracking number.",
      };
    }
    if (targets.some((t) => t.toLowerCase().includes("idempotencykey"))) {
      return {
        code: "P2002",
        message: "This booking request has already been processed.",
      };
    }
    return {
      code: "P2002",
      message: joined
        ? `A record with the same ${joined} already exists.`
        : "A duplicate record conflict occurred. Please check your input and try again.",
    };
  }

  if (code === "P2003") {
    return {
      code: "P2003",
      message:
        "A referenced record (branch, service, customer, or partner) is invalid or no longer exists.",
    };
  }

  if (code === "P2025") {
    return {
      code: "P2025",
      message: "The requested record could not be found.",
    };
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    return {
      code: "DB_VALIDATION_ERROR",
      message:
        "Invalid data was provided for this operation. Please review all fields and try again.",
    };
  }

  if (code && /^P\d{4}$/.test(code)) {
    return {
      code,
      message: `Database operation failed (${code}). Please try again.`,
    };
  }

  return null;
}
