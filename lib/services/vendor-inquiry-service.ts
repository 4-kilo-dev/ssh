import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import { normalizeOwnedReceiptUrl } from "../storage/receipt-url";
import {
  accounts,
  partnerCreditWallets,
  paymentTransactions,
  vendorInquiries,
  vendorInquiryMessages,
  vendors,
  type Account,
  type VendorInquiry,
  type VendorInquiryMessage,
  type VendorInquiryStatus,
} from "../db/schema";
import {
  evaluateChatMessage,
  recordModerationFlag,
} from "./chat-moderation-service";
import {
  deductCreditForConfirmedDeal,
  dispatchCreditAlertNotifications,
  resolvePartnerMonetizationConfig,
} from "./credit-service";
import { createNotification } from "./notification-service";
import { todayInAddis } from "./venue-calendar-service";
import { publishChatRealtimeEvent } from "../realtime/notify";

function isVendorInquiryDealActive(row: Pick<VendorInquiry, "status" | "eventDate">): boolean {
  if (row.status !== "confirmed") return false;
  return !row.eventDate || row.eventDate >= todayInAddis();
}
import { getActivePartnerFaqForAutoReply, listPartnerFaqs } from "./faq-service";
import { listPartnerReceivingAccounts } from "./receiving-account-service";
import { getBaseAppUrl } from "./settlement/helpers";
import { getPlatformSettings } from "./settlement/settings";
import {
  assertPartnerSubscriptionUnlocked,
  getEffectivePartnerSubscription,
} from "./subscription-guard";
import { isPlatformOpsRole } from "./venue-staff-service";
import { notifyAccountViaTelegram } from "@/lib/telegram-bot";
import { runAfterResponse } from "@/lib/server/after-task";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface HydratedVendorInquiry {
  id: string;
  vendorId: string;
  vendorName: string;
  vendorCategory: string;
  vendorArea: string | null;
  vendorPhone: string | null;
  vendorEmail: string | null;
  vendorStartingPriceEtb: number | null;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  eventDate: string | null;
  detail: string;
  status: VendorInquiryStatus;
  response: string | null;
  quotedTotalEtb: number | null;
  quotedDepositEtb: number | null;
  agreedTotalEtb: number;
  amountPaidEtb: number;
  commissionedAmountEtb: number;
  checkoutHoldExpiresAt: string | null;
  lastMessage?: { content: string; senderId: string; createdAt: string } | null;
  unreadCount?: number;
  moderationWarning?: string | null;
  createdAt: string;
  updatedAt: string;
}

