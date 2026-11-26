import { NextResponse } from "next/server";
import { desc, inArray, eq } from "drizzle-orm";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getDb } from "@/lib/db/client";
import { accounts, credentials } from "@/lib/db/schema";
import { getAccountById, getAccountByPhone, hasCredentials } from "@/lib/services/account-service";
import { issueOnboardingToken } from "@/lib/auth/tokens";
import { revokeAllAccountSessions } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/services/audit-service";
import { normalizeEthiopianPhone } from "@/lib/phone";

function normalizeRequiredMobilePhone(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const eth = normalizeEthiopianPhone(raw);
  if (eth) return eth;
  const compact = raw.replace(/[\s\-().]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : null;
}

/**
 * GET /api/admin/staff
 * Lists platform operations & admin accounts (ops_admin, super_admin).
 * Strictly super_admin only.
 */
export async function GET(req: Request) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error || "Authentication required" }, { status: auth.status });
  }

  if (auth.account.role !== "super_admin") {
    return NextResponse.json(
      { error: "Forbidden: Super Admin access required" },
      { status: 403 }
    );
  }

  const db = getDb();
  const staffRows = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      phone: accounts.phone,
      role: accounts.role,
      telegramId: accounts.telegramId,
      isActive: accounts.isActive,
      createdAt: accounts.createdAt,
      updatedAt: accounts.updatedAt,
    })
    .from(accounts)
    .where(inArray(accounts.role, ["ops_admin", "super_admin"]))
    .orderBy(desc(accounts.createdAt));

  const staffIds = staffRows.map((s) => s.id);
  const credRows =
    staffIds.length > 0
      ? await db
          .select({ accountId: credentials.accountId })
          .from(credentials)
          .where(inArray(credentials.accountId, staffIds))
      : [];
  const hasCredSet = new Set(credRows.map((c) => c.accountId));

  return NextResponse.json({
    status: "ok",
    staff: staffRows.map((s) => ({
      ...s,
      needsPasswordSetup: !hasCredSet.has(s.id),
    })),
  });
}

/**
 * POST /api/admin/staff
 * Provisions a new ops_admin account (or promotes a plain user account) and issues a setup link.
 * Strictly super_admin only.
 */
export async function POST(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error || "Authentication required" }, { status: auth.status });
    }

    if (auth.account.role !== "super_admin") {
      return NextResponse.json(
        { error: "Forbidden: only super_admin can provision ops_admin staff" },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { name, phone, telegramId } = body;

    if (!phone || typeof phone !== "string") {
      return NextResponse.json({ error: "Mobile phone number is required" }, { status: 400 });
    }

    const normalizedPhone = normalizeRequiredMobilePhone(phone);
    if (!normalizedPhone) {
      return NextResponse.json({ error: "Valid mobile phone number is required" }, { status: 400 });
    }

    const trimmedName = typeof name === "string" && name.trim() ? name.trim() : "Operations Staff";
    const trimmedTg = typeof telegramId === "string" && telegramId.trim() ? telegramId.trim() : null;

    const db = getDb();
    let target = await getAccountByPhone(normalizedPhone);

    if (target) {
      if (target.role !== "user" && target.role !== "ops_admin") {
        return NextResponse.json(
          { error: `Account already holds role '${target.role}' and cannot be reassigned to ops_admin` },
          { status: 409 }
        );
      }

      const [updated] = await db
        .update(accounts)
        .set({
          role: "ops_admin",
          isActive: true,
          ...(typeof name === "string" && name.trim() ? { name: trimmedName } : {}),
          ...(trimmedTg !== null ? { telegramId: trimmedTg } : {}),
          updatedAt: new Date(),
        })
        .where(eq(accounts.id, target.id))
        .returning();
      target = updated;
    } else {
      const [created] = await db
        .insert(accounts)
        .values({
          name: trimmedName,
          phone: normalizedPhone,
          role: "ops_admin",
          telegramId: trimmedTg,
          isActive: true,
        })
        .returning();
      target = created;
    }

    const credsExist = await hasCredentials(target.id);
    let inviteUrl: string | undefined;
    let onboardingToken: string | undefined;
    if (!credsExist) {
      const tokenRecord = await issueOnboardingToken(target.id);
      onboardingToken = tokenRecord.token;
      inviteUrl = `/onboard?token=${tokenRecord.token}`;
    }

    await logAuditEvent({
      actorId: auth.account.id,
      action: "admin.ops_staff_provisioned",
      targetType: "account",
      targetId: target.id,
      metadata: {
        role: "ops_admin",
        phone: target.phone,
      },
    });

    return NextResponse.json(
      {
        status: "ok",
        staff: {
          id: target.id,
          name: target.name,
          phone: target.phone,
          role: target.role,
          telegramId: target.telegramId,
          isActive: target.isActive,
          needsPasswordSetup: !credsExist,
        },
        inviteUrl,
        onboardingToken,
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to provision ops staff";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/**
 * PATCH /api/admin/staff
 * Activates or deactivates an ops_admin account (revoking sessions upon deactivation).
 * Strictly super_admin only.
 */
export async function PATCH(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error || "Authentication required" }, { status: auth.status });
    }

    if (auth.account.role !== "super_admin") {
      return NextResponse.json(
        { error: "Forbidden: only super_admin can update admin staff" },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { accountId, isActive } = body;

    if (!accountId || typeof accountId !== "string" || typeof isActive !== "boolean") {
      return NextResponse.json(
        { error: "accountId and boolean isActive are required" },
        { status: 400 }
      );
    }

    if (accountId === auth.account.id) {
      return NextResponse.json(
        { error: "Cannot change your own active status" },
        { status: 400 }
      );
    }

    const target = await getAccountById(accountId);
    if (!target) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    if (target.role === "super_admin") {
      return NextResponse.json(
        { error: "Forbidden: cannot deactivate a super_admin account" },
        { status: 403 }
      );
    }

    if (target.role !== "ops_admin") {
      return NextResponse.json(
        { error: "Target account is not an ops_admin account" },
        { status: 400 }
      );
    }

    const db = getDb();
    const [updated] = await db
      .update(accounts)
      .set({ isActive, updatedAt: new Date() })
      .where(eq(accounts.id, accountId))
      .returning();

    if (!isActive) {
      await revokeAllAccountSessions(accountId);
    }

    await logAuditEvent({
      actorId: auth.account.id,
      action: "admin.ops_staff_updated",
      targetType: "account",
      targetId: accountId,
      metadata: { isActive },
    });

    return NextResponse.json({
      status: "ok",
      staff: {
        id: updated.id,
        name: updated.name,
        phone: updated.phone,
        role: updated.role,
        telegramId: updated.telegramId,
        isActive: updated.isActive,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update staff account";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
