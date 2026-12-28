import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "../db/client";
import { accounts, notifications, type NotificationRow } from "../db/schema";
import { publishDataChanged } from "../realtime/notify";

export interface CreateNotificationInput {
  accountId: string;
  kind: string;
  title: string;
  body: string;
  href?: string | null;
}

/**
 * Persists an in-app notification for an account. Best-effort: logs failures
 * without interrupting the caller's primary flow. Respects explicit `false`
 * flags in `accounts.notificationPreferences[kind]`.
 */
export async function createNotification(input: CreateNotificationInput): Promise<NotificationRow | null> {
  try {
    const db = getDb();
    const [acct] = await db
      .select({ id: accounts.id, notificationPreferences: accounts.notificationPreferences })
      .from(accounts)
      .where(eq(accounts.id, input.accountId))
      .limit(1);

    if (!acct) return null;

    const prefs = acct.notificationPreferences ?? {};
    if (prefs[input.kind] === false) {
      return null;
    }

    const [created] = await db
      .insert(notifications)
      .values({
        accountId: input.accountId,
        kind: input.kind,
        title: input.title.trim(),
        body: input.body.trim(),
        href: input.href ?? null,
      })
      .returning();

    if (created) {
      publishDataChanged({
        domains: ["notifications"],
        recipientAccountIds: [input.accountId],
      }).catch(() => {});
    }

    return created ?? null;
  } catch (err) {
    console.error("[notification-service] createNotification failed:", err);
    return null;
  }
}

export async function listNotificationsForAccount(accountId: string, limit = 50) {
  const db = getDb();
  const safeLimit = Math.min(Math.max(limit, 1), 100);

  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.accountId, accountId))
    .orderBy(desc(notifications.createdAt))
    .limit(safeLimit);

  const unreadRows = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(and(eq(notifications.accountId, accountId), isNull(notifications.readAt)));

  return {
    notifications: rows,
    unread: unreadRows.length,
  };
}

export async function markNotificationsRead(accountId: string, ids?: string[]) {
  const db = getDb();
  const now = new Date();

  const conditions = [eq(notifications.accountId, accountId), isNull(notifications.readAt)];
  if (Array.isArray(ids) && ids.length > 0) {
    conditions.push(inArray(notifications.id, ids));
  }

  await db
    .update(notifications)
    .set({ readAt: now })
    .where(and(...conditions));

  const remaining = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(and(eq(notifications.accountId, accountId), isNull(notifications.readAt)));

  publishDataChanged({
    domains: ["notifications"],
    recipientAccountIds: [accountId],
  }).catch(() => {});

  return { unread: remaining.length };
}
