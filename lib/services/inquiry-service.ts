/**
 * Inquiry Conversation Service — Phase 6
 *
 * Implements the pre-booking messaging channel between customers and venue managers:
 * 1. Scope & Attribution:
 *    - Each conversation is tied to a customer, a venue, and the owning venue manager.
 *    - Every message is explicitly attributed to its sender (customer or manager).
 *    - Messages are returned in strict ascending chronological order.
 * 2. Privacy & Read/Write Invariants:
 *    - Only conversation participants (customer and owning venue manager) can send messages.
 *    - Only participants can read private message content.
 *    - Super admin can inspect conversation metadata (threads, participants, audit),
 *      but private message contents are strictly excluded/restricted.
 *    - Foreign accounts are rejected with 403 / unauthorized error.
 */

import { eq, asc, desc, and, ne, isNull, inArray } from "drizzle-orm";
import { getDb } from "../db/client";
import {
  inquiryConversations,
  inquiryMessages,
  accounts,
  venues,
  type InquiryConversation,
  type InquiryMessage,
} from "../db/schema";
import { getVenueById } from "./venue-service";
import { getAccountById } from "./account-service";
import { checkVenueAccess, listVenuesForAccount } from "./venue-staff-service";
import { logConciergeActionIfPlatformStaff } from "./audit-service";
import { createNotification } from "./notification-service";
import { notifyVenueStaff, notifyAccountViaTelegram } from "@/lib/telegram-bot";

function getBaseAppUrl(): string {
  return (process.env.TELEGRAM_WEBAPP_URL || "https://yabota.et").replace(/\/+$/, "");
}

async function canConciergeActOnVenueInquiries(
  venueId: string,
  accountRole?: string | null
): Promise<boolean> {
  if (accountRole !== "ops_admin" && accountRole !== "super_admin") {
    return false;
  }
  const venue = await getVenueById(venueId);
  return venue?.managementMode === "concierge_managed";
}

export interface CreateConversationInput {
  venueId: string;
  customerId: string;
  subject?: string;
  initialMessage: string;
}

export interface SendMessageInput {
  conversationId: string;
  senderId: string;
  content: string;
}

export interface GetConversationInput {
  conversationId: string;
  callerId: string;
}

export interface GetConversationMessagesInput {
  conversationId: string;
  callerId: string;
}

/**
 * Initiates an inquiry conversation with an initial message.
 */
export async function createConversation(input: CreateConversationInput): Promise<InquiryConversation> {
  const trimmedMessage = input.initialMessage?.trim();
  if (!trimmedMessage) {
    throw new Error("Message content cannot be empty or blank");
  }

  const db = getDb();

  // Validate customer existence
  const [customer] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, input.customerId))
    .limit(1);

  if (!customer) {
    throw new Error("Customer account not found");
  }

  // Validate venue existence and get manager
  const venue = await getVenueById(input.venueId);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const result = await db.transaction(async (tx) => {
    // 1. Create conversation record
    const [conv] = await tx
      .insert(inquiryConversations)
      .values({
        venueId: input.venueId,
        customerId: input.customerId,
        managerId: venue.managerId ?? null,
        subject: input.subject?.trim() ?? null,
      })
      .returning();

    // 2. Insert initial message
    await tx
      .insert(inquiryMessages)
      .values({
        conversationId: conv.id,
        senderId: input.customerId,
        content: trimmedMessage,
      });

    return conv;
  });

  // Instant notification to venue staff (and concierge ops if concierge_managed) via Telegram
  notifyVenueStaff(input.venueId, {
    title: "New Customer Inquiry!",
    body: `Subject: ${input.subject || "General inquiry"}\nMessage: "${trimmedMessage.slice(0, 140)}"`,
    actionText: "Reply to Customer",
    actionUrl: `${getBaseAppUrl()}/manager/venue?venueId=${input.venueId}`,
  }).catch(() => {});

  if (venue.managerId) {
    createNotification({
      accountId: venue.managerId,
      kind: "inquiry",
      title: `New inquiry — ${venue.name}`,
      body: `${input.subject || "General inquiry"}: ${trimmedMessage.slice(0, 120)}`,
      href: `/manager/venue?venueId=${input.venueId}`,
    }).catch(() => {});
  }

  return result;
}

/**
 * Sends a reply message within an existing conversation.
 * Strictly limited to conversation participants (customer, venue staff, or concierge ops on concierge_managed venues).
 */
