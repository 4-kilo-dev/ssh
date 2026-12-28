import { eq } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  bookingHalls,
  bookings,
  slotClaims,
  type BookingHall,
} from "../../db/schema";
import { publishDataChanged } from "../../realtime/notify";
import { getBaseAppUrl } from "@/lib/server/url";
import { notifyAccountViaTelegram, notifyVenueStaff } from "@/lib/telegram-bot";
import { logAuditEvent, logConciergeActionIfPlatformStaff } from "../audit-service";
import {
  deductCreditForConfirmedDeal,
  dispatchCreditAlertNotifications,
} from "../credit-service";
import { assertPartnerSubscriptionUnlockedForAccount } from "../subscription-guard";
import { getVenueById } from "../venue-service";
import { checkVenueAccess } from "../venue-staff-service";
import { releaseExpiredCheckoutHolds } from "./holds";
import { getBookingById } from "./queries";
import {
  assertPartnerPubliclyBookable,
  buildOverlapConflictError,
  computeVenueBookingPricing,
  type BookingWithHalls,
  type CancelBookingInput,
  type ConfirmBookingInput,
  type CreateBookingInput,
} from "./types-and-pricing";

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
