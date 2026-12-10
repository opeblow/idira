import { createHmac } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { ensureDbSchema, hasDatabase } from "@/db";

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/** A shared Postgres sliding-window counter. Keys are hashed before persistence. */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  if (!hasDatabase()) throw new Error("Rate limiting requires DATABASE_URL.");
  await ensureDbSchema();

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error("Rate limiting requires DATABASE_URL.");
  const sql = neon(dbUrl);
  const now = new Date();
  const resetBefore = new Date(now.getTime() - windowSeconds * 1000);
  const secret = process.env.RATE_LIMIT_SECRET || process.env.DATABASE_URL;
  if (!secret) throw new Error("Rate limiting requires a server-side secret.");
  const keyHash = createHmac("sha256", secret).update(key).digest("hex");
  const rows = await sql`
    INSERT INTO api_rate_limits (key, window_started_at, request_count)
    VALUES (${keyHash}, ${now.toISOString()}::timestamptz, 1)
    ON CONFLICT (key) DO UPDATE SET
      window_started_at = CASE
        WHEN api_rate_limits.window_started_at <= ${resetBefore.toISOString()}::timestamptz
          THEN EXCLUDED.window_started_at
        ELSE api_rate_limits.window_started_at
      END,
      request_count = CASE
        WHEN api_rate_limits.window_started_at <= ${resetBefore.toISOString()}::timestamptz
          THEN 1
        ELSE api_rate_limits.request_count + 1
      END
    RETURNING request_count, window_started_at
  `;
  const row = rows[0] as { request_count: number; window_started_at: Date | string } | undefined;
  if (!row) throw new Error("Could not update rate limit.");
  const startedAt = new Date(row.window_started_at).getTime();
  return {
    allowed: Number(row.request_count) <= limit,
    retryAfterSeconds: Math.max(1, Math.ceil((startedAt + windowSeconds * 1000 - Date.now()) / 1000)),
  };
}

export function getRateLimitIdentity(req: Request): string {
  const vercelIp = req.headers.get("x-vercel-forwarded-for");
  const realIp = req.headers.get("x-real-ip");
  const forwarded = req.headers.get("x-forwarded-for")?.split(",");
  const forwardedFor = forwarded?.[forwarded.length - 1]?.trim();
  return vercelIp?.split(",")[0]?.trim() || realIp || forwardedFor || "unknown-client";
}
