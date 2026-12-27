import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { setupTestDatabase, type TestDbInstance } from "../helpers/db";
import { checkRateLimit, resetRateLimits } from "@/lib/auth/rate-limit";

describe("Postgres-backed rate limiter", () => {
  let testDb: TestDbInstance;

  beforeAll(async () => {
    testDb = await setupTestDatabase();
  });

  afterAll(async () => {
    await testDb.cleanup();
  });

  beforeEach(async () => {
    await resetRateLimits();
  });

  it("allows up to limit requests and blocks the (limit + 1)-th with retryAfterSeconds >= 1", async () => {
    const key = "login:1.2.3.4:+251911000001";

    for (let i = 0; i < 3; i++) {
      const res = await checkRateLimit(key, 3, 60_000);
      expect(res.allowed).toBe(true);
      expect(res.retryAfterSeconds).toBe(0);
    }

    const blocked = await checkRateLimit(key, 3, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it("isolates buckets by key", async () => {
    const a1 = await checkRateLimit("key-a", 1, 60_000);
    const a2 = await checkRateLimit("key-a", 1, 60_000);
    const b1 = await checkRateLimit("key-b", 1, 60_000);

    expect(a1.allowed).toBe(true);
    expect(a2.allowed).toBe(false);
    expect(b1.allowed).toBe(true);
  });

  it("resets cleanly once the window expires", async () => {
    const key = "expire-test";
    expect((await checkRateLimit(key, 1, 60_000)).allowed).toBe(true);
    expect((await checkRateLimit(key, 1, 60_000)).allowed).toBe(false);

    await testDb.db.execute(
      sql`UPDATE rate_limits SET expires_at = now() - interval '1 second' WHERE key = ${key}`
    );

    const afterExpiry = await checkRateLimit(key, 1, 60_000);
    expect(afterExpiry.allowed).toBe(true);
    expect(afterExpiry.retryAfterSeconds).toBe(0);
  });

  it("clears persisted rows on resetRateLimits()", async () => {
    expect((await checkRateLimit("clear-test", 1, 60_000)).allowed).toBe(true);
    expect((await checkRateLimit("clear-test", 1, 60_000)).allowed).toBe(false);

    await resetRateLimits();

    const rows = await testDb.db.execute<{ count: number }>(
      sql`SELECT count(*)::int AS count FROM rate_limits`
    );
    expect(rows.rows[0]?.count).toBe(0);
    expect((await checkRateLimit("clear-test", 1, 60_000)).allowed).toBe(true);
  });
});
