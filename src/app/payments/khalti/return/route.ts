import { handleKhaltiReturnGet } from "@/server/payments/khalti-callback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handleKhaltiReturnGet;