async function hydrateVendorInquiries(
  rows: VendorInquiry[],
  viewer?: Pick<Account, "id" | "role">
): Promise<HydratedVendorInquiry[]> {
  if (rows.length === 0) return [];
  const db = getDb();

  const inquiryIds = rows.map((r) => r.id);
  const vendorIds = Array.from(new Set(rows.map((r) => r.vendorId)));
  const customerIds = Array.from(new Set(rows.map((r) => r.customerId)));

  const [vendorRows, customerRows, lastMsgRows, unreadRows] = await Promise.all([
    db
      .select({
        id: vendors.id,
        ownerId: vendors.ownerId,
        name: vendors.name,
        category: vendors.category,
        area: vendors.area,
        phone: vendors.phone,
        email: vendors.email,
        startingPriceEtb: vendors.startingPriceEtb,
      })
      .from(vendors)
      .where(inArray(vendors.id, vendorIds)),
    db
      .select({
        id: accounts.id,
        name: accounts.name,
        phone: accounts.phone,
      })
      .from(accounts)
      .where(inArray(accounts.id, customerIds)),
    db
      .selectDistinctOn([vendorInquiryMessages.inquiryId], {
        inquiryId: vendorInquiryMessages.inquiryId,
        content: vendorInquiryMessages.content,
        senderId: vendorInquiryMessages.senderId,
        createdAt: vendorInquiryMessages.createdAt,
      })
      .from(vendorInquiryMessages)
      .where(inArray(vendorInquiryMessages.inquiryId, inquiryIds))
      .orderBy(vendorInquiryMessages.inquiryId, desc(vendorInquiryMessages.createdAt)),
    viewer
      ? db
          .select({
            inquiryId: vendorInquiryMessages.inquiryId,
            count: sql<number>`count(*)::int`,
          })
          .from(vendorInquiryMessages)
          .where(
            and(
              inArray(vendorInquiryMessages.inquiryId, inquiryIds),
              ne(vendorInquiryMessages.senderId, viewer.id),
              isNull(vendorInquiryMessages.readAt)
            )
          )
          .groupBy(vendorInquiryMessages.inquiryId)
      : Promise.resolve([] as Array<{ inquiryId: string; count: number }>),
  ]);

  const vMap = new Map(vendorRows.map((v) => [v.id, v]));
  const cMap = new Map(customerRows.map((c) => [c.id, c]));

  const lastMsgMap = new Map<
    string,
    { content: string; senderId: string; createdAt: Date }
  >();
  for (const m of lastMsgRows) {
    lastMsgMap.set(m.inquiryId, {
      content: m.content,
      senderId: m.senderId,
      createdAt: m.createdAt,
    });
  }

  const unreadMap = new Map<string, number>();
  for (const u of unreadRows) {
    unreadMap.set(u.inquiryId, Number(u.count));
  }

  const viewerIsAdmin = Boolean(viewer && isPlatformOpsRole(viewer.role));

  return rows.map((r) => {
    const v = vMap.get(r.vendorId);
    const c = cMap.get(r.customerId);
    const isConfirmed = r.status === "confirmed";
    const viewerIsOwner = Boolean(viewer && v && v.ownerId === viewer.id);
    const viewerIsCustomer = Boolean(viewer && r.customerId === viewer.id);

    const canSeeVendorContact = viewerIsAdmin || viewerIsOwner || isConfirmed;
    const canSeeCustomerPhone = viewerIsAdmin || viewerIsCustomer || isConfirmed;
    const last = lastMsgMap.get(r.id);

    return {
      id: r.id,
      vendorId: r.vendorId,
      vendorName: v?.name ?? "Vendor",
      vendorCategory: v?.category ?? "",
      vendorArea: v?.area ?? null,
      vendorPhone: canSeeVendorContact ? (v?.phone ?? null) : null,
      vendorEmail: canSeeVendorContact ? (v?.email ?? null) : null,
      vendorStartingPriceEtb: v?.startingPriceEtb ?? null,
      customerId: r.customerId,
      customerName: c?.name ?? "Customer",
      customerPhone: canSeeCustomerPhone ? (c?.phone ?? null) : null,
      eventDate: r.eventDate ?? null,
      detail: r.detail,
      status: r.status,
      response: r.response ?? null,
      quotedTotalEtb: r.quotedTotalEtb ?? null,
      quotedDepositEtb: r.quotedDepositEtb ?? null,
      agreedTotalEtb: r.agreedTotalEtb,
      amountPaidEtb: r.amountPaidEtb,
      commissionedAmountEtb: r.commissionedAmountEtb,
      checkoutHoldExpiresAt: r.checkoutHoldExpiresAt ? r.checkoutHoldExpiresAt.toISOString() : null,
      lastMessage: last
        ? {
            content: last.content,
            senderId: last.senderId,
            createdAt: last.createdAt.toISOString(),
          }
        : null,
      unreadCount: unreadMap.get(r.id) ?? 0,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  });
}

async function assertVendorPubliclyOpen(vendorId: string) {
  const sub = await getEffectivePartnerSubscription("vendor", vendorId);
  if (sub.isLocked) {
    throw new Error("Vendor is temporarily unavailable (subscription inactive)");
  }
  const db = getDb();
  const [wallet] = await db
    .select()
    .from(partnerCreditWallets)
    .where(
      and(
        eq(partnerCreditWallets.partnerType, "vendor"),
        eq(partnerCreditWallets.partnerId, vendorId)
      )
    )
    .limit(1);
  if (wallet && (!wallet.isCreditListed || wallet.balanceEtb <= 0)) {
    throw new Error("Vendor is temporarily unlisted due to exhausted commission credits");
  }
}

export async function createVendorInquiry(input: {
  customerId: string;
  vendorId: string;
  eventDate?: string | null;
  detail: string;
  attachmentUrl?: string | null;
  faqId?: string | null;
}): Promise<HydratedVendorInquiry> {
  const attachmentUrl = normalizeOwnedReceiptUrl(input.attachmentUrl, input.customerId, "attachmentUrl");
  if (!UUID_RE.test(input.vendorId)) {
    throw new Error("Vendor not found");
  }
  const detail = input.detail?.trim();
  if (!detail) {
    throw new Error("Inquiry details are required");
  }

  const db = getDb();
  const [vendor] = await db
    .select()
    .from(vendors)
    .where(eq(vendors.id, input.vendorId))
    .limit(1);

  if (!vendor || vendor.status !== "active" || vendor.applicationStatus !== "approved") {
    throw new Error("Vendor not found");
  }

  await assertVendorPubliclyOpen(vendor.id);

  const mod = await evaluateChatMessage({
    content: detail,
    isDealConfirmedPaid: false,
  });

  if (!mod.allowed) {
    throw new Error(`Message blocked by moderation policy: ${mod.matchedReasons.join("; ")}`);
  }

  const matchedFaq = await getActivePartnerFaqForAutoReply("vendor", vendor.id, {
    faqId: input.faqId,
    messageText: detail,
  });
  const autoReplied = Boolean(matchedFaq && vendor.ownerId !== input.customerId);
  const now = new Date();

  const { created, initialMsg } = await db.transaction(async (tx) => {
    const [inq] = await tx
      .insert(vendorInquiries)
      .values({
        vendorId: input.vendorId,
        customerId: input.customerId,
        eventDate: input.eventDate?.trim() || null,
        detail: mod.finalContent,
        status: autoReplied ? "responded" : "new",
        response: autoReplied && matchedFaq ? matchedFaq.answer : null,
        createdAt: now,
        updatedAt: autoReplied ? new Date(now.getTime() + 1) : now,
      })
      .returning();

    const [msg] = await tx
      .insert(vendorInquiryMessages)
      .values({
        inquiryId: inq.id,
        senderId: input.customerId,
        content: mod.finalContent,
        attachmentUrl,
        moderationFlagged: mod.flagged,
        moderationWarningCode: mod.warningCode,
        isAutoReply: false,
        readAt: autoReplied ? now : null,
        createdAt: now,
      })
      .returning();

    if (autoReplied && matchedFaq) {
      await tx.insert(vendorInquiryMessages).values({
        inquiryId: inq.id,
        senderId: vendor.ownerId,
        content: matchedFaq.answer,
        isAutoReply: true,
        createdAt: new Date(now.getTime() + 1),
      });
    }

    return { created: inq, initialMsg: msg };
  });

  if (mod.flagged) {
    await recordModerationFlag({
      threadType: "vendor_inquiry",
      threadId: created.id,
      messageId: initialMsg.id,
      senderId: input.customerId,
      senderRole: "customer",
      partnerType: "vendor",
      partnerId: vendor.id,
      matchedReasons: mod.matchedReasons,
      matchedRuleIds: mod.matchedRuleIds,
      messagePreview: detail,
    });
  }

  await runAfterResponse(async () => {
    const tasks: Array<Promise<unknown>> = [];
    if (!autoReplied) {
      tasks.push(
        createNotification({
          accountId: vendor.ownerId,
          kind: "inquiry",
          title: "New customer inquiry",
          body: `${mod.finalContent.slice(0, 120)}${input.eventDate ? ` (${input.eventDate})` : ""}`,
          href: `/vendor/inquiries/${created.id}`,
        }),
        notifyAccountViaTelegram(vendor.ownerId, {
          title: "New Customer Inquiry!",
          body: `${mod.finalContent.slice(0, 140)}${input.eventDate ? ` (${input.eventDate})` : ""}`,
          actionText: "Reply on Yabota",
          actionUrl: `${getBaseAppUrl()}/vendor/inquiries/${created.id}`,
        })
      );
    }
    tasks.push(
      publishChatRealtimeEvent({
        type: "message.created",
        threadKind: "vendor",
        threadId: created.id,
        messageId: initialMsg.id,
        senderId: input.customerId,
        recipientAccountIds: [vendor.ownerId],
        isAutoReply: autoReplied,
      })
    );
    await Promise.allSettled(tasks);
  });

  const [hydrated] = await hydrateVendorInquiries([created], {
    id: input.customerId,
    role: "user",
  });
  return {
    ...hydrated,
    moderationWarning: mod.flagged ? mod.customerWarning : null,
  };
}

export async function listVendorInquiries(input: {
  caller: Pick<Account, "id" | "role">;
  scope?: string | null;
  vendorId?: string | null;
}): Promise<HydratedVendorInquiry[]> {
  const db = getDb();
  const { caller, scope, vendorId } = input;

  if (vendorId && !UUID_RE.test(vendorId)) {
    return [];
  }

  const conditions = [];

  if (scope === "customer" || caller.role === "user") {
    conditions.push(eq(vendorInquiries.customerId, caller.id));
    if (vendorId) conditions.push(eq(vendorInquiries.vendorId, vendorId));
  } else if (caller.role === "vendor") {
    const owned = await db
      .select({ id: vendors.id })
      .from(vendors)
      .where(eq(vendors.ownerId, caller.id));
    const ownedIds = owned.map((v) => v.id);
    if (ownedIds.length === 0) return [];
    if (vendorId) {
      if (!ownedIds.includes(vendorId)) {
        throw new Error("Not authorized");
      }
      conditions.push(eq(vendorInquiries.vendorId, vendorId));
    } else {
      conditions.push(inArray(vendorInquiries.vendorId, ownedIds));
    }
  } else if (caller.role === "super_admin" || caller.role === "ops_admin") {
    if (vendorId) conditions.push(eq(vendorInquiries.vendorId, vendorId));
  } else {
    conditions.push(eq(vendorInquiries.customerId, caller.id));
    if (vendorId) conditions.push(eq(vendorInquiries.vendorId, vendorId));
  }

  const rows = await db
    .select()
    .from(vendorInquiries)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(vendorInquiries.updatedAt))
    .limit(200);

  return hydrateVendorInquiries(rows, caller);
}

