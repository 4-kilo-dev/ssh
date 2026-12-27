/**
 * Booking Service — Phase 5 + Prepaid Credit & Two-Stage Hold
 */

import { and, desc, eq, inArray, lte, notInArray, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import {
  accounts,
  bookingHalls,
  bookings,
  halls,
  partnerCreditWallets,
  paymentTransactions,
  slotClaims,
  venuePackages,
  type Booking,
  type BookingHall,
} from "../db/schema";
import { logAuditEvent, logConciergeActionIfPlatformStaff } from "./audit-service";
import { publishDataChanged } from "../realtime/notify";
import {
  deductCreditForConfirmedDeal,
  dispatchCreditAlertNotifications,
  resolvePartnerMonetizationConfig,
} from "./credit-service";
import { listPartnerReceivingAccounts } from "./receiving-account-service";
import { getPlatformSettings } from "./settlement/settings";
import {
  assertPartnerSubscriptionUnlockedForAccount,
  getEffectivePartnerSubscription,
} from "./subscription-guard";
import { getVenueById } from "./venue-service";
import { checkVenueAccess } from "./venue-staff-service";
import { notifyAccountViaTelegram, notifyVenueStaff } from "@/lib/telegram-bot";

function getBaseAppUrl(): string {
  return (process.env.TELEGRAM_WEBAPP_URL || "https://yabota.et").replace(/\/+$/, "");
}

export class ConflictError extends Error {
  readonly statusCode = 409;
  readonly code: string;
  readonly retryAfterMinutes?: number;

  constructor(code: string, message: string, retryAfterMinutes?: number) {
    super(message);
    this.name = "ConflictError";
    this.code = code;
    this.retryAfterMinutes = retryAfterMinutes;
  }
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
  inquiryConversationId?: string | null;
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

export async function assertPartnerPubliclyBookable(
  partnerType: "venue" | "vendor",
  partnerId: string
) {
  const sub = await getEffectivePartnerSubscription(partnerType, partnerId);
  if (sub.isLocked) {
    throw new Error(
      `${partnerType === "venue" ? "Venue" : "Vendor"} is temporarily unavailable (subscription inactive)`
    );
  }

  const db = getDb();
  const [wallet] = await db
    .select()
    .from(partnerCreditWallets)
    .where(
      and(
        eq(partnerCreditWallets.partnerType, partnerType),
        eq(partnerCreditWallets.partnerId, partnerId)
      )
    )
    .limit(1);

  if (wallet && (!wallet.isCreditListed || wallet.balanceEtb <= 0)) {
    throw new Error(
      `${partnerType === "venue" ? "Venue" : "Vendor"} is temporarily unlisted and cannot accept new bookings until credit is topped up`
    );
  }
}

/**
 * Lazily releases expired checkout holds where no payment reference
 * was submitted so waiting customers can proceed cleanly.
 */
export async function releaseExpiredCheckoutHolds(): Promise<number> {
  const db = getDb();
  const now = new Date();

  const expired = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        eq(bookings.status, "requested"),
        eq(bookings.holdStage, "checkout_hold"),
        lte(bookings.checkoutHoldExpiresAt, now)
      )
    );

  if (expired.length === 0) return 0;

  const expiredIds = expired.map((b) => b.id);
  const protectedPayments = await db
    .select({ bookingId: paymentTransactions.bookingId })
    .from(paymentTransactions)
    .where(
      and(
        inArray(paymentTransactions.bookingId, expiredIds),
        inArray(paymentTransactions.status, ["pending_verification", "succeeded"])
      )
    );

  const protectedSet = new Set(
    protectedPayments.map((p) => p.bookingId).filter((x): x is string => Boolean(x))
  );
  const toCancelIds = expiredIds.filter((id) => !protectedSet.has(id));
  if (toCancelIds.length === 0) return 0;

  let cancelledIds: string[] = [];

  await db.transaction(async (tx) => {
    // Re-check every condition in the UPDATE itself: a payment may have been
    // submitted (or the hold extended) between the reads above and this write.
    const cancelled = await tx
      .update(bookings)
      .set({
        status: "cancelled",
        holdStage: "expired",
        cancellationReason: "Checkout hold expired before payment submission",
        updatedAt: now,
      })
      .where(
        and(
          inArray(bookings.id, toCancelIds),
          eq(bookings.status, "requested"),
          eq(bookings.holdStage, "checkout_hold"),
          lte(bookings.checkoutHoldExpiresAt, now),
          sql`NOT EXISTS (
            SELECT 1 FROM payment_transactions pt
            WHERE pt.booking_id = "bookings"."id"
              AND pt.status IN ('pending_verification', 'succeeded')
          )`
        )
      )
      .returning({ id: bookings.id });
    cancelledIds = cancelled.map((c) => c.id);
    if (cancelledIds.length === 0) return;

    const attached = await tx
      .select({ slotClaimId: bookingHalls.slotClaimId })
      .from(bookingHalls)
      .where(inArray(bookingHalls.bookingId, cancelledIds));

    const claimIds = attached.map((a) => a.slotClaimId);
    if (claimIds.length > 0) {
      await tx
        .update(slotClaims)
        .set({ status: "released", updatedAt: now })
        .where(inArray(slotClaims.id, claimIds));
    }
  });

  return cancelledIds.length;
}

