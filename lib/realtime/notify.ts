import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { venueMembers } from "@/lib/db/schema";
import { CATALOG_CACHE_TAGS, revalidateCatalogTag } from "@/lib/cache-tags";
import { runAfterResponse } from "@/lib/server/after-task";

export const YABOTA_CHAT_CHANNEL = "yabota_chat";

export type RealtimeDomain =
  | "bookings"
  | "availability"
  | "payments"
  | "credits"
  | "venues"
  | "vendors"
  | "inquiries"
  | "notifications"
  | "saved"
  | "tickets"
  | "admin";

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

export interface DataChangedEvent {
  type: "data.changed";
  domains: RealtimeDomain[];
  venueId?: string;
  vendorId?: string;
  recipientAccountIds?: string[];
  includeAdmins?: boolean;
  includePublic?: boolean;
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

async function emitPgNotify(payloadObj: ChatRealtimeEvent | DataChangedEvent): Promise<void> {
  try {
    const payload = JSON.stringify(payloadObj);
    if (Buffer.byteLength(payload, "utf8") > 7500) {
      return;
    }
    const db = getDb();
    await db.execute(sql`SELECT pg_notify(${YABOTA_CHAT_CHANNEL}, ${payload})`);
  } catch {
    // Non-blocking best-effort notification
  }
}

/**
 * Emits a compact chat realtime event over PostgreSQL LISTEN/NOTIFY.
 */
export async function publishChatRealtimeEvent(
  event: Omit<ChatRealtimeEvent, "ts">
): Promise<void> {
  const payload = {
    ...event,
    ts: Date.now(),
  };
  await runAfterResponse(() => emitPgNotify(payload));
}

/**
 * Emits a domain invalidation event over PostgreSQL LISTEN/NOTIFY so connected
 * browser clients automatically revalidate affected mutable slices.
 */
export async function publishDataChanged(
  event: Omit<DataChangedEvent, "type" | "ts">
): Promise<void> {
  if (!event.domains || event.domains.length === 0) return;
  if (event.domains.includes("venues")) {
    revalidateCatalogTag(CATALOG_CACHE_TAGS.venues);
  }
  if (event.domains.includes("vendors")) {
    revalidateCatalogTag(CATALOG_CACHE_TAGS.vendors);
  }
  const payload: DataChangedEvent = {
    type: "data.changed",
    ...event,
    ts: Date.now(),
  };
  await runAfterResponse(() => emitPgNotify(payload));
}
