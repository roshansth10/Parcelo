import { ZodError, type ZodTypeAny, type z } from "zod";
import { AppError } from "@/server/errors";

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
    console.error("[ServerAction Error]", err);
    return {
      ok: false,
      error: "An unexpected error occurred. Please try again.",
      code: "INTERNAL_ERROR",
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
