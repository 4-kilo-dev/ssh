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

import { and, asc, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import { computeVenuePriceBasis } from "../venue-price-basis";
import {
  accounts,
  bookings,
  halls,
  inquiryConversations,
  inquiryMessages,
  venues,
  venuePackages,
  type Account,
  type HallSetting,
  type InquiryConversation,
  type Venue,
  type VenuePackage,
} from "../db/schema";
import type { BookingWithHalls } from "./booking-service";
import { listVenuesForAccount } from "./venue-staff-service";
import { normalizeVenuePhotoUrl } from "../storage/s3";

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
  const firstPhoto = v.photos && v.photos.length > 0 ? v.photos[0] : null;
  return {
    id: v.id,
    name: v.name,
    area: v.area,
    type: v.type,
    photo: typeof firstPhoto === "string" ? normalizeVenuePhotoUrl(firstPhoto) : null,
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
        setting: halls.setting,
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

  const hallsByVenue = new Map<
    string,
    Array<{
      pricePerDayEtb: number;
      morningPriceEtb: number | null;
      eveningPriceEtb: number | null;
    }>
  >();
  const stats = new Map<
    string,
    { hallCount: number; maxCapacity: number; settings: Set<HallSetting> }
  >();
  for (const r of hallRows) {
    const s = stats.get(r.venueId) ?? {
      hallCount: 0,
      maxCapacity: 0,
      settings: new Set<HallSetting>(),
    };
    s.hallCount += 1;
    s.maxCapacity = Math.max(s.maxCapacity, r.capacity);
    if (r.setting) s.settings.add(r.setting);
    stats.set(r.venueId, s);

    const hArr = hallsByVenue.get(r.venueId) ?? [];
    hArr.push({
      pricePerDayEtb: r.pricePerDayEtb,
      morningPriceEtb: r.morningPriceEtb,
      eveningPriceEtb: r.eveningPriceEtb,
    });
    hallsByVenue.set(r.venueId, hArr);
  }

  const packagesByVenue = new Map<string, VenuePackage[]>();
  for (const pkg of packageRows) {
    const arr = packagesByVenue.get(pkg.venueId) ?? [];
    arr.push(pkg);
    packagesByVenue.set(pkg.venueId, arr);
  }

  return list.map((v) => {
    const s = stats.get(v.id);
    const packages = packagesByVenue.get(v.id) ?? [];
    const priceBasis = computeVenuePriceBasis({
      startingPriceEtb: v.startingPriceEtb,
      halls: hallsByVenue.get(v.id) ?? [],
      packages,
    });
    const settings = Array.from(s?.settings ?? []);
    return {
      ...v,
      hallCount: s?.hallCount ?? 0,
      maxCapacity: s?.maxCapacity ?? 0,
      minPriceEtb: priceBasis.minPriceEtb,
      priceUnit: priceBasis.priceUnit,
      minPerGuestEtb: priceBasis.minPerGuestEtb,
      minPerGuestMinGuests: priceBasis.minPerGuestMinGuests,
      packages,
      settings,
      setting: settings[0] ?? undefined,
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
  const hallIds = unique(list.flatMap((b) => b.halls.map((h) => h.hallId)));

  const [venueMap, hallRows, customerMap] = await Promise.all([
    loadVenueSummaries(unique(list.map((b) => b.venueId))),
    hallIds.length > 0
      ? db
          .select({ id: halls.id, name: halls.name })
          .from(halls)
          .where(inArray(halls.id, hallIds))
      : Promise.resolve([] as Array<{ id: string; name: string }>),
    options.includeCustomer
      ? loadPeople(unique(list.map((b) => b.customerId)), true)
      : Promise.resolve(new Map<string, PersonSummary>()),
  ]);

  const hallMap = new Map<string, string>();
  for (const h of hallRows) hallMap.set(h.id, h.name);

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
export async function attachConversationDetails(
  list: InquiryConversation[],
  viewerId: string,
  options?: { viewerRole?: Account["role"]; managedVenueIds?: string[] }
) {
  if (list.length === 0) return [];

  const db = getDb();

  const convVenueIds = unique(list.map((c) => c.venueId));
  const convCustomerIds = unique(list.map((c) => c.customerId));

  const [venueMap, customerMap, viewer, rawManagedVenueIds, relatedBookingRows] = await Promise.all([
    loadVenueSummaries(convVenueIds),
    loadPeople(convCustomerIds, false),
    options?.viewerRole
      ? Promise.resolve({ id: viewerId, role: options.viewerRole })
      : db
          .select({ id: accounts.id, role: accounts.role })
          .from(accounts)
          .where(eq(accounts.id, viewerId))
          .limit(1)
          .then((r) => r[0]),
    options?.managedVenueIds
      ? Promise.resolve(options.managedVenueIds)
      : options?.viewerRole === "user"
      ? Promise.resolve([] as string[])
      : listVenuesForAccount(viewerId).then((vs) => vs.map((v) => v.id)),
    convVenueIds.length > 0 && convCustomerIds.length > 0
      ? db
          .select({
            venueId: bookings.venueId,
            customerId: bookings.customerId,
            status: bookings.status,
            endTime: bookings.endTime,
            inquiryConversationId: bookings.inquiryConversationId,
          })
          .from(bookings)
          .where(
            and(
              inArray(bookings.venueId, convVenueIds),
              inArray(bookings.customerId, convCustomerIds)
            )
          )
      : Promise.resolve([]),
  ]);

  const managedVenueIds = new Set(rawManagedVenueIds);

  if (viewer && (viewer.role === "ops_admin" || viewer.role === "super_admin")) {
    for (const c of list) {
      managedVenueIds.add(c.venueId);
    }
  }

  const participantConvs = list.filter(
    (c) => c.customerId === viewerId || managedVenueIds.has(c.venueId)
  );
  const participantIds = participantConvs.map((c) => c.id);

  const lastMessageMap = new Map<string, { content: string; senderId: string; createdAt: Date }>();
  const unreadMap = new Map<string, number>();

  if (participantIds.length > 0) {
    const customerConvIds = participantConvs
      .filter((c) => c.customerId === viewerId)
      .map((c) => c.id);
    const staffConvIds = participantConvs
      .filter((c) => c.customerId !== viewerId && managedVenueIds.has(c.venueId))
      .map((c) => c.id);

    const [lastRows, unreadCustomerRows, unreadStaffRows] = await Promise.all([
      db
        .selectDistinctOn([inquiryMessages.conversationId], {
          conversationId: inquiryMessages.conversationId,
          content: inquiryMessages.content,
          senderId: inquiryMessages.senderId,
          createdAt: inquiryMessages.createdAt,
        })
        .from(inquiryMessages)
        .where(inArray(inquiryMessages.conversationId, participantIds))
        .orderBy(inquiryMessages.conversationId, desc(inquiryMessages.createdAt)),
      customerConvIds.length > 0
        ? db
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
            .groupBy(inquiryMessages.conversationId)
        : Promise.resolve([] as Array<{ conversationId: string; count: number }>),
      staffConvIds.length > 0
        ? db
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
            .groupBy(inquiryMessages.conversationId)
        : Promise.resolve([] as Array<{ conversationId: string; count: number }>),
    ]);

    for (const r of lastRows) {
      lastMessageMap.set(r.conversationId, {
        content: r.content,
        senderId: r.senderId,
        createdAt: r.createdAt,
      });
    }
    for (const r of unreadCustomerRows) unreadMap.set(r.conversationId, Number(r.count));
    for (const r of unreadStaffRows) unreadMap.set(r.conversationId, Number(r.count));
  }

  const nowMs = Date.now();
  const quotedRows = participantIds.length ? await db.selectDistinct({ conversationId: inquiryMessages.conversationId })
    .from(inquiryMessages)
    .where(and(inArray(inquiryMessages.conversationId, participantIds), gt(inquiryMessages.quotedTotalEtb, 0))) : [];
  const quotedIds = new Set(quotedRows.map((row) => row.conversationId));
  return list.map((c) => {
    const isParticipant = c.customerId === viewerId || managedVenueIds.has(c.venueId);
    const pairBookings = relatedBookingRows.filter(
      (b) => b.venueId === c.venueId && b.customerId === c.customerId
    );
    const linked = pairBookings.filter((b) => b.inquiryConversationId === c.id);
    const scoped = c.bookingDecision === "declined" ? [] : linked;
    const hasActiveConfirmed = scoped.some(
      (b) => b.status === "confirmed" && new Date(b.endTime).getTime() >= nowMs
    );
    const eventCompleted =
      !hasActiveConfirmed &&
      scoped.some(
        (b) => b.status === "confirmed" && new Date(b.endTime).getTime() < nowMs
      );

    return {
      ...c,
      venue: venueMap.get(c.venueId) ?? null,
      customer: customerMap.get(c.customerId) ?? null,
      eventCompleted,
      ...(isParticipant ? { hasQuote: quotedIds.has(c.id) } : {}),
      ...(isParticipant
        ? {
            lastMessage: lastMessageMap.get(c.id) ?? null,
            unreadCount: unreadMap.get(c.id) ?? 0,
          }
        : {}),
    };
  });
}
