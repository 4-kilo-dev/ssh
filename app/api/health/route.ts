import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { healthCheck } from "@/lib/db/schema";
import { authenticateSession } from "@/lib/auth/require-auth";

const MAX_NOTE_LENGTH = 200;

/**
 * GET /api/health
 * Public liveness probe used by the deploy workflow. Proves the database answers
 * a query without reading table contents.
 */
export async function GET() {
  try {
    const db = getDb();
    await db.execute(sql`SELECT 1`);
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(healthCheck);
    return NextResponse.json({
      status: "ok",
      db: true,
      count,
    });
  } catch (error) {
    console.error("[/api/health GET]", error);
    return NextResponse.json({ status: "error", error: "Database unavailable" }, { status: 500 });
  }
}

/**
 * POST /api/health
 * Proves database write capability. Restricted to super_admin so anonymous
 * callers cannot insert rows.
 */
export async function POST(req: Request) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  if (auth.account.role !== "super_admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await req.json().catch(() => ({ note: "health check" }));
    const note =
      typeof body?.note === "string" ? body.note.slice(0, MAX_NOTE_LENGTH) : "health check";

    const db = getDb();
    const [inserted] = await db.insert(healthCheck).values({ note }).returning();

    return NextResponse.json({
      status: "ok",
      data: inserted,
    });
  } catch (error) {
    console.error("[/api/health POST]", error);
    return NextResponse.json({ status: "error", error: "Database write failed" }, { status: 500 });
  }
}