export async function sendMessage(input: SendMessageInput): Promise<InquiryMessage> {
  const trimmed = input.content?.trim();
  if (!trimmed) {
    throw new Error("Message content cannot be empty or blank");
  }

  const db = getDb();

  const [conv] = await db
    .select()
    .from(inquiryConversations)
    .where(eq(inquiryConversations.id, input.conversationId))
    .limit(1);

  if (!conv) {
    throw new Error("Conversation not found");
  }

  const isCustomer = conv.customerId === input.senderId;
  const access = await checkVenueAccess(conv.venueId, input.senderId, "receptionist", false);
  const isManager = access.authorized;
  const senderAccount = !isCustomer && !isManager ? await getAccountById(input.senderId) : null;
  const isConciergeParticipant = await canConciergeActOnVenueInquiries(
    conv.venueId,
    senderAccount?.role
  );

  if (!isCustomer && !isManager && !isConciergeParticipant) {
    throw new Error("Not authorized: Only conversation participants can send messages");
  }

  const saved = await db.transaction(async (tx) => {
    const [msg] = await tx
      .insert(inquiryMessages)
      .values({
        conversationId: input.conversationId,
        senderId: input.senderId,
        content: trimmed,
      })
      .returning();

    // Update conversation updatedAt timestamp
    await tx
      .update(inquiryConversations)
      .set({ updatedAt: new Date() })
      .where(eq(inquiryConversations.id, input.conversationId));

    return msg;
  });

  if (isConciergeParticipant) {
    await logConciergeActionIfPlatformStaff({
      actorId: input.senderId,
      venueId: conv.venueId,
      action: "inquiry.concierge_replied",
      targetType: "inquiry_conversation",
      targetId: conv.id,
    });
  }

  if (isCustomer) {
    notifyVenueStaff(conv.venueId, {
      title: "New Inquiry Reply",
      body: trimmed.slice(0, 140),
      actionText: "Reply to Customer",
      actionUrl: `${getBaseAppUrl()}/manager/venue?venueId=${conv.venueId}`,
    }).catch(() => {});
    if (conv.managerId) {
      createNotification({
        accountId: conv.managerId,
        kind: "inquiry",
        title: "New inquiry reply",
        body: trimmed.slice(0, 140),
        href: `/manager/venue?venueId=${conv.venueId}`,
      }).catch(() => {});
    }
  } else {
    notifyAccountViaTelegram(conv.customerId, {
      title: "Venue Replied to Your Inquiry",
      body: trimmed.slice(0, 140),
      actionText: "View Reply",
      actionUrl: `${getBaseAppUrl()}/my-inquiries/${conv.id}`,
    }).catch(() => {});
    createNotification({
      accountId: conv.customerId,
      kind: "inquiry",
      title: "Venue replied to your inquiry",
      body: trimmed.slice(0, 140),
      href: `/my-inquiries/venue-${conv.id}`,
    }).catch(() => {});
  }

  return saved;
}

/**
 * Retrieves conversation metadata.
 * Allowed for: participating customer, participating venue staff, concierge ops on concierge_managed venues, or super_admin.
 */
export async function getConversationById(input: GetConversationInput): Promise<InquiryConversation | null> {
  const db = getDb();

  const [conv] = await db
    .select()
    .from(inquiryConversations)
    .where(eq(inquiryConversations.id, input.conversationId))
    .limit(1);

  if (!conv) {
    return null;
  }

  const [caller] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, input.callerId))
    .limit(1);

  const isCustomer = conv.customerId === input.callerId;
  const access = await checkVenueAccess(conv.venueId, input.callerId, "receptionist", false);
  const isManager = access.authorized;
  const isAdmin = caller?.role === "super_admin";
  const isConciergeParticipant = await canConciergeActOnVenueInquiries(conv.venueId, caller?.role);

  if (!isCustomer && !isManager && !isAdmin && !isConciergeParticipant) {
    throw new Error("Not authorized: You do not have permission to view this conversation");
  }

  return conv;
}

/**
 * Retrieves message transcript for a conversation in chronological order.
 * PRIVACY INVARIANT: Private message content is restricted strictly to the participating customer, venue staff,
 * or concierge platform staff acting on a 'concierge_managed' venue.
 */
export async function getConversationMessages(input: GetConversationMessagesInput): Promise<InquiryMessage[]> {
  const db = getDb();

  const [conv] = await db
    .select()
    .from(inquiryConversations)
    .where(eq(inquiryConversations.id, input.conversationId))
    .limit(1);

  if (!conv) {
    throw new Error("Conversation not found");
  }

  const [caller] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, input.callerId))
    .limit(1);

  const isConciergeParticipant = await canConciergeActOnVenueInquiries(conv.venueId, caller?.role);

  // PRIVACY INVARIANT: Super admin cannot inspect private conversation messages unless venue is concierge_managed
  if (
    caller?.role === "super_admin" &&
    !isConciergeParticipant &&
    conv.customerId !== input.callerId &&
    conv.managerId !== input.callerId
  ) {
    throw new Error("Forbidden: Private message contents are excluded from super admin inspection");
  }

  const isCustomer = conv.customerId === input.callerId;
  const access = await checkVenueAccess(conv.venueId, input.callerId, "receptionist", false);
  const isManager = access.authorized;

  if (!isCustomer && !isManager && !isConciergeParticipant) {
    throw new Error("Not authorized: Private message contents are restricted to conversation participants");
  }

  return await db
    .select()
    .from(inquiryMessages)
    .where(eq(inquiryMessages.conversationId, input.conversationId))
    .orderBy(asc(inquiryMessages.createdAt));
}

