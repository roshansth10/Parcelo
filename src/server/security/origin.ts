import { ForbiddenError } from "@/server/errors";

export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return; // Same-origin navigations or server calls may omit Origin

  const host =
    request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (!host) {
    throw new ForbiddenError("Invalid request host");
  }

  try {
    const originUrl = new URL(origin);
    if (originUrl.host !== host) {
      throw new ForbiddenError("Cross-origin request blocked");
    }
  } catch (err) {
    if (err instanceof ForbiddenError) throw err;
    throw new ForbiddenError("Invalid Origin header");
  }
}