export async function getVendorInquiry(input: {
  id: string;
  caller: Pick<Account, "id" | "role">;
}): Promise<HydratedVendorInquiry | null> {
  if (!UUID_RE.test(input.id)) return null;
  const db = getDb();
  const [row] = await db
    .select()
    .from(vendorInquiries)
    .where(eq(vendorInquiries.id, input.id))
    .limit(1);

  if (!row) return null;

  const [vendor] = await db
    .select({ ownerId: vendors.ownerId })
    .from(vendors)
    .where(eq(vendors.id, row.vendorId))
    .limit(1);

  const isCustomer = row.customerId === input.caller.id;
  const isOwner = vendor?.ownerId === input.caller.id;
  const isAdmin = isPlatformOpsRole(input.caller.role);

  if (!isCustomer && !isOwner && !isAdmin) {
    throw new Error("Not authorized");
  }

  const [hydrated] = await hydrateVendorInquiries([row], input.caller);
  return hydrated ?? null;
}

export async function getVendorInquiryDetail(input: {
  id: string;
  caller: Pick<Account, "id" | "role">;
}) {
  const inquiry = await getVendorInquiry(input);
  if (!inquiry) return null;

  const db = getDb();
  const [vendor] = await db
    .select()
    .from(vendors)
    .where(eq(vendors.id, inquiry.vendorId))
    .limit(1);

  const [messagesRaw, payments, receivingAccounts, config, faqs] = await Promise.all([
    db
      .select()
      .from(vendorInquiryMessages)
      .where(eq(vendorInquiryMessages.inquiryId, inquiry.id))
      .orderBy(asc(vendorInquiryMessages.createdAt)),
    db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.vendorInquiryId, inquiry.id))
      .orderBy(desc(paymentTransactions.createdAt)),
    listPartnerReceivingAccounts("vendor", inquiry.vendorId, false),
    resolvePartnerMonetizationConfig("vendor", inquiry.vendorId),
    listPartnerFaqs("vendor", inquiry.vendorId),
  ]);

  // Mark incoming messages read if viewer is customer or vendor owner
  const isCustomer = inquiry.customerId === input.caller.id;
  const isOwner = vendor?.ownerId === input.caller.id;
  if (isCustomer || isOwner) {
    const readUpdated = await db
      .update(vendorInquiryMessages)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(vendorInquiryMessages.inquiryId, inquiry.id),
          ne(vendorInquiryMessages.senderId, input.caller.id),
          isNull(vendorInquiryMessages.readAt)
        )
      )
      .returning({ id: vendorInquiryMessages.id });

    if (readUpdated.length > 0 && vendor) {
      publishChatRealtimeEvent({
        type: "thread.read",
        threadKind: "vendor",
        threadId: inquiry.id,
        senderId: input.caller.id,
        recipientAccountIds: [isCustomer ? vendor.ownerId : inquiry.customerId],
      }).catch(() => {});
    }
  }

  const hasStoredResponseMessage = Boolean(
    inquiry.response &&
      vendor &&
      messagesRaw.some(
        (message) =>
          message.content.trim() === inquiry.response?.trim() &&
          (message.senderId === vendor.ownerId || message.isAutoReply)
      )
  );
  const legacyResponseMessage = inquiry.response && vendor && !hasStoredResponseMessage
    ? [{
        id: `legacy-resp-${inquiry.id}`,
        inquiryId: inquiry.id,
        senderId: vendor.ownerId,
        content: inquiry.response,
        attachmentUrl: null,
        quotedTotalEtb: inquiry.quotedTotalEtb,
        quotedDepositEtb: inquiry.quotedDepositEtb,
        moderationFlagged: false,
        moderationWarningCode: null,
        isAutoReply: true,
        readAt: null,
        createdAt: new Date(inquiry.updatedAt),
      }]
    : [];

  const messages =
    messagesRaw.length > 0
      ? [...messagesRaw, ...legacyResponseMessage]
      : [
          {
            id: `legacy-init-${inquiry.id}`,
            inquiryId: inquiry.id,
            senderId: inquiry.customerId,
            content: inquiry.detail,
            attachmentUrl: null,
            quotedTotalEtb: null,
            quotedDepositEtb: null,
            moderationFlagged: false,
            moderationWarningCode: null,
            isAutoReply: false,
            readAt: null,
            createdAt: new Date(inquiry.createdAt),
          },
          ...legacyResponseMessage,
        ];

  const referencePriceEtb = Math.max(
    inquiry.quotedTotalEtb ?? 0,
    vendor?.startingPriceEtb ?? 0
  );
  const minAgreedTotalEtb =
    referencePriceEtb > 0
      ? Math.ceil((referencePriceEtb * config.minPriceFloorPct) / 100)
      : 1;

  return {
    inquiry,
    messages,
    payments,
    receivingAccounts,
    faqs,
    priceFloor: {
      referencePriceEtb,
      minPriceFloorPct: config.minPriceFloorPct,
      minAgreedTotalEtb,
      commissionType: config.commissionType,
      commissionValue: config.commissionValue,
    },
  };
}