/**
 * Lists conversations scoped to the authenticated account.
 * - Customer: returns conversations they initiated.
 * - Venue Manager: returns conversations for venues they manage.
 * - Ops Admin: returns conversations for concierge_managed venues.
 * - Super Admin: returns all conversations (metadata level unless concierge_managed).
 */
export async function listConversationsForAccount(
  accountId: string,
  venueIdFilter?: string
): Promise<InquiryConversation[]> {
  const db = getDb();

  const [account] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, accountId))
    .limit(1);

  if (!account) {
    throw new Error("Account not found");
  }

  if (account.role === "venue_manager") {
    const managedVenues = await listVenuesForAccount(accountId);
    const scopedIds = venueIdFilter
      ? managedVenues.filter((v) => v.id === venueIdFilter).map((v) => v.id)
      : managedVenues.map((v) => v.id);
    if (scopedIds.length === 0) {
      return [];
    }
    return await db
      .select()
      .from(inquiryConversations)
      .where(inArray(inquiryConversations.venueId, scopedIds))
      .orderBy(desc(inquiryConversations.updatedAt));
  }

  if (account.role === "ops_admin") {
    const conciergeVenues = await db
      .select({ id: venues.id })
      .from(venues)
      .where(eq(venues.managementMode, "concierge_managed"));
    const scopedIds = venueIdFilter
      ? conciergeVenues.filter((v) => v.id === venueIdFilter).map((v) => v.id)
      : conciergeVenues.map((v) => v.id);
    if (scopedIds.length === 0) {
      return [];
    }
    return await db
      .select()
      .from(inquiryConversations)
      .where(inArray(inquiryConversations.venueId, scopedIds))
      .orderBy(desc(inquiryConversations.updatedAt));
  }

  if (account.role === "super_admin") {
    if (venueIdFilter) {
      return await db
        .select()
        .from(inquiryConversations)
        .where(eq(inquiryConversations.venueId, venueIdFilter))
        .orderBy(desc(inquiryConversations.updatedAt));
    }
    return await db
      .select()
      .from(inquiryConversations)
      .orderBy(desc(inquiryConversations.updatedAt));
  }

  // Default: customer
  const customerConditions = [eq(inquiryConversations.customerId, accountId)];
  if (venueIdFilter) {
    customerConditions.push(eq(inquiryConversations.venueId, venueIdFilter));
  }
  return await db
    .select()
    .from(inquiryConversations)
    .where(and(...customerConditions))
    .orderBy(desc(inquiryConversations.updatedAt));
}

/**
 * Marks every message the other participant sent in this conversation as read
 * by `readerId`. Called when a participant opens the conversation, so unread
 * counts in conversation lists go back to zero. Non-participants are ignored.
 * Returns the number of messages marked as read.
 */
export async function markConversationRead(input: {
  conversationId: string;
  readerId: string;
}): Promise<number> {
  const db = getDb();

  const [conv] = await db
    .select()
    .from(inquiryConversations)
    .where(eq(inquiryConversations.id, input.conversationId))
    .limit(1);

  if (!conv) {
    return 0;
  }

  const isCustomer = conv.customerId === input.readerId;
  const access = isCustomer
    ? { authorized: false }
    : await checkVenueAccess(conv.venueId, input.readerId, "receptionist", false);
  const readerAccount = !isCustomer && !access.authorized ? await getAccountById(input.readerId) : null;
  const isConciergeParticipant = !isCustomer
    ? await canConciergeActOnVenueInquiries(conv.venueId, readerAccount?.role)
    : false;

  if (!isCustomer && !access.authorized && !isConciergeParticipant) {
    return 0;
  }

  const senderCondition = isCustomer
    ? ne(inquiryMessages.senderId, conv.customerId)
    : eq(inquiryMessages.senderId, conv.customerId);

  const updated = await db
    .update(inquiryMessages)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(inquiryMessages.conversationId, input.conversationId),
        senderCondition,
        isNull(inquiryMessages.readAt)
      )
    )
    .returning({ id: inquiryMessages.id });

  return updated.length;
}
