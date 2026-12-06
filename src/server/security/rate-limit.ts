import { RateLimitedError } from "@/server/errors";

interface RateLimitEntry {
  timestamps: number[];
}

const globalForRateLimit = globalThis as unknown as {
  rateLimitStore: Map<string, RateLimitEntry> | undefined;
};

const store =
  globalForRateLimit.rateLimitStore ?? new Map<string, RateLimitEntry>();

if (process.env.NODE_ENV !== "production") {
  globalForRateLimit.rateLimitStore = store;
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): void {
  const now = Date.now();
  const cutoff = now - windowMs;
  const entry = store.get(key) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

  if (entry.timestamps.length >= limit) {
    store.set(key, entry);
    throw new RateLimitedError();
  }

  entry.timestamps.push(now);
  store.set(key, entry);

  // Opportunistic cleanup when map grows large
  if (store.size > 5000) {
    for (const [k, v] of store.entries()) {
      const active = v.timestamps.filter((t) => t > now - 30 * 60 * 1000);
      if (active.length === 0) {
        store.delete(k);
      } else {
        v.timestamps = active;
      }
    }
  }
}

export function resetRateLimitForTest(prefix?: string): void {
  if (!prefix) {
    store.clear();
    return;
  }
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}
