import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "../../../db/client";
import {
  accounts,
  bookingHalls,
  bookings,
  paymentTransactions,
  platformSettings,
  slotClaims,
  subscriptions,
  vendorInquiries,
  vendors,
  venues,
  type PartnerType,
  type PaymentTransaction,
} from "../../../db/schema";
import { publishChatRealtimeEvent, publishDataChanged } from "../../../realtime/notify";
import { notifyAccountViaTelegram } from "@/lib/telegram-bot";
import { logAuditEvent } from "../../audit-service";
import {
  applyCreditTopupInTx,
  creditBackCommissionForRenegotiation,
  deductCreditForConfirmedDeal,
  dispatchCreditAlertNotifications,
} from "../../credit-service";
import { createNotification } from "../../notification-service";
import { assertPartnerSubscriptionUnlocked } from "../../subscription-guard";
import { checkVenueAccess, isPlatformOpsRole } from "../../venue-staff-service";
import { getBaseAppUrl } from "../helpers";
import { lockPendingPaymentInTx, type VerifyPaymentInput } from "./shared";

export async function verifyPaymentTransaction(
  input: VerifyPaymentInput
): Promise<PaymentTransaction> {
  const db = getDb();
  const [payment] = await db
    .select()
    .from(paymentTransactions)
    .where(eq(paymentTransactions.id, input.paymentId))
    .limit(1);

  if (!payment) {
    throw new Error("Payment transaction not found");
  }
  if (payment.status !== "pending_verification") {
    throw new Error(`Payment has already been processed (${payment.status})`);
  }

  const [caller] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, input.callerId))
    .limit(1);
  if (!caller) {
    throw new Error("Caller account not found");
  }

  let isOpsOverride = false;
  let partnerOwnerAccountId: string | null = null;
  let partnerName = "Partner";

  if (payment.collector === "platform") {
    if (!isPlatformOpsRole(caller.role)) {
      throw new Error(
        "Unauthorized: only Addis Gathering operations or super_admin can verify platform-collected payments"
      );
    }
  } else if (payment.collector === "venue") {
    if (!payment.venueId) {
      throw new Error("Invalid venue payment without venueId");
    }
    const [venue] = await db
      .select()
      .from(venues)
      .where(eq(venues.id, payment.venueId))
      .limit(1);
    if (!venue) throw new Error("Venue not found");
    partnerName = venue.name;
    partnerOwnerAccountId = venue.managerId ?? null;

    if (isPlatformOpsRole(caller.role)) {
      if (venue.managementMode !== "concierge_managed") {
        isOpsOverride = true;
      }
    } else {
      const access = await checkVenueAccess(payment.venueId, input.callerId, "manager", false);
      if (!access.authorized) {
        throw new Error(
          "Unauthorized: only venue managers or platform ops can verify this payment"
        );
      }
      await assertPartnerSubscriptionUnlocked("venue", payment.venueId, caller.role);
    }
  } else if (payment.collector === "vendor") {
    if (!payment.partnerId) {
      throw new Error("Invalid vendor payment without partnerId");
    }
    const [vendor] = await db
      .select()
      .from(vendors)
      .where(eq(vendors.id, payment.partnerId))
      .limit(1);
    if (!vendor) throw new Error("Vendor not found");
    partnerName = vendor.name;
    partnerOwnerAccountId = vendor.ownerId;

    if (isPlatformOpsRole(caller.role)) {
      if (vendor.ownerId !== input.callerId) {
        isOpsOverride = true;
      }
    } else {
      if (vendor.ownerId !== input.callerId) {
        throw new Error("Unauthorized: only the vendor owner or platform ops can verify this payment");
      }
      await assertPartnerSubscriptionUnlocked("vendor", vendor.id, caller.role);
    }
  }

  const resolvedOverrideReason =
    input.overrideReason?.trim() ||
    (isOpsOverride && input.action === "reject" ? input.rejectionReason?.trim() : "") ||
    "";

  if (isOpsOverride && !resolvedOverrideReason) {
    throw new Error(
      "A mandatory reason is required when Ops Admin verifies or changes a partner payment status"
    );
  }

  const now = new Date();

  if (input.action === "reject") {
    const reasonText =
      input.rejectionReason?.trim() || resolvedOverrideReason || "Rejected during verification";

    const {
      row: rejected,
      confirmedBalanceRejectedBookingId,
      confirmedBalanceRejectedVenueId,
    } = await db.transaction(async (tx) => {
      await lockPendingPaymentInTx(tx, payment.id);
      let flaggedBookingId: string | null = null;
      let flaggedVenueId: string | null = null;

      const [row] = await tx
        .update(paymentTransactions)
        .set({
          status: "rejected",
          rejectionReason: reasonText,
          opsOverrideReason: isOpsOverride ? resolvedOverrideReason : null,
          verifiedById: input.callerId,
          verifiedAt: now,
          updatedAt: now,
        })
        .where(eq(paymentTransactions.id, payment.id))
        .returning();

      // Release unpaid venue slot hold if booking is still 'requested' and has no other active/succeeded payment.
      // BREAK 5: If booking is already 'confirmed', keep the deposit-backed slot lock but flag for reconciliation.
      if (payment.bookingId) {
        const [booking] = await tx
          .select()
          .from(bookings)
          .where(eq(bookings.id, payment.bookingId))
          .limit(1)
          .for("update");

        if (booking && booking.status === "requested") {
          const remainingActive = await tx
            .select({ id: paymentTransactions.id })
            .from(paymentTransactions)
            .where(
              and(
                eq(paymentTransactions.bookingId, booking.id),
                inArray(paymentTransactions.status, ["pending_verification", "succeeded"])
              )
            );

          if (remainingActive.length === 0) {
            await tx
              .update(bookings)
              .set({
                status: "cancelled",
                holdStage: "rejected",
                cancellationReason: `Payment rejected: ${reasonText}`,
                updatedAt: now,
              })
              .where(eq(bookings.id, booking.id));

            const attached = await tx
              .select({ slotClaimId: bookingHalls.slotClaimId })
              .from(bookingHalls)
              .where(eq(bookingHalls.bookingId, booking.id));
            if (attached.length > 0) {
              await tx
                .update(slotClaims)
                .set({ status: "released", updatedAt: now })
                .where(inArray(slotClaims.id, attached.map((a) => a.slotClaimId)));
            }
          }
        } else if (booking && booking.status === "confirmed" && booking.amountPaidEtb > 0) {
          // confirmed_unpaid bookings (no verified money) have no balance to reconcile.
          await tx
            .update(bookings)
            .set({
              paymentIssueFlag: "balance_payment_rejected",
              updatedAt: now,
            })
            .where(eq(bookings.id, booking.id));
          flaggedBookingId = booking.id;
          flaggedVenueId = booking.venueId;
        }
      }

      return {
        row,
        confirmedBalanceRejectedBookingId: flaggedBookingId,
        confirmedBalanceRejectedVenueId: flaggedVenueId,
      };
    });

    await logAuditEvent({
      actorId: input.callerId,
      action: isOpsOverride ? "payment.ops_override_rejected" : "payment.rejected",
      targetType: "payment_transaction",
      targetId: payment.id,
      metadata: {
        purpose: payment.purpose,
        amountEtb: payment.amountEtb,
        reason: reasonText,
        opsOverrideReason: isOpsOverride ? resolvedOverrideReason : null,
      },
    });

    if (confirmedBalanceRejectedBookingId) {
      await logAuditEvent({
        actorId: input.callerId,
        action: "payment.confirmed_booking_balance_rejected",
        targetType: "booking",
        targetId: confirmedBalanceRejectedBookingId,
        metadata: {
          bookingId: confirmedBalanceRejectedBookingId,
          venueId: confirmedBalanceRejectedVenueId,
          paymentId: payment.id,
          amountEtb: payment.amountEtb,
          reason: reasonText,
        },
      });
    }

    if (payment.payerAccountId) {
      await createNotification({
        accountId: payment.payerAccountId,
        kind: "payment",
        title: confirmedBalanceRejectedBookingId
          ? "Balance payment rejected — action needed"
          : isOpsOverride
            ? "Addis Gathering Ops updated your payment status (Rejected)"
            : "Payment Verification Failed",
        body: confirmedBalanceRejectedBookingId
          ? `Your balance transfer (${payment.amountEtb.toLocaleString()} ETB) was rejected (${reasonText}). Your booking remains held on your deposit — please submit a valid transfer or contact the venue.`
          : `Ref ${payment.referenceCode} (${payment.amountEtb.toLocaleString()} ETB) was rejected. Reason: ${reasonText}.`,
        href: confirmedBalanceRejectedBookingId
          ? `/my-bookings/${confirmedBalanceRejectedBookingId}`
          : "/my-payments",
      });
      notifyAccountViaTelegram(payment.payerAccountId, {
        title: confirmedBalanceRejectedBookingId
          ? "Balance Payment Rejected"
          : "Payment Verification Failed",
        body: `Reference ${payment.referenceCode} (${payment.amountEtb.toLocaleString()} ETB) was rejected: ${reasonText}.`,
        actionText: "View Payments",
        actionUrl: `${getBaseAppUrl()}${confirmedBalanceRejectedBookingId ? `/my-bookings/${confirmedBalanceRejectedBookingId}` : "/my-payments"}`,
      }).catch(() => {});
    }

    if ((isOpsOverride || confirmedBalanceRejectedBookingId) && partnerOwnerAccountId) {
      await createNotification({
        accountId: partnerOwnerAccountId,
        kind: "payment",
        title: confirmedBalanceRejectedBookingId
          ? `Confirmed booking flagged: balance rejected (${partnerName})`
          : `Addis Gathering Ops updated ${partnerName} payment status (Rejected)`,
        body: confirmedBalanceRejectedBookingId
          ? `Booking #${confirmedBalanceRejectedBookingId.slice(0, 8)} was flagged for reconciliation (balance_payment_rejected) after rejecting ref ${payment.referenceCode} (ETB ${payment.amountEtb.toLocaleString()}). Reason: ${reasonText}.`
          : `Payment ref ${payment.referenceCode} (ETB ${payment.amountEtb.toLocaleString()}) was rejected by Operations. Reason: ${resolvedOverrideReason}.`,
        href:
          payment.partnerType === "venue"
            ? `/manager/venue?venueId=${payment.partnerId}&tab=settlements`
            : "/vendor/inquiries",
      });
    }

    return rejected;
  }

  // Approve / Confirm Paid
  const outcome = await db.transaction(async (tx) => {
    await lockPendingPaymentInTx(tx, payment.id);

    let deductedCreditEtb = 0;
    let alertInfo: {
      partnerType: PartnerType;
      partnerId: string;
      balanceEtb: number;
      relistingFloorEtb: number;
      alertEvent: "delisted" | "low_credit" | null;
    } | null = null;
    let confirmedName: string | null = null;
    let customerId: string | null = null;
    let bookingIdConfirmed: string | null = null;
    let vendorInquiryIdConfirmed: string | null = null;
    let topupRelisted = false;

    if (
      (payment.purpose === "booking_deposit" || payment.purpose === "booking_balance") &&
      payment.bookingId
    ) {
      const [booking] = await tx
        .select()
        .from(bookings)
        .where(eq(bookings.id, payment.bookingId))
        .limit(1)
        .for("update");
      if (!booking) throw new Error("Booking not found");

      const newAmountPaid = booking.amountPaidEtb + payment.amountEtb;
      const requestedAgreed =
        typeof payment.agreedTotalEtb === "number" && payment.agreedTotalEtb > 0
          ? payment.agreedTotalEtb
          : Math.max(booking.agreedTotalEtb, booking.subtotalEtb);
      const newAgreedTotal = Math.max(requestedAgreed, newAmountPaid);

      let nextCommissioned = booking.commissionedAmountEtb;
      if (newAgreedTotal < booking.commissionedAmountEtb) {
        const cr = await creditBackCommissionForRenegotiation(tx, {
          partnerType: "venue",
          partnerId: booking.venueId,
          dealType: "booking",
          dealId: booking.id,
          targetTotalEtb: newAgreedTotal,
          previousCommissionedEtb: booking.commissionedAmountEtb,
          paymentTransactionId: payment.id,
          actorId: input.callerId,
        });
        deductedCreditEtb = -cr.creditedBackEtb;
        nextCommissioned = cr.newCommissionedEtb;
      } else {
        const ded = await deductCreditForConfirmedDeal(tx, {
          partnerType: "venue",
          partnerId: booking.venueId,
          dealType: "booking",
          dealId: booking.id,
          targetTotalEtb: newAgreedTotal,
          previousCommissionedEtb: booking.commissionedAmountEtb,
          paymentTransactionId: payment.id,
          actorId: input.callerId,
        });

        deductedCreditEtb = ded.deductedEtb;
        nextCommissioned = ded.newCommissionedEtb;
        if (ded.alertEvent) {
          alertInfo = {
            partnerType: "venue",
            partnerId: booking.venueId,
            balanceEtb: ded.wallet.balanceEtb,
            relistingFloorEtb: ded.relistingFloorEtb,
            alertEvent: ded.alertEvent,
          };
        }
      }

      await tx
        .update(bookings)
        .set({
          amountPaidEtb: newAmountPaid,
          agreedTotalEtb: newAgreedTotal,
          commissionedAmountEtb: nextCommissioned,
          settlementModeSnapshot: "direct_to_venue",
          status: "confirmed",
          holdStage: "confirmed",
          checkoutHoldExpiresAt: null,
          verificationEscalatesAt: null,
          paymentIssueFlag: null,
          updatedAt: now,
        })
        .where(eq(bookings.id, booking.id));

      confirmedName = partnerName;
      customerId = booking.customerId;
      bookingIdConfirmed = booking.id;
    } else if (payment.purpose === "vendor_deal_payment" && payment.vendorInquiryId) {
      const [inquiry] = await tx
        .select()
        .from(vendorInquiries)
        .where(eq(vendorInquiries.id, payment.vendorInquiryId))
        .limit(1)
        .for("update");
      if (!inquiry) throw new Error("Vendor inquiry not found");

      const newAmountPaid = inquiry.amountPaidEtb + payment.amountEtb;
      const requestedAgreed =
        typeof payment.agreedTotalEtb === "number" && payment.agreedTotalEtb > 0
          ? payment.agreedTotalEtb
          : inquiry.agreedTotalEtb;
      const newAgreedTotal = Math.max(requestedAgreed, newAmountPaid);

      let nextCommissioned = inquiry.commissionedAmountEtb;
      if (newAgreedTotal < inquiry.commissionedAmountEtb) {
        const cr = await creditBackCommissionForRenegotiation(tx, {
          partnerType: "vendor",
          partnerId: inquiry.vendorId,
          dealType: "vendor_inquiry",
          dealId: inquiry.id,
          targetTotalEtb: newAgreedTotal,
          previousCommissionedEtb: inquiry.commissionedAmountEtb,
          paymentTransactionId: payment.id,
          actorId: input.callerId,
        });
        deductedCreditEtb = -cr.creditedBackEtb;
        nextCommissioned = cr.newCommissionedEtb;
      } else {
        const ded = await deductCreditForConfirmedDeal(tx, {
          partnerType: "vendor",
          partnerId: inquiry.vendorId,
          dealType: "vendor_inquiry",
          dealId: inquiry.id,
          targetTotalEtb: newAgreedTotal,
          previousCommissionedEtb: inquiry.commissionedAmountEtb,
          paymentTransactionId: payment.id,
          actorId: input.callerId,
        });

        deductedCreditEtb = ded.deductedEtb;
        nextCommissioned = ded.newCommissionedEtb;
        if (ded.alertEvent) {
          alertInfo = {
            partnerType: "vendor",
            partnerId: inquiry.vendorId,
            balanceEtb: ded.wallet.balanceEtb,
            relistingFloorEtb: ded.relistingFloorEtb,
            alertEvent: ded.alertEvent,
          };
        }
      }

      await tx
        .update(vendorInquiries)
        .set({
          status: "confirmed",
          amountPaidEtb: newAmountPaid,
          agreedTotalEtb: newAgreedTotal,
          commissionedAmountEtb: nextCommissioned,
          checkoutHoldExpiresAt: null,
          updatedAt: now,
        })
        .where(eq(vendorInquiries.id, inquiry.id));

      confirmedName = partnerName;
      customerId = inquiry.customerId;
      vendorInquiryIdConfirmed = inquiry.id;
    } else if (
      payment.purpose === "credit_topup" &&
      payment.partnerType &&
      payment.partnerId
    ) {
      const topupOutcome = await applyCreditTopupInTx(tx, {
        partnerType: payment.partnerType,
        partnerId: payment.partnerId,
        amountEtb: payment.amountEtb,
        paymentTransactionId: payment.id,
        actorId: input.callerId,
      });
      topupRelisted = topupOutcome.relisted;
    } else if (
      payment.purpose === "annual_subscription" &&
      payment.partnerType &&
      payment.partnerId
    ) {
      const [existingSub] = await tx
        .select()
        .from(subscriptions)
        .where(
          and(
            eq(subscriptions.partnerType, payment.partnerType),
            eq(subscriptions.partnerId, payment.partnerId)
          )
        )
        .limit(1)
        .for("update");

      const baseStart =
        existingSub && existingSub.currentPeriodEnd.getTime() > now.getTime()
          ? existingSub.currentPeriodEnd
          : now;
      const newPeriodEnd = new Date(baseStart.getTime() + 365 * 24 * 3600 * 1000);

      if (existingSub) {
        await tx
          .update(subscriptions)
          .set({
            status: "active",
            annualFeeEtb: payment.amountEtb,
            currentPeriodStart: now,
            currentPeriodEnd: newPeriodEnd,
            lastPaymentTransactionId: payment.id,
            updatedAt: now,
          })
          .where(eq(subscriptions.id, existingSub.id));
      } else {
        await tx.insert(subscriptions).values({
          partnerType: payment.partnerType,
          partnerId: payment.partnerId,
          status: "active",
          annualFeeEtb: payment.amountEtb,
          currentPeriodStart: now,
          currentPeriodEnd: newPeriodEnd,
          lastPaymentTransactionId: payment.id,
        });
      }
    } else if (
      payment.purpose === "premium_boost" &&
      payment.partnerType &&
      payment.partnerId
    ) {
      const [settingsRow] = await tx
        .select()
        .from(platformSettings)
        .where(eq(platformSettings.id, "default"))
        .limit(1);
      const durationDays = settingsRow?.premiumBoostDurationDays ?? 30;

      if (payment.partnerType === "venue") {
        const [v] = await tx
          .select()
          .from(venues)
          .where(eq(venues.id, payment.partnerId))
          .limit(1)
          .for("update");
        if (!v) throw new Error("Venue not found for boost activation");

        const baseMs = Math.max(now.getTime(), v.boostExpiresAt?.getTime() ?? 0);
        await tx
          .update(venues)
          .set({
            boostStatus: "boosted",
            boostScore: Math.max(v.boostScore, 50),
            boostExpiresAt: new Date(baseMs + durationDays * 24 * 3600 * 1000),
            updatedAt: now,
          })
          .where(eq(venues.id, v.id));
      } else {
        const [vendorRow] = await tx
          .select()
          .from(vendors)
          .where(eq(vendors.id, payment.partnerId))
          .limit(1)
          .for("update");
        if (!vendorRow) throw new Error("Vendor not found for boost activation");

        const baseMs = Math.max(now.getTime(), vendorRow.boostExpiresAt?.getTime() ?? 0);
        await tx
          .update(vendors)
          .set({
            boostStatus: "boosted",
            boostScore: Math.max(vendorRow.boostScore, 50),
            boostExpiresAt: new Date(baseMs + durationDays * 24 * 3600 * 1000),
            updatedAt: now,
          })
          .where(eq(vendors.id, vendorRow.id));
      }
    }

    const [approved] = await tx
      .update(paymentTransactions)
      .set({
        status: "succeeded",
        platformFeeEtb:
          payment.collector === "platform" ? payment.amountEtb : deductedCreditEtb,
        opsOverrideReason: isOpsOverride ? resolvedOverrideReason : null,
        verifiedById: input.callerId,
        verifiedAt: now,
        updatedAt: now,
      })
      .where(eq(paymentTransactions.id, payment.id))
      .returning();

    return {
      approved,
      deductedCreditEtb,
      alertInfo,
      confirmedName,
      customerId,
      bookingIdConfirmed,
      vendorInquiryIdConfirmed,
      topupRelisted,
    };
  });

  if (outcome.alertInfo?.alertEvent) {
    await dispatchCreditAlertNotifications({
      partnerType: outcome.alertInfo.partnerType,
      partnerId: outcome.alertInfo.partnerId,
      newBalanceEtb: outcome.alertInfo.balanceEtb,
      relistingFloorEtb: outcome.alertInfo.relistingFloorEtb,
      alertEvent: outcome.alertInfo.alertEvent,
    });
  }

  await logAuditEvent({
    actorId: input.callerId,
    action: isOpsOverride ? "payment.ops_override_approved" : "payment.verified",
    targetType: "payment_transaction",
    targetId: payment.id,
    metadata: {
      purpose: payment.purpose,
      amountEtb: payment.amountEtb,
      creditDeductedEtb: outcome.deductedCreditEtb,
      opsOverrideReason: isOpsOverride ? resolvedOverrideReason : null,
    },
  });

  if (outcome.bookingIdConfirmed && outcome.customerId) {
    await logAuditEvent({
      actorId: input.callerId,
      action: "booking.confirmed",
      targetType: "booking",
      targetId: outcome.bookingIdConfirmed,
      metadata: { viaPaymentId: payment.id, opsOverride: isOpsOverride },
    });

    await createNotification({
      accountId: outcome.customerId,
      kind: "booking",
      title: isOpsOverride
        ? "Addis Gathering Ops Verified Payment & Confirmed Booking"
        : "Payment Confirmed & Booking Locked",
      body: isOpsOverride
        ? `Your ETB ${payment.amountEtb.toLocaleString()} payment at ${outcome.confirmedName} was verified by Addis Gathering Ops. Reason: ${resolvedOverrideReason}.`
        : `Your ETB ${payment.amountEtb.toLocaleString()} payment at ${outcome.confirmedName} was confirmed paid.`,
      href: `/my-bookings/${outcome.bookingIdConfirmed}`,
    });

    notifyAccountViaTelegram(outcome.customerId, {
      title: "Deposit Verified & Booking Confirmed",
      body: isOpsOverride
        ? `Your ETB ${payment.amountEtb.toLocaleString()} payment at ${outcome.confirmedName} was verified by Addis Gathering Ops. Reason: ${resolvedOverrideReason}`
        : `Your ETB ${payment.amountEtb.toLocaleString()} payment at ${outcome.confirmedName} was verified.`,
      actionText: "View Booking",
      actionUrl: `${getBaseAppUrl()}/my-bookings/${outcome.bookingIdConfirmed}`,
    }).catch(() => {});
  }

  if (outcome.vendorInquiryIdConfirmed && outcome.customerId) {
    await createNotification({
      accountId: outcome.customerId,
      kind: "payment",
      title: isOpsOverride
        ? "Addis Gathering Ops Verified Vendor Payment"
        : "Vendor Payment Confirmed",
      body: isOpsOverride
        ? `Your ETB ${payment.amountEtb.toLocaleString()} payment to ${outcome.confirmedName} was verified by Addis Gathering Ops. Reason: ${resolvedOverrideReason}.`
        : `${outcome.confirmedName} confirmed receipt of ETB ${payment.amountEtb.toLocaleString()}.`,
      href: `/my-inquiries/${outcome.vendorInquiryIdConfirmed}`,
    });
  }

  if (payment.vendorInquiryId) {
    publishChatRealtimeEvent({
      type: "payment.updated",
      threadKind: "vendor",
      threadId: payment.vendorInquiryId,
      senderId: input.callerId,
      recipientAccountIds: outcome.customerId ? [outcome.customerId] : undefined,
    }).catch(() => {});
  }

  if (isOpsOverride && partnerOwnerAccountId) {
    const href =
      payment.partnerType === "venue"
        ? `/manager/venue?venueId=${payment.partnerId}&tab=settlements`
        : `/vendor/inquiries/${payment.vendorInquiryId ?? ""}`;

    await createNotification({
      accountId: partnerOwnerAccountId,
      kind: "payment",
      title: `Addis Gathering Ops verified payment for ${partnerName}`,
      body: `Ref ${payment.referenceCode} (ETB ${payment.amountEtb.toLocaleString()}) was marked Confirmed Paid by Addis Gathering Ops. Reason: ${resolvedOverrideReason}.`,
      href,
    });

    notifyAccountViaTelegram(partnerOwnerAccountId, {
      title: `Ops Verified Payment — ${partnerName}`,
      body: `Ref ${payment.referenceCode} (ETB ${payment.amountEtb.toLocaleString()}) marked Confirmed Paid by Ops. Reason: ${resolvedOverrideReason}`,
      actionText: "Open Dashboard",
      actionUrl: `${getBaseAppUrl()}${href}`,
    }).catch(() => {});
  }

  if (payment.purpose === "credit_topup" && payment.payerAccountId) {
    await createNotification({
      accountId: payment.payerAccountId,
      kind: "payment",
      title: outcome.topupRelisted
        ? "Credit Top-Up Approved & Listing Restored!"
        : "Credit Top-Up Approved",
      body: `ETB ${payment.amountEtb.toLocaleString()} has been added to your commission credit wallet.`,
      href:
        payment.partnerType === "venue"
          ? `/manager/venue?venueId=${payment.partnerId}&tab=settlements`
          : "/vendor/fee-statements",
    });
  }

  if (payment.purpose === "annual_subscription" && payment.payerAccountId) {
    await createNotification({
      accountId: payment.payerAccountId,
      kind: "payment",
      title: "Annual Subscription Activated",
      body: "Your annual subscription payment was verified and full workspace access is unlocked.",
      href:
        payment.partnerType === "venue"
          ? `/manager/venue?venueId=${payment.partnerId}`
          : "/vendor",
    });
  }

  publishDataChanged({
    domains: ["payments", "bookings", "inquiries", "credits", "notifications", "admin"],
    venueId:
      payment.venueId ?? (payment.partnerType === "venue" ? payment.partnerId ?? undefined : undefined),
    vendorId: payment.partnerType === "vendor" ? payment.partnerId ?? undefined : undefined,
    recipientAccountIds: [
      ...(payment.payerAccountId ? [payment.payerAccountId] : []),
      ...(outcome.customerId ? [outcome.customerId] : []),
    ],
    includeAdmins: true,
    includePublic: Boolean(outcome.bookingIdConfirmed || outcome.topupRelisted),
  }).catch(() => {});

  return outcome.approved;
}
