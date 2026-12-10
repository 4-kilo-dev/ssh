import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { venueMembers } from "@/lib/db/schema";

export const YABOTA_CHAT_CHANNEL = "yabota_chat";

export type ChatRealtimeEventType =
  | "message.created"
  | "thread.read"
  | "payment.updated";

export interface ChatRealtimeEvent {
  type: ChatRealtimeEventType;
  threadKind: "venue" | "vendor";
  threadId: string;
  messageId?: string;
  senderId?: string;
  recipientAccountIds?: string[];
  isAutoReply?: boolean;
  ts: number;
}

export async function resolveVenueStaffRecipientIds(
  venueId: string,
  fallbackManagerId?: string | null
): Promise<string[]> {
  try {
    const db = getDb();
    const members = await db
      .select({ accountId: venueMembers.accountId })
      .from(venueMembers)
      .where(and(eq(venueMembers.venueId, venueId), eq(venueMembers.isActive, true)));

    const ids = new Set<string>();
    if (fallbackManagerId) ids.add(fallbackManagerId);
    for (const m of members) {
      if (m.accountId) ids.add(m.accountId);
    }
    return Array.from(ids);
  } catch {
    return fallbackManagerId ? [fallbackManagerId] : [];
  }
}

/**
 * Emits a compact realtime event over PostgreSQL LISTEN/NOTIFY.
 * Never throws so callers' primary DB writes cannot fail due to realtime transport.
 */
export async function publishChatRealtimeEvent(
  event: Omit<ChatRealtimeEvent, "ts">
): Promise<void> {
  try {
    const payload = JSON.stringify({
      ...event,
      ts: Date.now(),
    });
    if (Buffer.byteLength(payload, "utf8") > 7500) {
      return;
    }
    const db = getDb();
    await db.execute(sql`SELECT pg_notify(${YABOTA_CHAT_CHANNEL}, ${payload})`);
  } catch {
    // Non-blocking best-effort notification
  }
}