async function computeVenueBookingPricing(params: {
  venue: NonNullable<Awaited<ReturnType<typeof getVenueById>>>;
  hallIds: string[];
  startTime: Date;
  endTime: Date;
  guestCount: number;
  packageId?: string | null;
}) {
  const db = getDb();
  const selectedHalls = await db
    .select()
    .from(halls)
    .where(inArray(halls.id, params.hallIds));

  if (selectedHalls.length !== params.hallIds.length) {
    throw new Error("One or more selected halls do not exist");
  }

  for (const h of selectedHalls) {
    if (h.venueId !== params.venue.id) {
      throw new Error(`Hall '${h.name}' does not belong to venue '${params.venue.name}'`);
    }
  }

  let resolvedPackageId: string | null = null;
  let resolvedPackageName: string | null = null;
  let unitPriceEtb = 0;
  let subtotalEtb = 0;

  if (params.packageId && typeof params.packageId === "string" && params.packageId.trim()) {
    const [pkg] = await db
      .select()
      .from(venuePackages)
      .where(eq(venuePackages.id, params.packageId.trim()))
      .limit(1);

    if (!pkg || pkg.venueId !== params.venue.id || !pkg.isActive) {
      throw new Error("Selected package is not available for this venue");
    }

    if (pkg.hallId && !params.hallIds.includes(pkg.hallId)) {
      throw new Error("Selected package requires booking its designated hall");
    }

    if (pkg.minGuests !== null && params.guestCount < pkg.minGuests) {
      throw new Error(`Guest count is below package minimum (${pkg.minGuests})`);
    }

    if (pkg.maxGuests !== null && params.guestCount > pkg.maxGuests) {
      throw new Error(`Guest count exceeds package maximum (${pkg.maxGuests})`);
    }

    resolvedPackageId = pkg.id;
    resolvedPackageName = pkg.name;
    unitPriceEtb = pkg.priceEtb;
    subtotalEtb =
      pkg.pricingModel === "per_guest"
        ? pkg.priceEtb * Math.max(1, params.guestCount)
        : pkg.priceEtb;
  } else {
    const EAT_MS = 3 * 3600 * 1000;
    const startEat = new Date(params.startTime.getTime() + EAT_MS);
    const endEat = new Date(params.endTime.getTime() + EAT_MS);
    const sameEatDay = startEat.toISOString().slice(0, 10) === endEat.toISOString().slice(0, 10);
    const startHour = startEat.getUTCHours() + startEat.getUTCMinutes() / 60;
    const endHour = endEat.getUTCHours() + endEat.getUTCMinutes() / 60;
    const daysSpanned = Math.max(
      1,
      Math.ceil((params.endTime.getTime() - params.startTime.getTime()) / (24 * 3600 * 1000))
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

    if (hallsSubtotal === 0 && (params.venue.startingPriceEtb ?? 0) > 0) {
      hallsSubtotal = params.venue.startingPriceEtb * daysSpanned;
    }

    unitPriceEtb = hallsSubtotal;
    subtotalEtb = hallsSubtotal;
  }

  let depositRequiredEtb = 0;
  if (subtotalEtb > 0) {
    if (params.venue.depositType === "fixed") {
      depositRequiredEtb = Math.min(subtotalEtb, Math.max(0, params.venue.depositValue));
    } else {
      depositRequiredEtb = Math.round(
        (subtotalEtb * Math.min(100, Math.max(0, params.venue.depositValue))) / 100
      );
    }
  }

  return {
    resolvedPackageId,
    resolvedPackageName,
    unitPriceEtb,
    subtotalEtb,
    depositRequiredEtb,
  };
}

async function buildOverlapConflictError(
  hallIds: string[],
  startTime: Date,
  endTime: Date
): Promise<ConflictError> {
  const db = getDb();
  const activeClaims = await db
    .select()
    .from(slotClaims)
    .where(and(inArray(slotClaims.hallId, hallIds), eq(slotClaims.status, "active")));

  const overlapping = activeClaims.filter(
    (c) => c.startTime < endTime && c.endTime > startTime
  );

  const refIds = overlapping
    .map((c) => c.referenceId)
    .filter((x): x is string => Boolean(x));

  if (refIds.length > 0) {
    const conflictingBookings = await db
      .select()
      .from(bookings)
      .where(inArray(bookings.id, refIds));

    const now = Date.now();
    const activeHold = conflictingBookings.find(
      (b) =>
        b.status === "requested" &&
        b.holdStage === "checkout_hold" &&
        b.checkoutHoldExpiresAt &&
        b.checkoutHoldExpiresAt.getTime() > now
    );
    if (activeHold?.checkoutHoldExpiresAt) {
      const minsLeft = Math.max(
        1,
        Math.ceil((activeHold.checkoutHoldExpiresAt.getTime() - now) / 60000)
      );
      return new ConflictError(
        "CHECKOUT_HOLD_ACTIVE",
        `Another customer is currently completing a payment transfer for this hall and time (hold expires in ${minsLeft} min).`,
        minsLeft
      );
    }

    const pendingVerification = conflictingBookings.find(
      (b) => b.status === "requested" && b.holdStage === "pending_verification"
    );
    if (pendingVerification) {
      return new ConflictError(
        "PAYMENT_PENDING_VERIFICATION",
        "Another customer has already submitted a payment transfer for this hall and time and is awaiting provider confirmation."
      );
    }
  }

  return new ConflictError(
    "SLOT_UNAVAILABLE",
    "Time slot conflict: One or more selected halls are already booked or held during this time window"
  );
}

/**
 * Creates a new booking in 'requested' status across 1..N halls atomically.
 */
export async function createBooking(
  input: CreateBookingInput,
  options?: { initialHoldStage?: "requested" | "checkout_hold"; checkoutHoldExpiresAt?: Date | null }
): Promise<BookingWithHalls> {
  if (input.startTime >= input.endTime) {
    throw new Error("Start time must be strictly before end time");
  }

  if (!input.hallIds || input.hallIds.length === 0) {
    throw new Error("Booking must include at least one hall");
  }

  await releaseExpiredCheckoutHolds();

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

  if (venue.listingStatus !== "published") {
    throw new Error("Venue is not currently open for bookings");
  }

  await assertPartnerPubliclyBookable("venue", venue.id);

  const guests = Math.max(0, Math.trunc(input.guestCount ?? 0));
  const pricing = await computeVenueBookingPricing({
    venue,
    hallIds: input.hallIds,
    startTime: input.startTime,
    endTime: input.endTime,
    guestCount: guests,
    packageId: input.packageId,
  });

  const holdStage = options?.initialHoldStage ?? "requested";
  const checkoutHoldExpiresAt = options?.checkoutHoldExpiresAt ?? null;
  const holdExpiresAt =
    pricing.depositRequiredEtb > 0 ? new Date(Date.now() + 24 * 3600 * 1000) : null;

  let created: BookingWithHalls;
  try {
    created = await db.transaction(async (tx) => {
      const [booking] = await tx
        .insert(bookings)
        .values({
          venueId: input.venueId,
          customerId: input.customerId,
          packageId: pricing.resolvedPackageId,
          packageName: pricing.resolvedPackageName,
          unitPriceEtb: pricing.unitPriceEtb,
          subtotalEtb: pricing.subtotalEtb,
          depositRequiredEtb: pricing.depositRequiredEtb,
          currency: "ETB",
          settlementModeSnapshot: "direct_to_venue",
          amountPaidEtb: 0,
          agreedTotalEtb: pricing.subtotalEtb,
          commissionedAmountEtb: 0,
          holdStage,
          holdExpiresAt,
          checkoutHoldExpiresAt,
          inquiryConversationId: input.inquiryConversationId ?? null,
          status: "requested",
          startTime: input.startTime,
          endTime: input.endTime,
          guestCount: guests,
          notes: input.notes?.trim() ?? null,
        })
        .returning();

      const createdHalls: BookingHall[] = [];

      for (const hallId of input.hallIds) {
        const [claim] = await tx
          .insert(slotClaims)
          .values({
            hallId,
            startTime: input.startTime,
            endTime: input.endTime,
            claimType: "booking",
            status: "active",
            reason: holdStage === "checkout_hold" ? "Checkout Hold" : "Reserved",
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
      }

      return {
        ...booking,
        halls: createdHalls,
      };
    });
  } catch (err: any) {
    if (err.code === "23P01" || err.message?.includes("slot_claims_no_overlap")) {
      throw await buildOverlapConflictError(input.hallIds, input.startTime, input.endTime);
    }
    throw err;
  }

  await logAuditEvent({
    actorId: input.customerId,
    action: "booking.created",
    targetType: "booking",
    targetId: created.id,
    metadata: {
      venueId: input.venueId,
      hallIds: input.hallIds,
      packageId: pricing.resolvedPackageId,
      packageName: pricing.resolvedPackageName,
      subtotalEtb: pricing.subtotalEtb,
      depositRequiredEtb: pricing.depositRequiredEtb,
      holdStage,
      startTime: input.startTime.toISOString(),
      endTime: input.endTime.toISOString(),
      guestCount: guests,
    },
  });

  if (holdStage !== "checkout_hold") {
    notifyVenueStaff(input.venueId, {
      title: "New Booking Request Received!",
      body: `A customer requested a booking for ${guests || "guests"} from ${input.startTime.toISOString().slice(0, 16)} to ${input.endTime.toISOString().slice(0, 16)}. Total: ETB ${pricing.subtotalEtb.toLocaleString()}.`,
      actionText: "Open Manager Dashboard",
      actionUrl: `${getBaseAppUrl()}/manager/venue?venueId=${input.venueId}`,
    }).catch(() => {});
  }

  publishDataChanged({
    domains: ["bookings", "availability", "notifications"],
    venueId: input.venueId,
    recipientAccountIds: [input.customerId],
    includeAdmins: true,
    includePublic: true,
  }).catch(() => {});

  return created;
}

export async function initiateVenueCheckoutHold(input: {
  callerId: string;
  bookingId?: string | null;
  venueId?: string;
  hallIds?: string[];
  startTime?: Date;
  endTime?: Date;
  guestCount?: number;
  packageId?: string | null;
  inquiryConversationId?: string | null;
  notes?: string;
}) {
  await releaseExpiredCheckoutHolds();
  const db = getDb();
  const settings = await getPlatformSettings();
  const holdMinutes = settings.checkoutHoldMinutes ?? 30;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + holdMinutes * 60_000);

  let booking: BookingWithHalls | null = null;

  if (input.bookingId) {
    booking = await getBookingById(input.bookingId);
    if (!booking) throw new Error("Booking not found");
    if (booking.status === "cancelled") {
      throw new Error("Cannot start checkout for a cancelled booking");
    }
    if (booking.customerId !== input.callerId) {
      const access = await checkVenueAccess(booking.venueId, input.callerId, "manager");
      if (!access.authorized) {
        throw new Error("Forbidden: not authorized to start checkout for this booking");
      }
    }
  }

  const targetVenueId = booking?.venueId ?? input.venueId;
  if (!targetVenueId) {
    throw new Error("venueId or bookingId is required");
  }

  const venue = await getVenueById(targetVenueId);
  if (!venue || venue.listingStatus !== "published") {
    throw new Error("Venue is not currently open for bookings");
  }

  await assertPartnerPubliclyBookable("venue", venue.id);

  const receivingAccounts = await listPartnerReceivingAccounts("venue", venue.id, false);
  if (receivingAccounts.length === 0) {
    throw new Error(
      "This venue has not configured a receiving bank or Telebirr account yet"
    );
  }

  if (!booking) {
    if (!input.hallIds?.length || !input.startTime || !input.endTime) {
      throw new Error("hallIds, startTime, and endTime are required to hold a venue slot");
    }
    booking = await createBooking(
      {
        venueId: venue.id,
        customerId: input.callerId,
        hallIds: input.hallIds,
        startTime: input.startTime,
        endTime: input.endTime,
        guestCount: input.guestCount,
        packageId: input.packageId,
        inquiryConversationId: input.inquiryConversationId,
        notes: input.notes,
      },
      {
        initialHoldStage: "checkout_hold",
        checkoutHoldExpiresAt: expiresAt,
      }
    );
  } else if (booking.status === "requested" && booking.holdStage === "checkout_hold") {
    // Re-opening checkout on a temporary hold keeps the original expiry while it is
    // still running. Ordinary booking requests are left as they are: they already
    // hold their slot, and turning them into an expiring hold would let an abandoned
    // checkout cancel a request the customer made earlier.
    const nextExpires =
      booking.checkoutHoldExpiresAt && booking.checkoutHoldExpiresAt.getTime() > now.getTime()
        ? booking.checkoutHoldExpiresAt
        : expiresAt;

    const [updated] = await db
      .update(bookings)
      .set({
        holdStage: "checkout_hold",
        checkoutHoldExpiresAt: nextExpires,
        inquiryConversationId: input.inquiryConversationId ?? booking.inquiryConversationId,
        updatedAt: now,
      })
      .where(eq(bookings.id, booking.id))
      .returning();

    booking = { ...updated, halls: booking.halls };
  }

  const monetization = await resolvePartnerMonetizationConfig("venue", venue.id);
  const referencePriceEtb = Math.max(booking.subtotalEtb, venue.startingPriceEtb ?? 0);
  const minAgreedTotalEtb =
    referencePriceEtb > 0
      ? Math.ceil((referencePriceEtb * monetization.minPriceFloorPct) / 100)
      : 1;

  publishDataChanged({
    domains: ["bookings", "availability"],
    venueId: venue.id,
    recipientAccountIds: [booking.customerId],
    includeAdmins: true,
    includePublic: true,
  }).catch(() => {});

  return {
    partnerType: "venue" as const,
    holdMinutes,
    holdExpiresAt: booking.checkoutHoldExpiresAt,
    booking,
    receivingAccounts,
    priceFloor: {
      referencePriceEtb,
      minPriceFloorPct: monetization.minPriceFloorPct,
      minAgreedTotalEtb,
      commissionType: monetization.commissionType,
      commissionValue: monetization.commissionValue,
    },
  };
}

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

/**
 * Manager re-verifies and confirms a requested booking.
 * Legal transition: 'requested' -> 'confirmed'.
 * Deducts platform commission credit on the full agreed total (idempotently).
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

  await assertPartnerSubscriptionUnlockedForAccount("venue", venue.id, input.callerId);

  if (booking.status === "confirmed") {
    return booking;
  }

  const targetTotalEtb = Math.max(booking.agreedTotalEtb, booking.subtotalEtb);
  const db = getDb();

  const { row, creditResult } = await db.transaction(async (tx) => {
    const ded = await deductCreditForConfirmedDeal(tx, {
      partnerType: "venue",
      partnerId: booking.venueId,
      dealType: "booking",
      dealId: booking.id,
      targetTotalEtb,
      previousCommissionedEtb: booking.commissionedAmountEtb,
      actorId: input.callerId,
    });

    const [updatedRow] = await tx
      .update(bookings)
      .set({
        status: "confirmed",
        holdStage: "confirmed",
        checkoutHoldExpiresAt: null,
        verificationEscalatesAt: null,
        settlementModeSnapshot: "direct_to_venue",
        agreedTotalEtb: targetTotalEtb,
        commissionedAmountEtb: ded.newCommissionedEtb,
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, input.bookingId))
      .returning();

    return { row: updatedRow, creditResult: ded };
  });

  if (creditResult.alertEvent) {
    await dispatchCreditAlertNotifications({
      partnerType: "venue",
      partnerId: booking.venueId,
      newBalanceEtb: creditResult.wallet.balanceEtb,
      relistingFloorEtb: creditResult.relistingFloorEtb,
      alertEvent: creditResult.alertEvent,
    });
  }

  await logAuditEvent({
    actorId: input.callerId,
    action: "booking.confirmed",
    targetType: "booking",
    targetId: input.bookingId,
    metadata: {
      venueId: booking.venueId,
      agreedTotalEtb: targetTotalEtb,
      creditDeductedEtb: creditResult.deductedEtb,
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

  publishDataChanged({
    domains: ["bookings", "availability", "credits", "notifications", "admin"],
    venueId: booking.venueId,
    recipientAccountIds: [booking.customerId],
    includeAdmins: true,
    includePublic: true,
  }).catch(() => {});

  return {
    ...row,
    halls: booking.halls,
  };
}

/**
 * Cancels a booking and atomically releases all associated slot claims.
 * NEVER auto-refunds deducted partner commission credits (admin-only reversal).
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

  if (isManager && !isCustomer) {
    await assertPartnerSubscriptionUnlockedForAccount("venue", venue.id, input.callerId);
  }

  const db = getDb();

  const cancelled = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(bookings)
      .set({
        status: "cancelled",
        holdStage: "cancelled",
        cancellationReason: input.reason?.trim() ?? null,
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, input.bookingId))
      .returning();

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

  publishDataChanged({
    domains: ["bookings", "availability", "notifications", "admin"],
    venueId: booking.venueId,
    recipientAccountIds: [booking.customerId],
    includeAdmins: true,
    includePublic: true,
  }).catch(() => {});

  return cancelled;
}
