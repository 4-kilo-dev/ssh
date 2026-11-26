/**
 * Booking Service — Phase 5
 *
 * Implements the core booking lifecycle & multi-hall atomic reservation:
 * 1. State machine:
 *    - `requested`: initial state submitted by customer.
 *    - `confirmed`: manager re-verifies and confirms (after off-platform deposit).
 *    - `cancelled`: cancelled by customer or manager; atomically releases all slot claims.
 * 2. Multi-hall Atomic Rule (All-or-Nothing):
 *    - A booking covers 1..N halls of the same venue.
 *    - Handled in a single Postgres transaction: if any hall suffers an exclusion violation,
 *      the entire transaction rolls back cleanly with zero claims created.
 * 3. Strict ownership boundaries:
 *    - Only the owning manager can confirm bookings for their venue.
 *    - Customer who created the booking or the venue's manager can cancel.
 */

import { eq, inArray, desc } from "drizzle-orm";
import { getDb } from "../db/client";
import {
  bookings,
  bookingHalls,
  slotClaims,
  halls,
  venues,
  venuePackages,
  accounts,
  commissionLedger,
  type Booking,
  type BookingStatus,
  type BookingHall,
} from "../db/schema";
import { getVenueById } from "./venue-service";
import { checkVenueAccess } from "./venue-staff-service";
import {
  computeBookingCommissionSplit,
  resolveVenueSettlementConfig,
} from "./settlement-service";
import { logAuditEvent, logConciergeActionIfPlatformStaff } from "./audit-service";
import { notifyVenueStaff, notifyAccountViaTelegram } from "@/lib/telegram-bot";

function getBaseAppUrl(): string {
  return (process.env.TELEGRAM_WEBAPP_URL || "https://yabota.et").replace(/\/+$/, "");
}

export interface BookingWithHalls extends Booking {
  halls: BookingHall[];
}

export interface CreateBookingInput {
  venueId: string;
  customerId: string;
  hallIds: string[];
  startTime: Date;
  endTime: Date;
  guestCount?: number;
  packageId?: string | null;
  notes?: string;
}

export interface ConfirmBookingInput {
  bookingId: string;
  callerId: string;
}

export interface CancelBookingInput {
  bookingId: string;
  callerId: string;
  reason?: string;
}

/**
 * Creates a new booking in 'requested' status across 1..N halls atomically.
 */
