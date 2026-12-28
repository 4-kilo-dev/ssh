import { and, eq } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  bookingHalls,
  bookings,
  paymentTransactions,
  slotClaims,
  type BookingHall,
} from "../../db/schema";
import { publishDataChanged } from "../../realtime/notify";
import { getBaseAppUrl } from "@/lib/server/url";
import { notifyAccountViaTelegram, notifyVenueStaff } from "@/lib/telegram-bot";
import { logAuditEvent, logConciergeActionIfPlatformStaff } from "../audit-service";
import {
  creditBackCommissionForRenegotiation,
  deductCreditForConfirmedDeal,
  dispatchCreditAlertNotifications,
  resolvePartnerMonetizationConfig,
} from "../credit-service";
import { createNotification } from "../notification-service";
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

export const LATE_CANCEL_WINDOW_HOURS = 48;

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

  if (input.guestCount !== undefined && input.guestCount !== null) {
    if (!Number.isFinite(input.guestCount) || !Number.isInteger(input.guestCount) || input.guestCount < 1) {
      throw new Error("Guest count must be a whole number of at least 1");
    }
  }
  const guests = input.guestCount ?? 0;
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

  const { row, hasVerifiedPayment, creditDeductedEtb, alertInfo } = await db.transaction(
    async (tx) => {
      const [succeededPayment] = await tx
        .select({ id: paymentTransactions.id })
        .from(paymentTransactions)
        .where(
          and(
            eq(paymentTransactions.bookingId, booking.id),
            eq(paymentTransactions.status, "succeeded")
          )
        )
        .limit(1);

      const verifiedPaymentPresent = booking.amountPaidEtb > 0 || Boolean(succeededPayment);

      if (!verifiedPaymentPresent) {
        // BREAK 2: Do NOT charge commission until money actually clears.
        // Mark holdStage = 'confirmed_unpaid' so callers and UI can distinguish
        // courtesy/manual confirms from deposit-backed confirmations.
        const [updatedRow] = await tx
          .update(bookings)
          .set({
            status: "confirmed",
            holdStage: "confirmed_unpaid",
            checkoutHoldExpiresAt: null,
            verificationEscalatesAt: null,
            settlementModeSnapshot: "direct_to_venue",
            agreedTotalEtb: targetTotalEtb,
            updatedAt: new Date(),
          })
          .where(eq(bookings.id, input.bookingId))
          .returning();

        return {
          row: updatedRow,
          hasVerifiedPayment: false,
          creditDeductedEtb: 0,
          alertInfo: null,
        };
      }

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

      return {
        row: updatedRow,
        hasVerifiedPayment: true,
        creditDeductedEtb: ded.deductedEtb,
        alertInfo: ded.alertEvent
          ? {
              newBalanceEtb: ded.wallet.balanceEtb,
              relistingFloorEtb: ded.relistingFloorEtb,
              alertEvent: ded.alertEvent,
            }
          : null,
      };
    }
  );

  if (alertInfo) {
    await dispatchCreditAlertNotifications({
      partnerType: "venue",
      partnerId: booking.venueId,
      newBalanceEtb: alertInfo.newBalanceEtb,
      relistingFloorEtb: alertInfo.relistingFloorEtb,
      alertEvent: alertInfo.alertEvent,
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
      creditDeductedEtb,
      unpaidConfirmation: !hasVerifiedPayment,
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
    title: hasVerifiedPayment ? "Booking Confirmed" : "Booking Confirmed (Deposit Pending)",
    body: hasVerifiedPayment
      ? `Your booking at ${venue.name} has been confirmed.`
      : `Your booking slot at ${venue.name} was confirmed by the venue. Complete your deposit payment to finalize.`,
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
 * Renegotiates a booking's agreedTotalEtb up OR down.
 * When lowered below the previously commissioned base on a confirmed booking,
 * credits back over-deducted percentage commission idempotently.
 */
export async function renegotiateBookingTotal(input: {
  bookingId: string;
  callerId: string;
  newAgreedTotalEtb: number;
  reason?: string;
}): Promise<BookingWithHalls & { creditedBackEtb: number; deductedEtb: number }> {
  const booking = await getBookingById(input.bookingId);
  if (!booking) throw new Error("Booking not found");
  if (booking.status === "cancelled") {
    throw new Error("Cannot renegotiate a cancelled booking");
  }

  const venue = await getVenueById(booking.venueId);
  if (!venue) throw new Error("Venue not found");

  const access = await checkVenueAccess(venue.id, input.callerId, "manager");
  if (!access.authorized) {
    throw new Error("Not authorized: Only the venue manager can renegotiate the agreed total");
  }

  await assertPartnerSubscriptionUnlockedForAccount("venue", venue.id, input.callerId);

  const nextTotal = Math.trunc(Number(input.newAgreedTotalEtb));
  if (!Number.isInteger(nextTotal) || nextTotal <= 0) {
    throw new Error("newAgreedTotalEtb must be a positive integer");
  }

  if (nextTotal < booking.amountPaidEtb) {
    throw new Error(
      `Agreed total (ETB ${nextTotal.toLocaleString()}) cannot be lower than amount already paid (ETB ${booking.amountPaidEtb.toLocaleString()}).`
    );
  }

  const monetization = await resolvePartnerMonetizationConfig("venue", venue.id);
  const referencePriceEtb = Math.max(booking.subtotalEtb, venue.startingPriceEtb ?? 0);
  const minAgreedTotalEtb =
    referencePriceEtb > 0
      ? Math.ceil((referencePriceEtb * monetization.minPriceFloorPct) / 100)
      : 1;

  if (referencePriceEtb > 0 && nextTotal < minAgreedTotalEtb) {
    throw new Error(
      `Agreed total (ETB ${nextTotal.toLocaleString()}) cannot be below ${monetization.minPriceFloorPct}% of the listed price (minimum ETB ${minAgreedTotalEtb.toLocaleString()}).`
    );
  }

  const previousAgreedTotalEtb = booking.agreedTotalEtb;
  const db = getDb();

  const { row, creditedBackEtb, deductedEtb, alertInfo } = await db.transaction(async (tx) => {
    // Re-read under a row lock so concurrent renegotiations serialize and each
    // one computes its credit/debit from the latest committed state.
    const [locked] = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, booking.id))
      .limit(1)
      .for("update");
    if (!locked || locked.status === "cancelled") {
      throw new Error("Cannot renegotiate a cancelled booking");
    }
    if (nextTotal < locked.amountPaidEtb) {
      throw new Error(
        `Agreed total (ETB ${nextTotal.toLocaleString()}) cannot be lower than amount already paid (ETB ${locked.amountPaidEtb.toLocaleString()}).`
      );
    }
    // Each renegotiation is a distinct event, so the ledger keys are scoped to
    // the booking version instead of only to the target total.
    const idempotencyScope = `v${locked.updatedAt.getTime()}`;
    let nextCommissioned = locked.commissionedAmountEtb;
    let credited = 0;
    let deducted = 0;
    let nextAlert: {
      newBalanceEtb: number;
      relistingFloorEtb: number;
      alertEvent: "delisted" | "low_credit" | null;
    } | null = null;

    if (locked.status === "confirmed" && locked.commissionedAmountEtb > 0) {
      if (nextTotal < locked.commissionedAmountEtb) {
        const cr = await creditBackCommissionForRenegotiation(tx, {
          partnerType: "venue",
          partnerId: booking.venueId,
          dealType: "booking",
          dealId: booking.id,
          targetTotalEtb: nextTotal,
          previousCommissionedEtb: locked.commissionedAmountEtb,
          idempotencyScope,
          actorId: input.callerId,
          note: input.reason?.trim()
            ? `Commission credit-back after booking renegotiation: ${input.reason.trim()}`
            : undefined,
        });
        credited = cr.creditedBackEtb;
        nextCommissioned = cr.newCommissionedEtb;
      } else if (nextTotal > locked.commissionedAmountEtb) {
        const ded = await deductCreditForConfirmedDeal(tx, {
          partnerType: "venue",
          partnerId: booking.venueId,
          dealType: "booking",
          dealId: booking.id,
          targetTotalEtb: nextTotal,
          previousCommissionedEtb: locked.commissionedAmountEtb,
          idempotencyScope,
          actorId: input.callerId,
        });
        deducted = ded.deductedEtb;
        nextCommissioned = ded.newCommissionedEtb;
        if (ded.alertEvent) {
          nextAlert = {
            newBalanceEtb: ded.wallet.balanceEtb,
            relistingFloorEtb: ded.relistingFloorEtb,
            alertEvent: ded.alertEvent,
          };
        }
      }
    }

    const [updatedRow] = await tx
      .update(bookings)
      .set({
        agreedTotalEtb: nextTotal,
        commissionedAmountEtb: nextCommissioned,
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, booking.id))
      .returning();

    return { row: updatedRow, creditedBackEtb: credited, deductedEtb: deducted, alertInfo: nextAlert };
  });

  if (alertInfo) {
    await dispatchCreditAlertNotifications({
      partnerType: "venue",
      partnerId: booking.venueId,
      newBalanceEtb: alertInfo.newBalanceEtb,
      relistingFloorEtb: alertInfo.relistingFloorEtb,
      alertEvent: alertInfo.alertEvent,
    });
  }

  await logAuditEvent({
    actorId: input.callerId,
    action: "booking.agreed_total_renegotiated",
    targetType: "booking",
    targetId: booking.id,
    metadata: {
      venueId: booking.venueId,
      previousAgreedTotalEtb,
      newAgreedTotalEtb: nextTotal,
      creditedBackEtb,
      deductedEtb,
      reason: input.reason?.trim() ?? null,
    },
  });

  await createNotification({
    accountId: booking.customerId,
    kind: "booking",
    title: "Booking agreed total updated",
    body: `The agreed total for your booking at ${venue.name} was updated from ETB ${previousAgreedTotalEtb.toLocaleString()} to ETB ${nextTotal.toLocaleString()}.`,
    href: `/my-bookings/${booking.id}`,
  });

  publishDataChanged({
    domains: ["bookings", "credits", "notifications", "admin"],
    venueId: booking.venueId,
    recipientAccountIds: [booking.customerId],
    includeAdmins: true,
  }).catch(() => {});

  return {
    ...row,
    halls: booking.halls,
    creditedBackEtb,
    deductedEtb,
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

  const now = new Date();
  const hasEventStarted = booking.startTime.getTime() <= now.getTime();
  const isWithinLateWindow =
    booking.startTime.getTime() - now.getTime() <= LATE_CANCEL_WINDOW_HOURS * 3600 * 1000;

  // BREAK 9: Guard post-event customer cancellations of confirmed bookings.
  if (isCustomer && !isManager && booking.status === "confirmed" && hasEventStarted) {
    throw new Error("Cannot cancel a confirmed booking after the event has started.");
  }

  const cancelledLate = booking.status === "confirmed" && isCustomer && !isManager && isWithinLateWindow;
  const depositRetainedEtb =
    booking.status === "confirmed" && isCustomer && !isManager && isWithinLateWindow
      ? booking.amountPaidEtb
      : 0;
  const cancelledBy = isCustomer && !isManager ? "customer" : "venue";

  const db = getDb();

  const cancelled = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(bookings)
      .set({
        status: "cancelled",
        holdStage: "cancelled",
        cancellationReason: input.reason?.trim() ?? null,
        cancelledLate,
        depositRetainedEtb,
        updatedAt: now,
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
          updatedAt: now,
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
      cancelledLate,
      depositRetainedEtb,
      cancelledBy,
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
    const latePrefix = cancelledLate
      ? `LATE CANCELLATION (within ${LATE_CANCEL_WINDOW_HOURS}h of event)${
          depositRetainedEtb > 0
            ? ` · Deposit retained: ETB ${depositRetainedEtb.toLocaleString()}`
            : ""
        }. `
      : "";
    notifyVenueStaff(booking.venueId, {
      title: cancelledLate ? "Late Customer Cancellation" : "Customer Cancelled Booking",
      body: `${latePrefix}A customer cancelled their booking at ${venue.name}.${reasonText}`,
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