export async function sendVendorInquiryMessage(input: {
  inquiryId: string;
  sender: Pick<Account, "id" | "role">;
  content: string;
  attachmentUrl?: string | null;
  quotedTotalEtb?: number | null;
  quotedDepositEtb?: number | null;
  faqId?: string | null;
}) {
  const attachmentUrl = normalizeOwnedReceiptUrl(input.attachmentUrl, input.sender.id, "attachmentUrl");
  if (!UUID_RE.test(input.inquiryId)) {
    throw new Error("Inquiry not found");
  }
  const trimmed = input.content?.trim();
  if (!trimmed) {
    throw new Error("Message content cannot be empty");
  }

  const db = getDb();
  const [row] = await db
    .select()
    .from(vendorInquiries)
    .where(eq(vendorInquiries.id, input.inquiryId))
    .limit(1);

  if (!row) {
    throw new Error("Inquiry not found");
  }

  const [vendor] = await db
    .select()
    .from(vendors)
    .where(eq(vendors.id, row.vendorId))
    .limit(1);
  if (!vendor) {
    throw new Error("Vendor not found");
  }

  const isCustomer = row.customerId === input.sender.id;
  const isOwner = vendor.ownerId === input.sender.id;
  const isAdmin = isPlatformOpsRole(input.sender.role);

  if (!isCustomer && !isOwner && !isAdmin) {
    throw new Error("Not authorized");
  }

  if (isOwner) {
    await assertPartnerSubscriptionUnlocked("vendor", vendor.id, input.sender.role);
  }

  const quotedTotalEtb =
    !isCustomer &&
    typeof input.quotedTotalEtb === "number" &&
    Number.isInteger(input.quotedTotalEtb) &&
    input.quotedTotalEtb > 0
      ? input.quotedTotalEtb
      : null;
  const quotedDepositEtb =
    !isCustomer &&
    typeof input.quotedDepositEtb === "number" &&
    Number.isInteger(input.quotedDepositEtb) &&
    input.quotedDepositEtb >= 0
      ? input.quotedDepositEtb
      : null;

  const isDealConfirmedPaid = isVendorInquiryDealActive(row);
  const mod = await evaluateChatMessage({
    content: trimmed,
    isDealConfirmedPaid,
  });

  if (!mod.allowed) {
    throw new Error(`Message blocked by moderation policy: ${mod.matchedReasons.join("; ")}`);
  }

  const matchedFaq = isCustomer
    ? await getActivePartnerFaqForAutoReply("vendor", vendor.id, {
        faqId: input.faqId,
        messageText: trimmed,
      })
    : null;
  const autoReplied = Boolean(
    isCustomer && matchedFaq && vendor.ownerId !== input.sender.id
  );

  const now = new Date();
  const saved = await db.transaction(async (tx) => {
    const [msg] = await tx
      .insert(vendorInquiryMessages)
      .values({
        inquiryId: row.id,
        senderId: input.sender.id,
        content: mod.finalContent,
        attachmentUrl,
        quotedTotalEtb,
        quotedDepositEtb,
        moderationFlagged: mod.flagged,
        moderationWarningCode: mod.warningCode,
        isAutoReply: false,
        readAt: autoReplied ? now : null,
        createdAt: now,
      })
      .returning();

    if (autoReplied && matchedFaq) {
      await tx.insert(vendorInquiryMessages).values({
        inquiryId: row.id,
        senderId: vendor.ownerId,
        content: matchedFaq.answer,
        isAutoReply: true,
        createdAt: new Date(now.getTime() + 1),
      });
    }

    const inquiryPatch: Partial<typeof vendorInquiries.$inferInsert> = {
      updatedAt: autoReplied ? new Date(now.getTime() + 1) : now,
    };
    if (!isCustomer) {
      inquiryPatch.response = mod.finalContent;
      if (row.status === "new") inquiryPatch.status = "responded";
      if (quotedTotalEtb !== null) inquiryPatch.quotedTotalEtb = quotedTotalEtb;
      if (quotedDepositEtb !== null) inquiryPatch.quotedDepositEtb = quotedDepositEtb;
    } else if (autoReplied && matchedFaq) {
      inquiryPatch.response = matchedFaq.answer;
      if (row.status === "new") inquiryPatch.status = "responded";
    }

    await tx
      .update(vendorInquiries)
      .set(inquiryPatch)
      .where(eq(vendorInquiries.id, row.id));

    return msg;
  });

  if (mod.flagged) {
    await recordModerationFlag({
      threadType: "vendor_inquiry",
      threadId: row.id,
      messageId: saved.id,
      senderId: input.sender.id,
      senderRole: isCustomer ? "customer" : "provider",
      partnerType: "vendor",
      partnerId: vendor.id,
      matchedReasons: mod.matchedReasons,
      matchedRuleIds: mod.matchedRuleIds,
      messagePreview: trimmed,
    });
  }

  await runAfterResponse(async () => {
    const tasks: Array<Promise<unknown>> = [];
    if (isCustomer) {
      if (!autoReplied) {
        tasks.push(
          createNotification({
            accountId: vendor.ownerId,
            kind: "inquiry",
            title: `New message on ${vendor.name} inquiry`,
            body: mod.finalContent.slice(0, 120),
            href: `/vendor/inquiries/${row.id}`,
          })
        );
      }
    } else {
      tasks.push(
        createNotification({
          accountId: row.customerId,
          kind: "inquiry",
          title: `${vendor.name} sent you a message`,
          body: mod.finalContent.slice(0, 120),
          href: `/my-inquiries/${row.id}`,
        }),
        notifyAccountViaTelegram(row.customerId, {
          title: `${vendor.name} Replied`,
          body: mod.finalContent.slice(0, 140),
          actionText: "Open Chat",
          actionUrl: `${getBaseAppUrl()}/my-inquiries/${row.id}`,
        })
      );
    }
    tasks.push(
      publishChatRealtimeEvent({
        type: "message.created",
        threadKind: "vendor",
        threadId: row.id,
        messageId: saved.id,
        senderId: input.sender.id,
        recipientAccountIds: isCustomer ? [vendor.ownerId] : [row.customerId],
        isAutoReply: autoReplied,
      })
    );
    await Promise.allSettled(tasks);
  });

  return {
    message: saved,
    moderationWarning: mod.flagged
      ? isCustomer
        ? mod.customerWarning
        : mod.providerWarning
      : null,
  };
}

