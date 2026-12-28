import { and, asc, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  paymentTransactions,
  vendorInquiries,
  vendorInquiryMessages,
  vendors,
  type Account,
} from "../../db/schema";
import { publishChatRealtimeEvent } from "../../realtime/notify";
import { resolvePartnerMonetizationConfig } from "../credit-service";
import { listPartnerFaqs } from "../faq-service";
import { listPartnerReceivingAccounts } from "../receiving-account-service";
import { isPlatformOpsRole } from "../venue-staff-service";
import {
  hydrateVendorInquiries,
  UUID_RE,
  type HydratedVendorInquiry,
} from "./hydration";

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
  const legacyResponseMessage =
    inquiry.response && vendor && !hasStoredResponseMessage
      ? [
          {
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
          },
        ]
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
