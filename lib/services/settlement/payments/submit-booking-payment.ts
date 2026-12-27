import { eq } from "drizzle-orm";
import { getDb } from "../../../db/client";
import {
  bookings,
  paymentTransactions,
  venues,
  type PaymentProvider,
} from "../../../db/schema";
import { publishDataChanged } from "../../../realtime/notify";
import { notifyVenueStaff } from "@/lib/telegram-bot";
import { logAuditEvent } from "../../audit-service";
import { releaseExpiredCheckoutHolds } from "../../booking-service";
import { resolvePartnerMonetizationConfig } from "../../credit-service";
import { checkVenueAccess } from "../../venue-staff-service";
import { ALLOWED_PROVIDERS, getBaseAppUrl, validatePositiveInt } from "../helpers";
import {
  normalizeSubmittedReference,
  resolveReceivingAccountForPayment,
  type SubmitPaymentInput,
  type SubmitPaymentResult,
} from "./shared";

export async function submitBookingPayment(params: {
  input: SubmitPaymentInput;
  receiptImageUrl: string | null;
  now: Date;
  verificationDueAt: Date;
}): Promise<SubmitPaymentResult> {
  const { input, receiptImageUrl, now, verificationDueAt } = params;
  const db = getDb();

  if (!input.bookingId) {
    throw new Error("bookingId is required for booking payments");
  }

  await releaseExpiredCheckoutHolds();

  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.id, input.bookingId))
    .limit(1);

  if (!booking) {
    throw new Error("Booking not found");
  }
  if (booking.status === "cancelled") {
    throw new Error("Cannot record payment for a cancelled booking");
  }

  if (booking.customerId !== input.callerId) {
    const access = await checkVenueAccess(booking.venueId, input.callerId, "manager");
    if (!access.authorized) {
      throw new Error("Forbidden: not authorized to pay or record payment for this booking");
    }
  }

  const [venue] = await db
    .select()
    .from(venues)
    .where(eq(venues.id, booking.venueId))
    .limit(1);
  if (!venue) throw new Error("Venue not found");

  const { account: recvAcct, persistedReceivingAccountId } =
    await resolveReceivingAccountForPayment("venue", venue.id, input.receivingAccountId);

  const provider = (input.provider ?? recvAcct.provider) as PaymentProvider;
  if (!provider || !ALLOWED_PROVIDERS.has(provider) || provider === "gateway_split") {
    throw new Error("Unsupported payment transfer method");
  }

  const referenceCode = normalizeSubmittedReference(input.referenceCode, receiptImageUrl);

  const monetization = await resolvePartnerMonetizationConfig("venue", venue.id);
  const referencePriceEtb = Math.max(booking.subtotalEtb, venue.startingPriceEtb ?? 0);
  const minAgreedTotalEtb =
    referencePriceEtb > 0
      ? Math.ceil((referencePriceEtb * monetization.minPriceFloorPct) / 100)
      : 1;

  const fallbackAgreed =
    booking.agreedTotalEtb > 0 ? booking.agreedTotalEtb : booking.subtotalEtb;
  const agreedTotalEtb =
    input.agreedTotalEtb !== undefined
      ? validatePositiveInt(input.agreedTotalEtb, "agreedTotalEtb")
      : validatePositiveInt(fallbackAgreed || input.amountEtb, "agreedTotalEtb");

  if (referencePriceEtb > 0 && agreedTotalEtb < minAgreedTotalEtb) {
    throw new Error(
      `Total agreed price (ETB ${agreedTotalEtb.toLocaleString()}) cannot be below ${monetization.minPriceFloorPct}% of the listed price (minimum ETB ${minAgreedTotalEtb.toLocaleString()}).`
    );
  }

  const defaultAmount =
    input.purpose === "booking_deposit"
      ? Math.max(0, booking.depositRequiredEtb - booking.amountPaidEtb) ||
        booking.depositRequiredEtb ||
        agreedTotalEtb
      : Math.max(0, agreedTotalEtb - booking.amountPaidEtb) || agreedTotalEtb;

  const amountEtb = validatePositiveInt(input.amountEtb ?? defaultAmount, "amountEtb");

  if (booking.amountPaidEtb + amountEtb > agreedTotalEtb) {
    throw new Error(
      `Amount sent plus previous payments (ETB ${(booking.amountPaidEtb + amountEtb).toLocaleString()}) exceeds Total Agreed Price (ETB ${agreedTotalEtb.toLocaleString()}). Increase Total Agreed Price if extra items were added.`
    );
  }

  const payment = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(paymentTransactions)
      .values({
        payerAccountId: input.callerId,
        bookingId: booking.id,
        venueId: venue.id,
        partnerType: "venue",
        partnerId: venue.id,
        receivingAccountId: persistedReceivingAccountId,
        receivingAccountSnapshot: {
          provider: recvAcct.provider,
          bankName: recvAcct.bankName,
          accountHolderName: recvAcct.accountHolderName,
          accountNumber: recvAcct.accountNumber,
        },
        purpose: input.purpose,
        settlementMode: "direct_to_venue",
        collector: "venue",
        provider,
        agreedTotalEtb,
        amountEtb,
        platformFeeEtb: 0,
        netVenueAmountEtb: amountEtb,
        referenceCode,
        receiptImageUrl: receiptImageUrl,
        receiptNote: input.receiptNote?.trim() || null,
        verificationDueAt,
        status: "pending_verification",
      })
      .returning();

    // agreedTotalEtb stays on the payment row until a manager verifies it;
    // verifyPaymentTransaction applies it to the booking on approval.
    await tx
      .update(bookings)
      .set({
        holdStage: booking.status === "requested" ? "pending_verification" : booking.holdStage,
        checkoutHoldExpiresAt: null,
        verificationEscalatesAt:
          booking.status === "requested" ? verificationDueAt : booking.verificationEscalatesAt,
        updatedAt: now,
      })
      .where(eq(bookings.id, booking.id));

    return created;
  });

  await logAuditEvent({
    actorId: input.callerId,
    action: "payment.submitted",
    targetType: "payment_transaction",
    targetId: payment.id,
    metadata: {
      purpose: payment.purpose,
      collector: "venue",
      agreedTotalEtb,
      amountEtb,
      referenceCode,
    },
  });

  notifyVenueStaff(venue.id, {
    title: "Customer Reported Payment — Action Required",
    body: `Ref ${referenceCode} for ETB ${amountEtb.toLocaleString()} (Agreed Total: ETB ${agreedTotalEtb.toLocaleString()}). Confirm Paid within 24h.`,
    actionText: "Confirm Paid",
    actionUrl: `${getBaseAppUrl()}/manager/venue?venueId=${venue.id}&tab=settlements`,
  }).catch(() => {});

  publishDataChanged({
    domains: ["payments", "bookings", "notifications", "admin"],
    venueId: venue.id,
    recipientAccountIds: [input.callerId],
    includeAdmins: true,
  }).catch(() => {});

  return { payment };
}
