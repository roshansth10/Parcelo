import { ZodError, type ZodTypeAny, type z } from "zod";
import { AppError } from "@/server/errors";
import {
  classifyPrismaError,
  getPrismaErrorCode,
  getPrismaErrorMeta,
} from "@/server/prisma-errors";

export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: string;
      code?: string;
      fieldErrors?: Record<string, string[]>;
    };

function isNextInternalError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const digest = (err as { digest?: unknown }).digest;
  return (
    typeof digest === "string" &&
    (digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_NOT_FOUND"))
  );
}

export async function runAction<T>(
  fn: () => Promise<T>
): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (err) {
    if (isNextInternalError(err)) {
      throw err;
    }
    if (err instanceof ZodError) {
      const flattened = err.flatten();
      const firstMessage =
        Object.values(flattened.fieldErrors).flat()[0] ||
        flattened.formErrors[0] ||
        "Invalid input";
      return {
        ok: false,
        error: firstMessage,
        code: "VALIDATION_ERROR",
        fieldErrors: flattened.fieldErrors as Record<string, string[]>,
      };
    }
    if (err instanceof AppError) {
      return {
        ok: false,
        error: err.message,
        code: err.code,
        fieldErrors: err.fieldErrors,
      };
    }

    const prismaCode = getPrismaErrorCode(err);
    const prismaMeta = getPrismaErrorMeta(err);
    console.error("[ServerAction Error]", {
      name: err instanceof Error ? err.name : typeof err,
      code: prismaCode,
      meta: prismaMeta,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });

    const classified = classifyPrismaError(err);
    if (classified) {
      return {
        ok: false,
        error: classified.message,
        code: classified.code,
      };
    }

    return {
      ok: false,
      error:
        err instanceof Error && err.message
          ? `Request failed: ${err.message}`
          : "An unexpected server error occurred. Please try again.",
      code: prismaCode ?? "INTERNAL_ERROR",
    };
  }
}

export function createValidatedAction<TSchema extends ZodTypeAny, TResult>(
  schema: TSchema,
  handler: (input: z.infer<TSchema>) => Promise<TResult>
): (rawInput: z.infer<TSchema>) => Promise<ActionResult<TResult>> {
  return async (rawInput) => {
    return runAction(async () => {
      const parsed = schema.parse(rawInput);
      return handler(parsed);
    });
  };
}
