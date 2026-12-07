import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Normalizes DATABASE_URL with safe serverless/Neon defaults without overriding
 * any explicit query parameters already configured by the operator.
 */
export function buildDatabaseUrl(
  rawUrl: string | undefined,
  env: { nodeEnv?: string; vercel?: string } = {
    nodeEnv: process.env.NODE_ENV,
    vercel: process.env.VERCEL,
  }
): string | undefined {
  if (!rawUrl) return undefined;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }

  if (
    parsed.protocol !== "postgresql:" &&
    parsed.protocol !== "postgres:"
  ) {
    return rawUrl;
  }

  const host = parsed.hostname.toLowerCase();
  const isNeonOrPooler =
    host.includes("neon.tech") ||
    host.includes("-pooler") ||
    parsed.searchParams.get("pgbouncer") === "true";
  const isServerlessOrProd =
    env.vercel === "1" || env.nodeEnv === "production" || isNeonOrPooler;

  // Give Neon serverless cold starts enough time to wake compute + connect.
  if (!parsed.searchParams.has("connect_timeout")) {
    parsed.searchParams.set("connect_timeout", "15");
  }

  // Allow queued queries to wait for a connection during bursts / cold starts.
  if (!parsed.searchParams.has("pool_timeout")) {
    parsed.searchParams.set("pool_timeout", "20");
  }

  // Keep per-lambda pool size bounded in serverless / pooled environments.
  if (!parsed.searchParams.has("connection_limit") && isServerlessOrProd) {
    parsed.searchParams.set("connection_limit", "5");
  }

  // Neon pooled endpoints use PgBouncer transaction pooling; Prisma requires pgbouncer=true.
  if (host.includes("-pooler") && !parsed.searchParams.has("pgbouncer")) {
    parsed.searchParams.set("pgbouncer", "true");
  }

  return parsed.toString();
}

function createPrismaClient(): PrismaClient {
  const url = buildDatabaseUrl(process.env.DATABASE_URL);
  return new PrismaClient({
    ...(url ? { datasources: { db: { url } } } : {}),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

// Always cache a single PrismaClient on globalThis (both dev and production
// serverless warm invocations) to reuse the connection pool across requests.
export const prisma: PrismaClient =
  globalForPrisma.prisma ?? createPrismaClient();

globalForPrisma.prisma = prisma;
