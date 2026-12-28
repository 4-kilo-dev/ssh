import { and, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  bookingHalls,
  bookings,
  inquiryConversations,
  paymentTransactions,
  slotClaims,
} from "../../db/schema";
import { publishDataChanged } from "../../realtime/notify";
import { logAuditEvent } from "../audit-service";
import { resolvePartnerMonetizationConfig } from "../credit-service";
import { createNotification } from "../notification-service";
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

export const MAX_CHECKOUT_HOLD_RENEWALS = 1;

/**
 * Lazily releases expired checkout holds where no payment reference
 * was submitted so waiting customers can proceed cleanly.
 */
export async function releaseExpiredCheckoutHolds(options?: {
  /** Booking the caller is about to renew; it must survive the sweep so MAX_CHECKOUT_HOLD_RENEWALS can apply. */
  exceptBookingId?: string;
}): Promise<number> {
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

  const expiredIds = expired
    .map((b) => b.id)
    .filter((id) => id !== options?.exceptBookingId);
  if (expiredIds.length === 0) return 0;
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

/**
 * Escalates bookings whose payment verification SLA window elapsed without
 * venue action. Claims each booking atomically so repeated sweeps never
 * double-notify admins, venue staff, or customers.
 */
export async function escalateOverduePaymentVerifications(): Promise<number> {
  const db = getDb();
  const now = new Date();

  const overdue = await db
    .select({
      id: bookings.id,
      venueId: bookings.venueId,
      customerId: bookings.customerId,
      verificationEscalatesAt: bookings.verificationEscalatesAt,
    })
    .from(bookings)
    .where(
      and(
        eq(bookings.status, "requested"),
        eq(bookings.holdStage, "pending_verification"),
        lte(bookings.verificationEscalatesAt, now),
        isNull(bookings.verificationEscalatedAt)
      )
    );

  if (overdue.length === 0) return 0;

  const adminRows = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(inArray(accounts.role, ["super_admin", "ops_admin"]));

  let escalatedCount = 0;

  for (const b of overdue) {
    const [claimed] = await db
      .update(bookings)
      .set({ verificationEscalatedAt: now, updatedAt: now })
      .where(and(eq(bookings.id, b.id), isNull(bookings.verificationEscalatedAt)))
      .returning({ id: bookings.id });

    if (!claimed) continue;
    escalatedCount += 1;

    const venue = await getVenueById(b.venueId);
    const venueName = venue?.name || "a venue";

    await logAuditEvent({
      actorId: null,
      action: "booking.verification_escalated",
      targetType: "booking",
      targetId: b.id,
      metadata: {
        venueId: b.venueId,
        verificationEscalatesAt: b.verificationEscalatesAt?.toISOString() ?? null,
      },
    });

    const notificationTasks: Array<Promise<unknown>> = [];
    for (const admin of adminRows) {
      notificationTasks.push(
        createNotification({
          accountId: admin.id,
          kind: "payment",
          title: "Overdue Payment Verification — Action Required",
          body: `Booking #${b.id.slice(0, 8)} at ${venueName} passed its verification SLA without venue action.`,
          href: "/admin?tab=settlements",
        })
      );
    }

    if (venue?.managerId) {
      notificationTasks.push(
        createNotification({
          accountId: venue.managerId,
          kind: "payment",
          title: "Overdue payment verification escalated",
          body: `Booking #${b.id.slice(0, 8)} at ${venueName} passed its SLA window and was escalated to Addis Gathering Operations. Please verify immediately.`,
          href: `/manager/venue?venueId=${b.venueId}&tab=settlements`,
        })
      );
    }

    notificationTasks.push(
      createNotification({
        accountId: b.customerId,
        kind: "payment",
        title: "Payment verification escalated",
        body: "Your payment review has passed the SLA window and was escalated to Addis Gathering Operations.",
        href: `/my-bookings/${b.id}`,
      })
    );

    await Promise.allSettled(notificationTasks);

    publishDataChanged({
      domains: ["bookings", "payments", "notifications", "admin"],
      venueId: b.venueId,
      recipientAccountIds: [
        b.customerId,
        ...(venue?.managerId ? [venue.managerId] : []),
      ],
      includeAdmins: true,
    }).catch(() => {});
  }

  return escalatedCount;
}

export async function runBookingLifecycleSweep() {
  const [expiredHoldsReleased, overdueVerificationsEscalated] = await Promise.all([
    releaseExpiredCheckoutHolds(),
    escalateOverduePaymentVerifications(),
  ]);

  return {
    expiredHoldsReleased,
    overdueVerificationsEscalated,
    ranAt: new Date().toISOString(),
  };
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
  await releaseExpiredCheckoutHolds({ exceptBookingId: input.bookingId ?? undefined });
  const db = getDb();

  if (input.inquiryConversationId) {
    const [conversation] = await db
      .select({ bookingDecision: inquiryConversations.bookingDecision })
      .from(inquiryConversations)
      .where(eq(inquiryConversations.id, input.inquiryConversationId))
      .limit(1);
    if (conversation?.bookingDecision === "declined") {
      throw new Error("Cannot start checkout for a declined inquiry");
    }
  }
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
    // still running. Once lapsed, renewals are capped so a single customer cannot
    // camp on a contested hall indefinitely.
    const isStillActive = Boolean(
      booking.checkoutHoldExpiresAt && booking.checkoutHoldExpiresAt.getTime() > now.getTime()
    );
    const currentRenewals = booking.checkoutHoldRenewals ?? 0;

    if (!isStillActive && currentRenewals >= MAX_CHECKOUT_HOLD_RENEWALS) {
      throw new Error(
        "Checkout hold renewal limit reached. Submit a payment reference or start a new booking request."
      );
    }

    const nextExpires = isStillActive ? booking.checkoutHoldExpiresAt! : expiresAt;
    const nextRenewals = isStillActive ? currentRenewals : currentRenewals + 1;

    const [updated] = await db
      .update(bookings)
      .set({
        holdStage: "checkout_hold",
        checkoutHoldExpiresAt: nextExpires,
        checkoutHoldRenewals: nextRenewals,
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
