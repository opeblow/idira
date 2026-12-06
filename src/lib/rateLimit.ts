/**
 * Best-effort fixed-window rate limiter for routes that spend server gas.
 *
 * State lives in this server instance's memory, so on serverless hosting each
 * warm instance keeps its own counters. That still blunts a single client
 * hammering the relayer; it is not a substitute for a shared store (e.g.
 * Postgres or Redis) if the relayer ever holds meaningful value.
 */
interface Bucket {
  count: number;
  resetAt: number;
}

const globalForLimiter = globalThis as unknown as {
  __idiraRateLimit?: Map<string, Bucket>;
};

function buckets(): Map<string, Bucket> {
  if (!globalForLimiter.__idiraRateLimit) {
    globalForLimiter.__idiraRateLimit = new Map();
  }
  return globalForLimiter.__idiraRateLimit;
}

/**
 * Client IP from proxy headers. Vercel overwrites x-forwarded-for / x-real-ip with
 * the real client address, so they can't be spoofed there; behind other hosts or
 * in local dev a client can set them freely.
 */
export function clientKey(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

/**
 * Returns the number of seconds to wait if `key` has used up `limit` hits in the
 * current `windowMs`, or 0 if the request may proceed (and counts it).
 */
export function rateLimit(key: string, limit: number, windowMs: number): number {
  const now = Date.now();
  const map = buckets();
  const b = map.get(key);
  if (!b || b.resetAt <= now) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    if (map.size > 10_000) {
      for (const [k, v] of map) if (v.resetAt <= now) map.delete(k);
    }
    return 0;
  }
  if (b.count >= limit) return Math.ceil((b.resetAt - now) / 1000);
  b.count += 1;
  return 0;
}