export async function createBooking(input: CreateBookingInput): Promise<BookingWithHalls> {
  if (input.startTime >= input.endTime) {
    throw new Error("Start time must be strictly before end time");
  }

  if (!input.hallIds || input.hallIds.length === 0) {
    throw new Error("Booking must include at least one hall");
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

  // Validate venue existence & listing status
  const venue = await getVenueById(input.venueId);
  if (!venue) {
    throw new Error("Venue not found");
  }

  if (venue.listingStatus !== "published") {
    throw new Error("Venue is not currently open for bookings");
  }

  // Validate all halls belong to this venue
  const selectedHalls = await db
    .select()
    .from(halls)
    .where(inArray(halls.id, input.hallIds));

  if (selectedHalls.length !== input.hallIds.length) {
    throw new Error("One or more selected halls do not exist");
  }

  for (const h of selectedHalls) {
    if (h.venueId !== input.venueId) {
      throw new Error(`Hall '${h.name}' does not belong to venue '${venue.name}'`);
    }
  }

  const guests = Math.max(0, Math.trunc(input.guestCount ?? 0));
  let resolvedPackageId: string | null = null;
  let resolvedPackageName: string | null = null;
  let unitPriceEtb = 0;
  let subtotalEtb = 0;

  if (input.packageId && typeof input.packageId === "string" && input.packageId.trim()) {
    const [pkg] = await db
      .select()
      .from(venuePackages)
      .where(eq(venuePackages.id, input.packageId.trim()))
      .limit(1);

    if (!pkg || pkg.venueId !== input.venueId || !pkg.isActive) {
      throw new Error("Selected package is not available for this venue");
    }

    if (pkg.hallId && !input.hallIds.includes(pkg.hallId)) {
      throw new Error("Selected package requires booking its designated hall");
    }

    if (pkg.minGuests !== null && guests < pkg.minGuests) {
      throw new Error(`Guest count is below package minimum (${pkg.minGuests})`);
    }

    if (pkg.maxGuests !== null && guests > pkg.maxGuests) {
      throw new Error(`Guest count exceeds package maximum (${pkg.maxGuests})`);
    }

    resolvedPackageId = pkg.id;
    resolvedPackageName = pkg.name;
    unitPriceEtb = pkg.priceEtb;
    subtotalEtb =
      pkg.pricingModel === "per_guest" ? pkg.priceEtb * Math.max(1, guests) : pkg.priceEtb;
  } else {
    const EAT_MS = 3 * 3600 * 1000;
    const startEat = new Date(input.startTime.getTime() + EAT_MS);
    const endEat = new Date(input.endTime.getTime() + EAT_MS);
    const sameEatDay = startEat.toISOString().slice(0, 10) === endEat.toISOString().slice(0, 10);
    const startHour = startEat.getUTCHours() + startEat.getUTCMinutes() / 60;
    const endHour = endEat.getUTCHours() + endEat.getUTCMinutes() / 60;
    const daysSpanned = Math.max(
      1,
      Math.ceil((input.endTime.getTime() - input.startTime.getTime()) / (24 * 3600 * 1000))
    );

    let hallsSubtotal = 0;
    for (const hall of selectedHalls) {
      if (sameEatDay && endHour <= 14 && hall.morningPriceEtb !== null) {
        hallsSubtotal += hall.morningPriceEtb;
      } else if (sameEatDay && startHour >= 15 && hall.eveningPriceEtb !== null) {
        hallsSubtotal += hall.eveningPriceEtb;
      } else {
        hallsSubtotal += (hall.pricePerDayEtb ?? 0) * daysSpanned;
      }
    }

    if (hallsSubtotal === 0 && (venue.startingPriceEtb ?? 0) > 0) {
      hallsSubtotal = venue.startingPriceEtb * daysSpanned;
    }

    unitPriceEtb = hallsSubtotal;
    subtotalEtb = hallsSubtotal;
  }

  let depositRequiredEtb = 0;
  if (subtotalEtb > 0) {
    if (venue.depositType === "fixed") {
      depositRequiredEtb = Math.min(subtotalEtb, Math.max(0, venue.depositValue));
    } else {
      depositRequiredEtb = Math.round(
        (subtotalEtb * Math.min(100, Math.max(0, venue.depositValue))) / 100
      );
    }
  }

  const settlementConfig = await resolveVenueSettlementConfig(input.venueId);
  const holdExpiresAt =
    depositRequiredEtb > 0 ? new Date(Date.now() + 24 * 3600 * 1000) : null;

  // Atomic multi-hall booking in transaction
  const created = await db.transaction(async (tx) => {
    // 1. Insert parent booking record
    const [booking] = await tx
      .insert(bookings)
      .values({
        venueId: input.venueId,
        customerId: input.customerId,
        packageId: resolvedPackageId,
        packageName: resolvedPackageName,
        unitPriceEtb,
        subtotalEtb,
        depositRequiredEtb,
        currency: "ETB",
        settlementModeSnapshot: settlementConfig.effectiveSettlementMode,
        amountPaidEtb: 0,
        holdExpiresAt,
        status: "requested",
        startTime: input.startTime,
        endTime: input.endTime,
        guestCount: guests,
        notes: input.notes?.trim() ?? null,
      })
      .returning();

    const createdHalls: BookingHall[] = [];

    // 2. Insert slot claim for each hall (exclusion constraint protects against overlaps)
    for (const hallId of input.hallIds) {
      try {
        const [claim] = await tx
          .insert(slotClaims)
          .values({
            hallId,
            startTime: input.startTime,
            endTime: input.endTime,
            claimType: "booking",
            status: "active",
            reason: "Reserved",
            createdById: input.customerId,
            referenceId: booking.id,
          })
          .returning();

        const [bHall] = await tx
          .insert(bookingHalls)
          .values({
            bookingId: booking.id,
            hallId,
            slotClaimId: claim.id,
          })
          .returning();

        createdHalls.push(bHall);
      } catch (err: any) {
        if (err.code === "23P01" || err.message?.includes("slot_claims_no_overlap")) {
          throw new Error(
            `Time slot conflict: One or more selected halls are already booked or held during this time window`
          );
        }
        throw err;
      }
    }

    return {
      ...booking,
      halls: createdHalls,
    };
  });

  await logAuditEvent({
    actorId: input.customerId,
    action: "booking.created",
    targetType: "booking",
    targetId: created.id,
    metadata: {
      venueId: input.venueId,
      hallIds: input.hallIds,
      packageId: resolvedPackageId,
      packageName: resolvedPackageName,
      subtotalEtb,
      depositRequiredEtb,
      startTime: input.startTime.toISOString(),
      endTime: input.endTime.toISOString(),
      guestCount: guests,
      notes: input.notes?.trim() ?? null,
    },
  });

  // Instant notification to venue staff via Telegram
  notifyVenueStaff(input.venueId, {
    title: "New Booking Request Received!",
    body: `A customer requested a booking for ${guests || "guests"} from ${input.startTime.toISOString().slice(0, 16)} to ${input.endTime.toISOString().slice(0, 16)}. Total: ETB ${subtotalEtb.toLocaleString()}.`,
    actionText: "Open Manager Dashboard",
    actionUrl: `${getBaseAppUrl()}/manager/venue?venueId=${input.venueId}`,
  }).catch(() => {});

  return created;
}

/**
 * Retrieves a booking by its ID, including its associated halls.
 */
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

async function attachHallsToBookings(rows: Booking[]): Promise<BookingWithHalls[]> {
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

/**
 * Lists all bookings for a customer.
 */
export async function listBookingsByCustomer(customerId: string): Promise<BookingWithHalls[]> {
  const db = getDb();

  const customerBookings = await db
    .select()
    .from(bookings)
    .where(eq(bookings.customerId, customerId))
    .orderBy(desc(bookings.createdAt));

  return await attachHallsToBookings(customerBookings);
}

/**
 * Lists all bookings for a venue.
 */
export async function listBookingsByVenue(venueId: string): Promise<BookingWithHalls[]> {
  const db = getDb();

  const venueBookings = await db
    .select()
    .from(bookings)
    .where(eq(bookings.venueId, venueId))
    .orderBy(desc(bookings.createdAt));

  return await attachHallsToBookings(venueBookings);
}

/**
 * Lists all bookings across multiple venues (multi-venue hospitality groups).
 */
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

/**
 * Manager re-verifies and confirms a requested booking.
 * Legal transition: 'requested' -> 'confirmed'.
 */
export async function confirmBooking(input: ConfirmBookingInput): Promise<BookingWithHalls> {
  const booking = await getBookingById(input.bookingId);
  if (!booking) {
    throw new Error("Booking not found");
  }

  if (booking.status === "cancelled") {
    throw new Error("Cannot confirm a cancelled booking");
  }

  const venue = await getVenueById(booking.venueId);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const access = await checkVenueAccess(venue.id, input.callerId, "manager");
  if (!access.authorized) {
    throw new Error("Not authorized: Only the owner manager of this venue can confirm bookings");
  }

  if (booking.status === "confirmed") {
    return booking;
  }

  const settlementConfig = await resolveVenueSettlementConfig(booking.venueId);
  const effectiveMode =
    booking.settlementModeSnapshot ?? settlementConfig.effectiveSettlementMode;

  const db = getDb();
  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(bookings)
      .set({
        status: "confirmed",
        settlementModeSnapshot: effectiveMode,
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, input.bookingId))
      .returning();

    if (effectiveMode === "direct_to_venue" && booking.subtotalEtb > 0) {
      const existingLedger = await tx
        .select({ id: commissionLedger.id })
        .from(commissionLedger)
        .where(eq(commissionLedger.bookingId, booking.id))
        .limit(1);

      if (existingLedger.length === 0) {
        const baseAmount =
          settlementConfig.commissionBasis === "subtotal"
            ? booking.subtotalEtb
            : booking.depositRequiredEtb > 0
            ? booking.depositRequiredEtb
            : booking.subtotalEtb;

        const { platformFeeEtb } = computeBookingCommissionSplit({
          amountEtb: baseAmount,
          bookingSubtotalEtb: booking.subtotalEtb,
          alreadyChargedCommissionEtb: 0,
          commissionType: settlementConfig.commissionType,
          commissionValue: settlementConfig.commissionValue,
          commissionBasis: settlementConfig.commissionBasis,
        });

        if (platformFeeEtb > 0) {
          await tx.insert(commissionLedger).values({
            venueId: booking.venueId,
            bookingId: booking.id,
            paymentTransactionId: null,
            grossBaseEtb: baseAmount,
            commissionType: settlementConfig.commissionType,
            commissionValue: settlementConfig.commissionValue,
            commissionEtb: platformFeeEtb,
            collectionMethod: "invoiced_to_venue",
            status: "unbilled",
          });
        }
      }
    }

    return row;
  });

  await logAuditEvent({
    actorId: input.callerId,
    action: "booking.confirmed",
    targetType: "booking",
    targetId: input.bookingId,
    metadata: {
      venueId: booking.venueId,
    },
  });

  await logConciergeActionIfPlatformStaff({
    actorId: input.callerId,
    venueId: booking.venueId,
    action: "booking.concierge_confirmed",
    targetType: "booking",
    targetId: input.bookingId,
  });

  notifyAccountViaTelegram(booking.customerId, {
    title: "Booking Confirmed",
    body: `Your booking at ${venue.name} has been confirmed.`,
    actionText: "View Booking",
    actionUrl: `${getBaseAppUrl()}/my-bookings/${booking.id}`,
  }).catch(() => {});

  return {
    ...updated,
    halls: booking.halls,
  };
}

