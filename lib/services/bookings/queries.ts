import { desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  bookingHalls,
  bookings,
  type Booking,
  type BookingHall,
} from "../../db/schema";
import type { BookingWithHalls } from "./types-and-pricing";

export async function getBookingById(bookingId: string): Promise<BookingWithHalls | null> {
  const db = getDb();

  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .limit(1);

  if (!booking) {
    return null;
  }

  const attachedHalls = await db
    .select()
    .from(bookingHalls)
    .where(eq(bookingHalls.bookingId, bookingId));

  return {
    ...booking,
    halls: attachedHalls,
  };
}

export async function attachHallsToBookings(rows: Booking[]): Promise<BookingWithHalls[]> {
  if (rows.length === 0) return [];
  const db = getDb();
  const hallRows = await db
    .select()
    .from(bookingHalls)
    .where(inArray(bookingHalls.bookingId, rows.map((r) => r.id)));

  const hallMap = new Map<string, BookingHall[]>();
  for (const bh of hallRows) {
    const list = hallMap.get(bh.bookingId) ?? [];
    list.push(bh);
    hallMap.set(bh.bookingId, list);
  }

  return rows.map((b) => ({
    ...b,
    halls: hallMap.get(b.id) ?? [],
  }));
}

export async function listBookingsByCustomer(customerId: string): Promise<BookingWithHalls[]> {
  const db = getDb();
  const customerBookings = await db
    .select()
    .from(bookings)
    .where(eq(bookings.customerId, customerId))
    .orderBy(desc(bookings.createdAt));
  return await attachHallsToBookings(customerBookings);
}

export async function listBookingsByVenue(venueId: string): Promise<BookingWithHalls[]> {
  const db = getDb();
  const venueBookings = await db
    .select()
    .from(bookings)
    .where(eq(bookings.venueId, venueId))
    .orderBy(desc(bookings.createdAt));
  return await attachHallsToBookings(venueBookings);
}

export async function listBookingsByVenueIds(venueIds: string[]): Promise<BookingWithHalls[]> {
  if (venueIds.length === 0) return [];
  const db = getDb();
  const venueBookings = await db
    .select()
    .from(bookings)
    .where(inArray(bookings.venueId, venueIds))
    .orderBy(desc(bookings.createdAt));
  return await attachHallsToBookings(venueBookings);
}
