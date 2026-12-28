import { eq } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  vendorInquiries,
  vendorInquiryMessages,
  vendors,
  type Account,
  type VendorInquiryStatus,
} from "../../db/schema";
import { publishChatRealtimeEvent } from "../../realtime/notify";
import { normalizeOwnedReceiptUrl } from "../../storage/receipt-url";
import { runAfterResponse } from "@/lib/server/after-task";
import { notifyAccountViaTelegram } from "@/lib/telegram-bot";
import { evaluateChatMessage, recordModerationFlag } from "../chat-moderation-service";
import {
  creditBackCommissionForRenegotiation,
  deductCreditForConfirmedDeal,
  dispatchCreditAlertNotifications,
  resolvePartnerMonetizationConfig,
} from "../credit-service";
import { getActivePartnerFaqForAutoReply } from "../faq-service";
import { createNotification } from "../notification-service";
import { getBaseAppUrl } from "../settlement/helpers";
import { assertPartnerSubscriptionUnlocked } from "../subscription-guard";
import { isPlatformOpsRole } from "../venue-staff-service";
import {
  assertVendorPubliclyOpen,
  hydrateVendorInquiries,
  isVendorInquiryDealActive,
  UUID_RE,
  type HydratedVendorInquiry,
} from "./hydration";

export async function createVendorInquiry(input: {
  customerId: string;
  vendorId: string;
  eventDate?: string | null;
  detail: string;
  attachmentUrl?: string | null;
  faqId?: string | null;
}): Promise<HydratedVendorInquiry> {
  const attachmentUrl = normalizeOwnedReceiptUrl(
    input.attachmentUrl,
    input.customerId,
    "attachmentUrl"
  );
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

export async function sendVendorInquiryMessage(input: {
  inquiryId: string;
  sender: Pick<Account, "id" | "role">;
  content: string;
  attachmentUrl?: string | null;
  quotedTotalEtb?: number | null;
  quotedDepositEtb?: number | null;
  faqId?: string | null;
}) {
  const attachmentUrl = normalizeOwnedReceiptUrl(
    input.attachmentUrl,
    input.sender.id,
    "attachmentUrl"
  );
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

    const explicitAgreed =
      typeof input.agreedTotalEtb === "number" &&
      Number.isInteger(input.agreedTotalEtb) &&
      input.agreedTotalEtb > 0
        ? input.agreedTotalEtb
        : null;

    if (explicitAgreed !== null && input.status !== "declined") {
      if (explicitAgreed < row.amountPaidEtb) {
        throw new Error(
          `Agreed total (ETB ${explicitAgreed.toLocaleString()}) cannot be lower than amount already paid (ETB ${row.amountPaidEtb.toLocaleString()}).`
        );
      }
      const monetization = await resolvePartnerMonetizationConfig("vendor", vendor.id, tx);
      const referencePriceEtb = Math.max(
        row.quotedTotalEtb ?? 0,
        vendor.startingPriceEtb ?? 0
      );
      const minAgreedTotalEtb =
        referencePriceEtb > 0
          ? Math.ceil((referencePriceEtb * monetization.minPriceFloorPct) / 100)
          : 1;
      if (referencePriceEtb > 0 && explicitAgreed < minAgreedTotalEtb) {
        throw new Error(
          `Agreed total (ETB ${explicitAgreed.toLocaleString()}) cannot be below ${monetization.minPriceFloorPct}% of the vendor's listed/quoted price (minimum ETB ${minAgreedTotalEtb.toLocaleString()}).`
        );
      }
    }

    if (input.status === "confirmed") {
      const targetTotal =
        explicitAgreed ??
        Math.max(
          row.agreedTotalEtb,
          row.quotedTotalEtb ?? 0,
          vendor.startingPriceEtb ?? 0
        );
      nextAgreedTotal = targetTotal;
      if (targetTotal < row.commissionedAmountEtb) {
        const cr = await creditBackCommissionForRenegotiation(tx, {
          partnerType: "vendor",
          partnerId: vendor.id,
          dealType: "vendor_inquiry",
          dealId: row.id,
          targetTotalEtb: targetTotal,
          previousCommissionedEtb: row.commissionedAmountEtb,
          actorId: input.caller.id,
        });
        nextCommissioned = cr.newCommissionedEtb;
      } else if (targetTotal > row.commissionedAmountEtb) {
        const ded = await deductCreditForConfirmedDeal(tx, {
          partnerType: "vendor",
          partnerId: vendor.id,
          dealType: "vendor_inquiry",
          dealId: row.id,
          targetTotalEtb: targetTotal,
          previousCommissionedEtb: row.commissionedAmountEtb,
          actorId: input.caller.id,
        });
        nextCommissioned = ded.newCommissionedEtb;
        if (ded.alertEvent) {
          alertInfo = {
            alertEvent: ded.alertEvent,
            balanceEtb: ded.wallet.balanceEtb,
            relistingFloorEtb: ded.relistingFloorEtb,
          };
        }
      }
    } else if (explicitAgreed !== null) {
      nextAgreedTotal = explicitAgreed;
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
