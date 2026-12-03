/**
 * Inquiry Conversation Service — Phase 6 + Anti-Leakage Moderation & Admin Visibility
 */

import { eq, asc, desc, and, ne, isNull, inArray } from "drizzle-orm";
import { getDb } from "../db/client";
import {
  accounts,
  bookings,
  inquiryConversations,
  inquiryMessages,
  venues,
  type InquiryConversation,
  type InquiryMessage,
} from "../db/schema";
import { getAccountById } from "./account-service";
import { logConciergeActionIfPlatformStaff } from "./audit-service";
import { assertPartnerPubliclyBookable } from "./booking-service";
import {
  evaluateChatMessage,
  recordModerationFlag,
} from "./chat-moderation-service";
import { createNotification } from "./notification-service";
import { assertPartnerSubscriptionUnlocked } from "./subscription-guard";
import { getVenueById } from "./venue-service";
import { checkVenueAccess, isPlatformOpsRole, listVenuesForAccount } from "./venue-staff-service";
import { notifyAccountViaTelegram, notifyVenueStaff } from "@/lib/telegram-bot";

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

async function hasConfirmedVenueDeal(customerId: string, venueId: string): Promise<boolean> {
  const db = getDb();
  const [confirmed] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        eq(bookings.customerId, customerId),
        eq(bookings.venueId, venueId),
        eq(bookings.status, "confirmed")
      )
    )
    .limit(1);
  return Boolean(confirmed);
}

export interface CreateConversationInput {
  venueId: string;
  customerId: string;
  subject?: string;
  initialMessage: string;
  attachmentUrl?: string | null;
}

export interface SendMessageInput {
  conversationId: string;
  senderId: string;
  content: string;
  attachmentUrl?: string | null;
  quotedTotalEtb?: number | null;
  quotedDepositEtb?: number | null;
}

export interface GetConversationInput {
  conversationId: string;
  callerId: string;
}

export interface GetConversationMessagesInput {
  conversationId: string;
  callerId: string;
}

export async function createConversation(
  input: CreateConversationInput
): Promise<InquiryConversation & { moderationWarning?: string | null }> {
  const trimmedMessage = input.initialMessage?.trim();
  if (!trimmedMessage) {
    throw new Error("Message content cannot be empty or blank");
  }

  const db = getDb();

  const [customer] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, input.customerId))
    .limit(1);

  if (!customer) {
    throw new Error("Customer account not found");
  }

  const venue = await getVenueById(input.venueId);
  if (!venue) {
    throw new Error("Venue not found");
  }

  await assertPartnerPubliclyBookable("venue", venue.id);

  const isDealConfirmedPaid = await hasConfirmedVenueDeal(input.customerId, input.venueId);
  const mod = await evaluateChatMessage({
    content: trimmedMessage,
    isDealConfirmedPaid,
  });

  if (!mod.allowed) {
    throw new Error(`Message blocked by moderation policy: ${mod.matchedReasons.join("; ")}`);
  }

  const { conv, initialMsg } = await db.transaction(async (tx) => {
    const [createdConv] = await tx
      .insert(inquiryConversations)
      .values({
        venueId: input.venueId,
        customerId: input.customerId,
        managerId: venue.managerId ?? null,
        subject: input.subject?.trim() ?? null,
      })
      .returning();

    const [createdMsg] = await tx
      .insert(inquiryMessages)
      .values({
        conversationId: createdConv.id,
        senderId: input.customerId,
        content: mod.finalContent,
        attachmentUrl: input.attachmentUrl?.trim() || null,
        moderationFlagged: mod.flagged,
        moderationWarningCode: mod.warningCode,
      })
      .returning();

    return { conv: createdConv, initialMsg: createdMsg };
  });

  if (mod.flagged) {
    await recordModerationFlag({
      threadType: "venue_inquiry",
      threadId: conv.id,
      messageId: initialMsg.id,
      senderId: input.customerId,
      senderRole: "customer",
      partnerType: "venue",
      partnerId: venue.id,
      matchedReasons: mod.matchedReasons,
      matchedRuleIds: mod.matchedRuleIds,
      messagePreview: trimmedMessage,
    });
  }

  notifyVenueStaff(input.venueId, {
    title: "New Customer Inquiry!",
    body: `Subject: ${input.subject || "General inquiry"}\nMessage: "${mod.finalContent.slice(0, 140)}"`,
    actionText: "Reply to Customer",
    actionUrl: `${getBaseAppUrl()}/manager/venue?venueId=${input.venueId}`,
  }).catch(() => {});

  if (venue.managerId) {
    createNotification({
      accountId: venue.managerId,
      kind: "inquiry",
      title: `New inquiry — ${venue.name}`,
      body: `${input.subject || "General inquiry"}: ${mod.finalContent.slice(0, 120)}`,
      href: `/manager/venue?venueId=${input.venueId}`,
    }).catch(() => {});
  }

  return {
    ...conv,
    ...(mod.flagged ? { moderationWarning: mod.customerWarning } : {}),
  };
}

