import { NextResponse } from "next/server";
import { getSessionTokenFromRequest, validateSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { accounts } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

function serializeAccount(account: typeof accounts.$inferSelect) {
  return {
    id: account.id,
    name: account.name,
    phone: account.phone,
    email: account.email ?? null,
    role: account.role,
    telegramId: account.telegramId,
    notificationPreferences: account.notificationPreferences ?? {
      booking: true,
      inquiry: true,
      payment: true,
      vendor: true,
    },
  };
}

/**
 * GET /api/auth/me
 *
 * Validates the session cookie and returns the authenticated account.
 * Supports Telegram Mini App backgrounding & resume verification.
 */
export async function GET(req: Request) {
  try {
    const sessionToken = getSessionTokenFromRequest(req);
    if (!sessionToken) {
      return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
    }

    const result = await validateSession(sessionToken);
    if (!result.valid || !result.account) {
      return NextResponse.json(
        { status: "unauthenticated", reason: result.reason },
        { status: 401 }
      );
    }

    return NextResponse.json({
      status: "authenticated",
      account: serializeAccount(result.account),
    });
  } catch (error) {
    console.error("[/api/auth/me]", error);
    const message = "Session verification error";
    return NextResponse.json({ status: "error", error: message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const sessionToken = getSessionTokenFromRequest(req);
    if (!sessionToken) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
    const result = await validateSession(sessionToken);
    if (!result.valid || !result.account) {
      return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const updates: Partial<typeof accounts.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (body?.name !== undefined) {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (name.length < 2 || name.length > 120) {
        return NextResponse.json({ status: "error", error: "Enter a valid name" }, { status: 400 });
      }
      updates.name = name;
    }

    if (body?.email !== undefined) {
      const email = typeof body.email === "string" ? body.email.trim() : "";
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json(
          { status: "error", error: "Enter a valid email address" },
          { status: 400 }
        );
      }
      updates.email = email || null;
    }

    if (body?.notificationPreferences && typeof body.notificationPreferences === "object") {
      const current = result.account.notificationPreferences ?? {
        booking: true,
        inquiry: true,
        payment: true,
        vendor: true,
      };
      const nextPrefs: Record<string, boolean> = { ...current };
      for (const key of ["booking", "inquiry", "payment", "vendor"]) {
        if (typeof body.notificationPreferences[key] === "boolean") {
          nextPrefs[key] = body.notificationPreferences[key];
        }
      }
      updates.notificationPreferences = nextPrefs;
    }

    if (
      updates.name === undefined &&
      updates.email === undefined &&
      updates.notificationPreferences === undefined
    ) {
      return NextResponse.json({ status: "error", error: "No changes provided" }, { status: 400 });
    }

    const db = getDb();
    const [account] = await db
      .update(accounts)
      .set(updates)
      .where(eq(accounts.id, result.account.id))
      .returning();

    return NextResponse.json({ status: "ok", account: serializeAccount(account) });
  } catch (error) {
    console.error("[/api/auth/me]", error);
    return NextResponse.json({ status: "error", error: "Unable to update profile" }, { status: 500 });
  }
}
