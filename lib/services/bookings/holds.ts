import { and, eq, inArray, lte, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  bookingHalls,
  bookings,
  paymentTransactions,
  slotClaims,
} from "../../db/schema";
import { publishDataChanged } from "../../realtime/notify";
import { resolvePartnerMonetizationConfig } from "../credit-service";
import { listPartnerReceivingAccounts } from "../receiving-account-service";
import { getPlatformSettings } from "../settlement/settings";
import { getVenueById } from "../venue-service";
import { checkVenueAccess } from "../venue-staff-service";
import { createBooking } from "./lifecycle";
import { getBookingById } from "./queries";
import {
  assertPartnerPubliclyBookable,
  type BookingWithHalls,
} from "./types-and-pricing";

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
