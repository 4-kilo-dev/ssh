import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  partnerCreditWallets,
  vendorInquiryMessages,
  vendors,
  type Account,
  type VendorInquiry,
  type VendorInquiryStatus,
} from "../../db/schema";
import { todayInAddis } from "../venue-calendar-service";
import { isPlatformOpsRole } from "../venue-staff-service";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isVendorInquiryDealActive(
  row: Pick<VendorInquiry, "status" | "eventDate">
): boolean {
  if (row.status !== "confirmed") return false;
  return !row.eventDate || row.eventDate >= todayInAddis();
}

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

export async function hydrateVendorInquiries(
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
      checkoutHoldExpiresAt: r.checkoutHoldExpiresAt
        ? r.checkoutHoldExpiresAt.toISOString()
        : null,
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

export async function assertVendorPubliclyOpen(vendorId: string) {
  const { getEffectivePartnerSubscription } = await import("../subscription-guard");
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