/**
 * Cancels a booking and atomically releases all associated slot claims.
 * Allowed callers: the booking's customer OR the owning venue's manager.
 */
export async function cancelBooking(input: CancelBookingInput): Promise<BookingWithHalls> {
  const booking = await getBookingById(input.bookingId);
  if (!booking) {
    throw new Error("Booking not found");
  }

  if (booking.status === "cancelled") {
    throw new Error("Booking is already cancelled");
  }

  const venue = await getVenueById(booking.venueId);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const isCustomer = booking.customerId === input.callerId;
  const access = await checkVenueAccess(venue.id, input.callerId, "manager");
  const isManager = access.authorized;

  if (!isCustomer && !isManager) {
    throw new Error("Not authorized: You cannot cancel this booking");
  }

  const db = getDb();

  const cancelled = await db.transaction(async (tx) => {
    // 1. Update booking status to 'cancelled'
    const [updated] = await tx
      .update(bookings)
      .set({
        status: "cancelled",
        cancellationReason: input.reason?.trim() ?? null,
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, input.bookingId))
      .returning();

    // 2. Release all slot claims attached to this booking
    const attachedHalls = await tx
      .select()
      .from(bookingHalls)
      .where(eq(bookingHalls.bookingId, input.bookingId));

    for (const bh of attachedHalls) {
      await tx
        .update(slotClaims)
        .set({
          status: "released",
          updatedAt: new Date(),
        })
        .where(eq(slotClaims.id, bh.slotClaimId));
    }

    return {
      ...updated,
      halls: attachedHalls,
    };
  });

  await logAuditEvent({
    actorId: input.callerId,
    action: "booking.cancelled",
    targetType: "booking",
    targetId: input.bookingId,
    metadata: {
      reason: input.reason?.trim() ?? null,
      venueId: booking.venueId,
    },
  });

  if (isManager && !isCustomer) {
    await logConciergeActionIfPlatformStaff({
      actorId: input.callerId,
      venueId: booking.venueId,
      action: "booking.concierge_cancelled",
      targetType: "booking",
      targetId: input.bookingId,
      metadata: {
        reason: input.reason?.trim() ?? null,
      },
    });
  }

  const reasonText = input.reason?.trim() ? ` Reason: ${input.reason.trim()}` : "";
  if (isManager && !isCustomer) {
    notifyAccountViaTelegram(booking.customerId, {
      title: "Booking Cancelled",
      body: `Your booking at ${venue.name} was cancelled by the venue.${reasonText}`,
      actionText: "View Details",
      actionUrl: `${getBaseAppUrl()}/my-bookings/${booking.id}`,
    }).catch(() => {});
  } else if (isCustomer) {
    notifyVenueStaff(booking.venueId, {
      title: "Customer Cancelled Booking",
      body: `A customer cancelled their booking at ${venue.name}.${reasonText}`,
      actionText: "Open Manager Dashboard",
      actionUrl: `${getBaseAppUrl()}/manager/venue?venueId=${booking.venueId}`,
    }).catch(() => {});
  }

  return cancelled;
}