export async function sendMessage(
  input: SendMessageInput
): Promise<InquiryMessage & { moderationWarning?: string | null }> {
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
  const senderAccount = !isCustomer ? await getAccountById(input.senderId) : null;
  const isConciergeParticipant = await canConciergeActOnVenueInquiries(
    conv.venueId,
    senderAccount?.role
  );

  if (!isCustomer && !isManager && !isConciergeParticipant) {
    throw new Error("Not authorized: Only conversation participants can send messages");
  }

  if (!isCustomer) {
    await assertPartnerSubscriptionUnlocked("venue", conv.venueId, senderAccount?.role);
  }

  const quotedTotalEtb =
    !isCustomer && typeof input.quotedTotalEtb === "number" && Number.isInteger(input.quotedTotalEtb) && input.quotedTotalEtb > 0
      ? input.quotedTotalEtb
      : null;
  const quotedDepositEtb =
    !isCustomer && typeof input.quotedDepositEtb === "number" && Number.isInteger(input.quotedDepositEtb) && input.quotedDepositEtb >= 0
      ? input.quotedDepositEtb
      : null;

  const isDealConfirmedPaid = await hasConfirmedVenueDeal(conv.customerId, conv.venueId);
  const mod = await evaluateChatMessage({
    content: trimmed,
    isDealConfirmedPaid,
  });

  if (!mod.allowed) {
    throw new Error(`Message blocked by moderation policy: ${mod.matchedReasons.join("; ")}`);
  }

  const saved = await db.transaction(async (tx) => {
    const [msg] = await tx
      .insert(inquiryMessages)
      .values({
        conversationId: input.conversationId,
        senderId: input.senderId,
        content: mod.finalContent,
        attachmentUrl: input.attachmentUrl?.trim() || null,
        quotedTotalEtb,
        quotedDepositEtb,
        moderationFlagged: mod.flagged,
        moderationWarningCode: mod.warningCode,
      })
      .returning();

    await tx
      .update(inquiryConversations)
      .set({ updatedAt: new Date() })
      .where(eq(inquiryConversations.id, input.conversationId));

    return msg;
  });

  if (mod.flagged) {
    await recordModerationFlag({
      threadType: "venue_inquiry",
      threadId: conv.id,
      messageId: saved.id,
      senderId: input.senderId,
      senderRole: isCustomer ? "customer" : "provider",
      partnerType: "venue",
      partnerId: conv.venueId,
      matchedReasons: mod.matchedReasons,
      matchedRuleIds: mod.matchedRuleIds,
      messagePreview: trimmed,
    });
  }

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
      body: mod.finalContent.slice(0, 140),
      actionText: "Reply to Customer",
      actionUrl: `${getBaseAppUrl()}/manager/venue?venueId=${conv.venueId}`,
    }).catch(() => {});
    if (conv.managerId) {
      createNotification({
        accountId: conv.managerId,
        kind: "inquiry",
        title: "New inquiry reply",
        body: mod.finalContent.slice(0, 140),
        href: `/manager/venue?venueId=${conv.venueId}`,
      }).catch(() => {});
    }
  } else {
    notifyAccountViaTelegram(conv.customerId, {
      title: "Venue Replied to Your Inquiry",
      body: mod.finalContent.slice(0, 140),
      actionText: "View Reply",
      actionUrl: `${getBaseAppUrl()}/my-inquiries/venue-${conv.id}`,
    }).catch(() => {});
    createNotification({
      accountId: conv.customerId,
      kind: "inquiry",
      title: "Venue replied to your inquiry",
      body: mod.finalContent.slice(0, 140),
      href: `/my-inquiries/venue-${conv.id}`,
    }).catch(() => {});
  }

  return {
    ...saved,
    ...(mod.flagged
      ? { moderationWarning: isCustomer ? mod.customerWarning : mod.providerWarning }
      : {}),
  };
}

export async function getConversationById(
  input: GetConversationInput
): Promise<InquiryConversation | null> {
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
  const isPlatformAdmin = isPlatformOpsRole(caller?.role);

  if (!isCustomer && !isManager && !isPlatformAdmin) {
    throw new Error("Not authorized: You do not have permission to view this conversation");
  }

  return conv;
}

/**
 * Retrieves message transcript in chronological order.
 * ops_admin and super_admin can inspect all threads (Rule #3: anti-leakage auditing & false-positive tuning).
 */
export async function getConversationMessages(
  input: GetConversationMessagesInput
): Promise<InquiryMessage[]> {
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

  const isCustomer = conv.customerId === input.callerId;
  const access = await checkVenueAccess(conv.venueId, input.callerId, "receptionist", false);
  const isManager = access.authorized;
  const isPlatformAdmin = isPlatformOpsRole(caller?.role);

  if (!isCustomer && !isManager && !isPlatformAdmin) {
    throw new Error(
      "Not authorized: Private message contents are restricted to conversation participants"
    );
  }

  return await db
    .select()
    .from(inquiryMessages)
    .where(eq(inquiryMessages.conversationId, input.conversationId))
    .orderBy(asc(inquiryMessages.createdAt));
}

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

  if (isPlatformOpsRole(account.role)) {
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
