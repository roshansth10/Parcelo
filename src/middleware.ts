import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "parcelo_session";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/shipments",
  "/international",
  "/bookings",
  "/tracking",
  "/dispatch",
  "/delivery",
  "/branches",
  "/partners",
  "/customers",
  "/employees",
  "/payments",
  "/settings",
  "/agent",
  "/my",
  "/platform",
  "/print",
];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/payments/khalti/return") {
    return NextResponse.next();
  }

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (!isProtected) {
    return NextResponse.next();
  }

  const hasCookie = request.cookies.has(SESSION_COOKIE_NAME);
  if (!hasCookie) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/shipments/:path*",
    "/international/:path*",
    "/bookings/:path*",
    "/tracking/:path*",
    "/dispatch/:path*",
    "/delivery/:path*",
    "/branches/:path*",
    "/partners/:path*",
    "/customers/:path*",
    "/employees/:path*",
    "/payments/:path*",
    "/settings/:path*",
    "/agent/:path*",
    "/my/:path*",
    "/platform/:path*",
    "/print/:path*",
  ],
};
