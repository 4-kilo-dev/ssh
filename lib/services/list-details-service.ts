/**
 * List Details Service
 *
 * Adds the display details that list screens need (venue name/photo, hall
 * names, customer name, last message, unread count) in a few batched queries,
 * so clients do not have to make one extra request per row.
 *
 * Every function is additive: it returns the original records with extra
 * fields, never removing or renaming existing ones.
 *
 * Privacy: last-message content and unread counts are only attached for
 * conversations the viewer participates in (super_admin sees metadata only).
 */

import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import {
  accounts,
  halls,
  inquiryConversations,
  inquiryMessages,
  venues,
  venuePackages,
  type InquiryConversation,
  type Venue,
  type VenuePackage,
} from "../db/schema";
import type { BookingWithHalls } from "./booking-service";
import { listVenuesForAccount } from "./venue-staff-service";

export interface VenueSummary {
  id: string;
  name: string;
  area: string;
  type: string;
  photo: string | null;
}

export interface PersonSummary {
  id: string;
  name: string;
  phone?: string;
}

function toVenueSummary(v: Venue): VenueSummary {
  return {
    id: v.id,
    name: v.name,
    area: v.area,
    type: v.type,
    photo: v.photos && v.photos.length > 0 ? v.photos[0] : null,
  };
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

async function loadVenueSummaries(venueIds: string[]): Promise<Map<string, VenueSummary>> {
  const map = new Map<string, VenueSummary>();
  if (venueIds.length === 0) return map;
  const rows = await getDb().select().from(venues).where(inArray(venues.id, venueIds));
  for (const v of rows) map.set(v.id, toVenueSummary(v));
  return map;
}

async function loadPeople(
  accountIds: string[],
  withPhone: boolean
): Promise<Map<string, PersonSummary>> {
  const map = new Map<string, PersonSummary>();
  if (accountIds.length === 0) return map;
  const rows = await getDb()
    .select({ id: accounts.id, name: accounts.name, phone: accounts.phone })
    .from(accounts)
    .where(inArray(accounts.id, accountIds));
  for (const r of rows) {
    map.set(r.id, withPhone ? r : { id: r.id, name: r.name });
  }
  return map;
}

/**
 * Venue directory: adds hallCount, maxCapacity (largest hall), minPriceEtb, and active packages to each venue.
 */
export async function attachVenueStats(list: Venue[]) {
  if (list.length === 0) return [];

  const db = getDb();
  const venueIds = list.map((v) => v.id);

  const [hallRows, packageRows] = await Promise.all([
    db
      .select({
        venueId: halls.venueId,
        capacity: halls.capacity,
        pricePerDayEtb: halls.pricePerDayEtb,
        morningPriceEtb: halls.morningPriceEtb,
        eveningPriceEtb: halls.eveningPriceEtb,
      })
      .from(halls)
      .where(inArray(halls.venueId, venueIds)),
    db
      .select()
      .from(venuePackages)
      .where(and(inArray(venuePackages.venueId, venueIds), eq(venuePackages.isActive, true)))
      .orderBy(asc(venuePackages.sortOrder), asc(venuePackages.createdAt)),
  ]);

  const stats = new Map<string, { hallCount: number; maxCapacity: number; prices: number[] }>();
  for (const r of hallRows) {
    const s = stats.get(r.venueId) ?? { hallCount: 0, maxCapacity: 0, prices: [] };
    s.hallCount += 1;
    s.maxCapacity = Math.max(s.maxCapacity, r.capacity);
    if (r.pricePerDayEtb > 0) s.prices.push(r.pricePerDayEtb);
    if (r.morningPriceEtb && r.morningPriceEtb > 0) s.prices.push(r.morningPriceEtb);
    if (r.eveningPriceEtb && r.eveningPriceEtb > 0) s.prices.push(r.eveningPriceEtb);
    stats.set(r.venueId, s);
  }

  const packagesByVenue = new Map<string, VenuePackage[]>();
  for (const pkg of packageRows) {
    const arr = packagesByVenue.get(pkg.venueId) ?? [];
    arr.push(pkg);
    packagesByVenue.set(pkg.venueId, arr);
    const s = stats.get(pkg.venueId) ?? { hallCount: 0, maxCapacity: 0, prices: [] };
    if (pkg.priceEtb > 0) s.prices.push(pkg.priceEtb);
    stats.set(pkg.venueId, s);
  }

  return list.map((v) => {
    const s = stats.get(v.id);
    const packages = packagesByVenue.get(v.id) ?? [];
    const prices = s?.prices ?? [];
    const minPriceEtb = prices.length > 0 ? Math.min(...prices) : (v.startingPriceEtb ?? 0);
    return {
      ...v,
      hallCount: s?.hallCount ?? 0,
      maxCapacity: s?.maxCapacity ?? 0,
      minPriceEtb,
      packages,
    };
  });
}

/**
 * Bookings: adds `venue` summary and `hallNames`.
 * With includeCustomer (venue manager / admin views) also adds `customer`
 * { id, name, phone } so the manager can call the customer about the deposit.
 */
export async function attachBookingDetails(
  list: BookingWithHalls[],
  options: { includeCustomer: boolean }
) {
  if (list.length === 0) return [];

  const db = getDb();
  const venueMap = await loadVenueSummaries(unique(list.map((b) => b.venueId)));

  const hallIds = unique(list.flatMap((b) => b.halls.map((h) => h.hallId)));
  const hallMap = new Map<string, string>();
  if (hallIds.length > 0) {
    const hallRows = await db
      .select({ id: halls.id, name: halls.name })
      .from(halls)
      .where(inArray(halls.id, hallIds));
    for (const h of hallRows) hallMap.set(h.id, h.name);
  }

  const customerMap = options.includeCustomer
    ? await loadPeople(unique(list.map((b) => b.customerId)), true)
    : new Map<string, PersonSummary>();

  return list.map((b) => ({
    ...b,
    venue: venueMap.get(b.venueId) ?? null,
    hallNames: b.halls
      .map((h) => hallMap.get(h.hallId))
      .filter((name): name is string => Boolean(name)),
    ...(options.includeCustomer ? { customer: customerMap.get(b.customerId) ?? null } : {}),
  }));
}

/**
 * Conversations: adds `venue` summary and `customer` { id, name }.
 * For conversations the viewer takes part in, also adds `lastMessage` and
 * `unreadCount` (messages from the other side that the viewer has not opened).
 */
export async function attachConversationDetails(list: InquiryConversation[], viewerId: string) {
  if (list.length === 0) return [];

  const db = getDb();
  const venueMap = await loadVenueSummaries(unique(list.map((c) => c.venueId)));
  const customerMap = await loadPeople(unique(list.map((c) => c.customerId)), false);

  const [viewer] = await db
    .select({ id: accounts.id, role: accounts.role })
    .from(accounts)
    .where(eq(accounts.id, viewerId))
    .limit(1);

  const managedVenueIds = new Set((await listVenuesForAccount(viewerId)).map((v) => v.id));

  if (viewer && (viewer.role === "ops_admin" || viewer.role === "super_admin")) {
    const convVenueIds = unique(list.map((c) => c.venueId));
    if (convVenueIds.length > 0) {
      const conciergeVenues = await db
        .select({ id: venues.id })
        .from(venues)
        .where(
          and(
            inArray(venues.id, convVenueIds),
            eq(venues.managementMode, "concierge_managed")
          )
        );
      for (const v of conciergeVenues) {
        managedVenueIds.add(v.id);
      }
    }
  }

  const participantConvs = list.filter(
    (c) => c.customerId === viewerId || managedVenueIds.has(c.venueId)
  );
  const participantIds = participantConvs.map((c) => c.id);

  const lastMessageMap = new Map<string, { content: string; senderId: string; createdAt: Date }>();
  const unreadMap = new Map<string, number>();

  if (participantIds.length > 0) {
    const lastRows = await db
      .selectDistinctOn([inquiryMessages.conversationId], {
        conversationId: inquiryMessages.conversationId,
        content: inquiryMessages.content,
        senderId: inquiryMessages.senderId,
        createdAt: inquiryMessages.createdAt,
      })
      .from(inquiryMessages)
      .where(inArray(inquiryMessages.conversationId, participantIds))
      .orderBy(inquiryMessages.conversationId, desc(inquiryMessages.createdAt));

    for (const r of lastRows) {
      lastMessageMap.set(r.conversationId, {
        content: r.content,
        senderId: r.senderId,
        createdAt: r.createdAt,
      });
    }

    const customerConvIds = participantConvs
      .filter((c) => c.customerId === viewerId)
      .map((c) => c.id);
    const staffConvIds = participantConvs
      .filter((c) => c.customerId !== viewerId && managedVenueIds.has(c.venueId))
      .map((c) => c.id);

    if (customerConvIds.length > 0) {
      const unreadCustomerRows = await db
        .select({
          conversationId: inquiryMessages.conversationId,
          count: sql<number>`count(*)::int`,
        })
        .from(inquiryMessages)
        .where(
          and(
            inArray(inquiryMessages.conversationId, customerConvIds),
            ne(inquiryMessages.senderId, viewerId),
            isNull(inquiryMessages.readAt)
          )
        )
        .groupBy(inquiryMessages.conversationId);

      for (const r of unreadCustomerRows) unreadMap.set(r.conversationId, Number(r.count));
    }

    if (staffConvIds.length > 0) {
      const unreadStaffRows = await db
        .select({
          conversationId: inquiryMessages.conversationId,
          count: sql<number>`count(*)::int`,
        })
        .from(inquiryMessages)
        .innerJoin(
          inquiryConversations,
          eq(inquiryMessages.conversationId, inquiryConversations.id)
        )
        .where(
          and(
            inArray(inquiryMessages.conversationId, staffConvIds),
            eq(inquiryMessages.senderId, inquiryConversations.customerId),
            isNull(inquiryMessages.readAt)
          )
        )
        .groupBy(inquiryMessages.conversationId);

      for (const r of unreadStaffRows) unreadMap.set(r.conversationId, Number(r.count));
    }
  }

  return list.map((c) => {
    const isParticipant = c.customerId === viewerId || managedVenueIds.has(c.venueId);
    return {
      ...c,
      venue: venueMap.get(c.venueId) ?? null,
      customer: customerMap.get(c.customerId) ?? null,
      ...(isParticipant
        ? {
            lastMessage: lastMessageMap.get(c.id) ?? null,
            unreadCount: unreadMap.get(c.id) ?? 0,
          }
        : {}),
    };
  });
}