export async function updateVendorInquiry(input: {
  id: string;
  caller: Pick<Account, "id" | "role">;
  status: VendorInquiryStatus;
  response?: string | null;
  agreedTotalEtb?: number | null;
}): Promise<HydratedVendorInquiry> {
  if (!UUID_RE.test(input.id)) {
    throw new Error("Inquiry not found");
  }
  const db = getDb();
  const [row] = await db
    .select()
    .from(vendorInquiries)
    .where(eq(vendorInquiries.id, input.id))
    .limit(1);

  if (!row) {
    throw new Error("Inquiry not found");
  }

  const [vendor] = await db
    .select()
    .from(vendors)
    .where(eq(vendors.id, row.vendorId))
    .limit(1);

  if (!vendor) {
    throw new Error("Vendor not found");
  }

  const isOwner = vendor.ownerId === input.caller.id;
  const isAdmin = isPlatformOpsRole(input.caller.role);
  if (!isOwner && !isAdmin) {
    throw new Error("Not authorized");
  }

  await assertPartnerSubscriptionUnlocked("vendor", vendor.id, input.caller.role);

  const allowed: VendorInquiryStatus[] = ["responded", "confirmed", "declined"];
  if (!allowed.includes(input.status)) {
    throw new Error("Invalid status");
  }

  const trimmedResponse = input.response?.trim() ?? null;
  if (input.status !== "declined" && !trimmedResponse) {
    throw new Error("Response is required");
  }

  let modWarning: string | null = null;
  let finalResponse = trimmedResponse;
  let modFlagged = false;
  let modReasons: string[] = [];
  let modRuleIds: string[] = [];
  let modWarningCode: string | null = null;

  if (trimmedResponse) {
    const mod = await evaluateChatMessage({
      content: trimmedResponse,
      isDealConfirmedPaid: isVendorInquiryDealActive(row),
    });
    if (!mod.allowed) {
      throw new Error(`Message blocked by moderation policy: ${mod.matchedReasons.join("; ")}`);
    }
    finalResponse = mod.finalContent;
    modFlagged = mod.flagged;
    modReasons = mod.matchedReasons;
    modRuleIds = mod.matchedRuleIds;
    modWarningCode = mod.warningCode;
    modWarning = mod.flagged ? mod.providerWarning : null;
  }

  const now = new Date();
  const { updated, createdMsgId, creditAlert } = await db.transaction(async (tx) => {
    let nextAgreedTotal = row.agreedTotalEtb;
    let nextCommissioned = row.commissionedAmountEtb;
    let alertInfo: {
      alertEvent: "delisted" | "low_credit" | null;
      balanceEtb: number;
      relistingFloorEtb: number;
    } | null = null;

    if (input.status === "confirmed") {
      const targetTotal = Math.max(
        input.agreedTotalEtb ?? 0,
        row.agreedTotalEtb,
        row.quotedTotalEtb ?? 0,
        vendor.startingPriceEtb ?? 0
      );
      if (targetTotal > row.commissionedAmountEtb) {
        const ded = await deductCreditForConfirmedDeal(tx, {
          partnerType: "vendor",
          partnerId: vendor.id,
          dealType: "vendor_inquiry",
          dealId: row.id,
          targetTotalEtb: targetTotal,
          previousCommissionedEtb: row.commissionedAmountEtb,
          actorId: input.caller.id,
        });
        nextAgreedTotal = Math.max(nextAgreedTotal, targetTotal);
        nextCommissioned = ded.newCommissionedEtb;
        if (ded.alertEvent) {
          alertInfo = {
            alertEvent: ded.alertEvent,
            balanceEtb: ded.wallet.balanceEtb,
            relistingFloorEtb: ded.relistingFloorEtb,
          };
        }
      }
    }

    const [updatedRow] = await tx
      .update(vendorInquiries)
      .set({
        status: input.status,
        ...(finalResponse !== null ? { response: finalResponse } : {}),
        agreedTotalEtb: nextAgreedTotal,
        commissionedAmountEtb: nextCommissioned,
        updatedAt: now,
      })
      .where(eq(vendorInquiries.id, input.id))
      .returning();

    let msgId: string | null = null;
    if (finalResponse) {
      const [m] = await tx
        .insert(vendorInquiryMessages)
        .values({
          inquiryId: row.id,
          senderId: input.caller.id,
          content: finalResponse,
          moderationFlagged: modFlagged,
          moderationWarningCode: modWarningCode,
        })
        .returning();
      msgId = m.id;
    }

    return { updated: updatedRow, createdMsgId: msgId, creditAlert: alertInfo };
  });

  if (modFlagged && createdMsgId && trimmedResponse) {
    await recordModerationFlag({
      threadType: "vendor_inquiry",
      threadId: row.id,
      messageId: createdMsgId,
      senderId: input.caller.id,
      senderRole: "provider",
      partnerType: "vendor",
      partnerId: vendor.id,
      matchedReasons: modReasons,
      matchedRuleIds: modRuleIds,
      messagePreview: trimmedResponse,
    });
  }

  if (creditAlert?.alertEvent) {
    await dispatchCreditAlertNotifications({
      partnerType: "vendor",
      partnerId: vendor.id,
      newBalanceEtb: creditAlert.balanceEtb,
      relistingFloorEtb: creditAlert.relistingFloorEtb,
      alertEvent: creditAlert.alertEvent,
    });
  }

  await createNotification({
    accountId: row.customerId,
    kind: "inquiry",
    title: `${vendor.name} updated your inquiry (${input.status})`,
    body: finalResponse ?? `Your inquiry status is now ${input.status}.`,
    href: `/my-inquiries/${row.id}`,
  });

  const [hydrated] = await hydrateVendorInquiries([updated], input.caller);
  return {
    ...hydrated,
    moderationWarning: modWarning,
  };
}

