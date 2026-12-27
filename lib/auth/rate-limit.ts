import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";

/**
 * Postgres-backed sliding/fixed-window rate limiter for authentication and contact routes.
 * Shares state across serverless instances (Vercel) and multi-process Node deployments.
 */

let lastPrunedAt = Date.now();
const PRUNE_INTERVAL_MS = 5 * 60_000;

async function pruneExpiredIfDue(): Promise<void> {
  const now = Date.now();
  if (now - lastPrunedAt < PRUNE_INTERVAL_MS) return;
  lastPrunedAt = now;
  try {
    const db = getDb();
    await db.execute(sql`DELETE FROM rate_limits WHERE expires_at <= now()`);
  } catch {
    // Opportunistic cleanup should never break the caller
  }
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/**
 * Atomically records a request for `key` within `windowMs` and checks against `limit`.
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult> {
  const now = new Date();
  const newExpiresAt = new Date(now.getTime() + windowMs);
  const maxCount = limit + 1;

  const db = getDb();
  const result = await db.execute<{ count: number; expires_at: string | Date }>(sql`
    INSERT INTO rate_limits (key, window_start, count, expires_at)
    VALUES (${key}, ${now.toISOString()}::timestamptz, 1, ${newExpiresAt.toISOString()}::timestamptz)
    ON CONFLICT (key) DO UPDATE SET
      window_start = CASE
        WHEN rate_limits.expires_at <= ${now.toISOString()}::timestamptz THEN ${now.toISOString()}::timestamptz
        ELSE rate_limits.window_start
      END,
      count = CASE
        WHEN rate_limits.expires_at <= ${now.toISOString()}::timestamptz THEN 1
        ELSE LEAST(rate_limits.count + 1, ${maxCount})
      END,
      expires_at = CASE
        WHEN rate_limits.expires_at <= ${now.toISOString()}::timestamptz THEN ${newExpiresAt.toISOString()}::timestamptz
        ELSE rate_limits.expires_at
      END
    RETURNING count, expires_at
  `);

  void pruneExpiredIfDue();

  const row = result.rows[0];
  const count = Number(row?.count ?? 1);
  const expiresAt = row?.expires_at ? new Date(row.expires_at) : newExpiresAt;

  if (count > limit) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((expiresAt.getTime() - now.getTime()) / 1000)
    );
    return { allowed: false, retryAfterSeconds };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Extracts the client IP address from request headers.
 *
 * A reverse proxy (nginx `$proxy_add_x_forwarded_for`, Caddy, etc.) appends the
 * address it saw to `x-forwarded-for`, so the rightmost entry is the one the proxy
 * vouches for. Entries to its left come from the client and can be forged, which
 * would let an attacker pick a fresh rate-limit bucket per request.
 * Set TRUSTED_PROXY_HOPS when more than one proxy sits in front of the app.
 */
export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const trusted = Math.max(1, Number(process.env.TRUSTED_PROXY_HOPS) || 1);
    const candidate = hops[Math.max(0, hops.length - trusted)];
    if (candidate) return candidate;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

/**
 * Clears all rate-limit buckets (for isolated test suites).
 */
export async function resetRateLimits(): Promise<void> {
  lastPrunedAt = Date.now();
  try {
    const db = getDb();
    await db.execute(sql`DELETE FROM rate_limits`);
  } catch {
    // Ignore when called before test DB migrations create the table
  }
}