export async function initiateVendorCheckoutHold(input: {
  callerId: string;
  vendorInquiryId?: string | null;
  vendorId?: string | null;
  eventDate?: string | null;
  detail?: string | null;
}) {
  const db = getDb();
  const settings = await getPlatformSettings();
  const holdMinutes = settings.checkoutHoldMinutes ?? 30;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + holdMinutes * 60_000);

  let inquiryRow: VendorInquiry | null = null;
  if (input.vendorInquiryId) {
    const [found] = await db
      .select()
      .from(vendorInquiries)
      .where(eq(vendorInquiries.id, input.vendorInquiryId))
      .limit(1);
    if (!found) throw new Error("Vendor inquiry not found");
    if (found.customerId !== input.callerId) {
      const [v] = await db
        .select({ ownerId: vendors.ownerId })
        .from(vendors)
        .where(eq(vendors.id, found.vendorId))
        .limit(1);
      if (v?.ownerId !== input.callerId) {
        throw new Error("Forbidden: not authorized for this vendor inquiry");
      }
    }
    inquiryRow = found;
  }

  const targetVendorId = inquiryRow?.vendorId ?? input.vendorId;
  if (!targetVendorId) {
    throw new Error("vendorInquiryId or vendorId is required");
  }

  const [vendor] = await db
    .select()
    .from(vendors)
    .where(eq(vendors.id, targetVendorId))
    .limit(1);
  if (!vendor || vendor.status !== "active" || vendor.applicationStatus !== "approved") {
    throw new Error("Vendor is not currently active for payments");
  }

  await assertVendorPubliclyOpen(vendor.id);

  const receivingAccounts = await listPartnerReceivingAccounts("vendor", vendor.id, false);
  if (receivingAccounts.length === 0) {
    throw new Error(
      "This vendor has not configured a receiving bank or Telebirr account yet"
    );
  }

  if (!inquiryRow) {
    const created = await createVendorInquiry({
      customerId: input.callerId,
      vendorId: vendor.id,
      eventDate: input.eventDate,
      detail: input.detail?.trim() || "Direct payment checkout started",
    });
    const [fresh] = await db
      .select()
      .from(vendorInquiries)
      .where(eq(vendorInquiries.id, created.id))
      .limit(1);
    inquiryRow = fresh;
  }

  const [updated] = await db
    .update(vendorInquiries)
    .set({
      checkoutHoldExpiresAt: expiresAt,
      updatedAt: now,
    })
    .where(eq(vendorInquiries.id, inquiryRow.id))
    .returning();

  const config = await resolvePartnerMonetizationConfig("vendor", vendor.id);
  const referencePriceEtb = Math.max(
    updated.quotedTotalEtb ?? 0,
    vendor.startingPriceEtb ?? 0
  );
  const minAgreedTotalEtb =
    referencePriceEtb > 0
      ? Math.ceil((referencePriceEtb * config.minPriceFloorPct) / 100)
      : 1;

  const [hydrated] = await hydrateVendorInquiries([updated], {
    id: input.callerId,
    role: "user",
  });

  return {
    partnerType: "vendor" as const,
    holdMinutes,
    holdExpiresAt: updated.checkoutHoldExpiresAt,
    inquiry: hydrated,
    receivingAccounts,
    priceFloor: {
      referencePriceEtb,
      minPriceFloorPct: config.minPriceFloorPct,
      minAgreedTotalEtb,
      commissionType: config.commissionType,
      commissionValue: config.commissionValue,
    },
  };
}
