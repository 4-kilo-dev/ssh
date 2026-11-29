import crypto from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  bookings,
  commissionLedger,
  feeStatements,
  paymentTransactions,
  platformSettings,
  subscriptions,
  vendors,
  venuePayoutAccounts,
  venuePayouts,
  venues,
  type CommissionType,
  type PartnerType,
  type PaymentProvider,
  type PaymentPurpose,
  type PaymentTransaction,
} from "../../db/schema";
import { checkVenueAccess, isPlatformOpsRole, listVenuesForAccount } from "../venue-staff-service";
import { logAuditEvent } from "../audit-service";
import { notifyAccountViaTelegram, notifyVenueStaff } from "@/lib/telegram-bot";
import {
  ALLOWED_PROVIDERS,
  authorizePartnerBillingAccess,
  getBaseAppUrl,
  validatePositiveInt,
} from "./helpers";
import { getPlatformSettings } from "./settings";
import { computeBookingCommissionSplit, resolveVenueSettlementConfig } from "./commission";

export interface SubmitPaymentInput {
  callerId: string;
  purpose: PaymentPurpose;
  provider?: PaymentProvider;
  bookingId?: string | null;
  partnerType?: PartnerType | null;
  partnerId?: string | null;
  targetReferenceId?: string | null;
  amountEtb?: number;
  referenceCode?: string;
  receiptNote?: string;
}

export interface SubmitPaymentResult {
  payment: PaymentTransaction;
  checkoutSession?: {
    txRef: string;
    amountEtb: number;
    gatewayProvider: string;
    subaccountId: string;
    splitCommissionEtb: number;
    splitNetVenueEtb: number;
    webhookUrl: string;
  };
}

export async function submitPaymentTransaction(
  input: SubmitPaymentInput
): Promise<SubmitPaymentResult> {
  const db = getDb();
  const [caller] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, input.callerId))
    .limit(1);

  if (!caller) {
    throw new Error("Caller account not found");
  }

  const settings = await getPlatformSettings();

  if (input.purpose === "booking_deposit" || input.purpose === "booking_balance") {
    if (!input.bookingId) {
      throw new Error("bookingId is required for booking payments");
    }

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

    const config = await resolveVenueSettlementConfig(booking.venueId);
    const defaultAmount =
      input.purpose === "booking_deposit"
        ? Math.max(0, booking.depositRequiredEtb - booking.amountPaidEtb) ||
          booking.depositRequiredEtb ||
          booking.subtotalEtb
        : Math.max(0, booking.subtotalEtb - booking.amountPaidEtb) || booking.subtotalEtb;

    const amountEtb = validatePositiveInt(input.amountEtb ?? defaultAmount, "amountEtb");

    const ledgerRows = await db
      .select({
        commissionEtb: commissionLedger.commissionEtb,
        status: commissionLedger.status,
      })
      .from(commissionLedger)
      .where(eq(commissionLedger.bookingId, booking.id));

    const alreadyChargedCommissionEtb = ledgerRows
      .filter((r) => r.status !== "waived")
      .reduce((sum, r) => sum + r.commissionEtb, 0);

    const { platformFeeEtb, netVenueAmountEtb } = computeBookingCommissionSplit({
      amountEtb,
      bookingSubtotalEtb: booking.subtotalEtb,
      alreadyChargedCommissionEtb,
      commissionType: config.commissionType,
      commissionValue: config.commissionValue,
      commissionBasis: config.commissionBasis,
    });

    if (config.effectiveSettlementMode === "gateway_split") {
      if (!config.splitAccount) {
        throw new Error(
          "Venue does not have a verified split subaccount configured for gateway_split"
        );
      }

      const txRef = input.referenceCode?.trim() || `SPLIT-${crypto.randomUUID()}`;
      const [payment] = await db
        .insert(paymentTransactions)
        .values({
          payerAccountId: input.callerId,
          bookingId: booking.id,
          venueId: booking.venueId,
          partnerType: "venue",
          partnerId: booking.venueId,
          purpose: input.purpose,
          settlementMode: "gateway_split",
          collector: "gateway",
          provider: "gateway_split",
          amountEtb,
          platformFeeEtb,
          netVenueAmountEtb,
          gatewaySubaccountId: config.splitAccount.gatewaySubaccountId,
          referenceCode: txRef,
          receiptNote: input.receiptNote?.trim() || null,
          status: "pending_verification",
        })
        .returning();

      await logAuditEvent({
        actorId: input.callerId,
        action: "payment.split_intent_created",
        targetType: "payment_transaction",
        targetId: payment.id,
        metadata: {
          bookingId: booking.id,
          venueId: booking.venueId,
          amountEtb,
          platformFeeEtb,
          netVenueAmountEtb,
          subaccountId: config.splitAccount.gatewaySubaccountId,
        },
      });

      return {
        payment,
        checkoutSession: {
          txRef,
          amountEtb,
          gatewayProvider: config.splitAccount.gatewayProvider || "chapa",
          subaccountId: config.splitAccount.gatewaySubaccountId,
          splitCommissionEtb: platformFeeEtb,
          splitNetVenueEtb: netVenueAmountEtb,
          webhookUrl: "/api/payments/webhook",
        },
      };
    }

    if (config.effectiveSettlementMode === "direct_to_venue" && !config.hasVerifiedVenueAccount) {
      throw new Error(
        "Venue does not have a verified direct payout account configured for direct_to_venue payments"
      );
    }

    const provider = input.provider;
    if (!provider || !ALLOWED_PROVIDERS.has(provider) || provider === "gateway_split") {
      throw new Error("provider must be 'telebirr', 'cbe', or 'bank_transfer'");
    }

    const referenceCode = input.referenceCode?.trim();
    if (!referenceCode) {
      throw new Error("referenceCode is required to verify your Telebirr/CBE transfer");
    }

    const [payment] = await db
      .insert(paymentTransactions)
      .values({
        payerAccountId: input.callerId,
        bookingId: booking.id,
        venueId: booking.venueId,
        partnerType: "venue",
        partnerId: booking.venueId,
        purpose: input.purpose,
        settlementMode: config.effectiveSettlementMode,
        collector: config.collector,
        provider,
        amountEtb,
        platformFeeEtb,
        netVenueAmountEtb,
        referenceCode,
        receiptNote: input.receiptNote?.trim() || null,
        status: "pending_verification",
      })
      .returning();

    await logAuditEvent({
      actorId: input.callerId,
      action: "payment.submitted",
      targetType: "payment_transaction",
      targetId: payment.id,
      metadata: {
        purpose: payment.purpose,
        settlementMode: payment.settlementMode,
        collector: payment.collector,
        amountEtb,
        referenceCode,
      },
    });

    if (config.collector === "venue") {
      notifyVenueStaff(booking.venueId, {
        title: "Customer Submitted Deposit Reference",
        body: `Ref ${referenceCode} for ETB ${amountEtb.toLocaleString()} is waiting for your verification.`,
        actionText: "Review Payment",
        actionUrl: `${getBaseAppUrl()}/manager/venue?venueId=${booking.venueId}`,
      }).catch(() => {});
    }

    return { payment };
  }

  // Platform-collected B2B / Monetization payments (annual_subscription, fee_statement, premium_boost)
  const provider = input.provider;
  if (!provider || !ALLOWED_PROVIDERS.has(provider) || provider === "gateway_split") {
    throw new Error("provider must be 'telebirr', 'cbe', or 'bank_transfer'");
  }
  const referenceCode = input.referenceCode?.trim();
  if (!referenceCode) {
    throw new Error("referenceCode is required");
  }

  if (input.purpose === "annual_subscription") {
    if (!input.partnerType || !input.partnerId) {
      throw new Error("partnerType and partnerId are required for annual_subscription");
    }
    const allowed = await authorizePartnerBillingAccess(
      input.partnerType,
      input.partnerId,
      input.callerId
    );
    if (!allowed) {
      throw new Error("Forbidden: not authorized to submit subscription payment for this partner");
    }

    const defaultFee =
      input.partnerType === "venue"
        ? settings.annualVenueSubscriptionEtb
        : settings.annualVendorSubscriptionEtb;
    const amountEtb = validatePositiveInt(input.amountEtb ?? defaultFee, "amountEtb");

    const [payment] = await db
      .insert(paymentTransactions)
      .values({
        payerAccountId: input.callerId,
        venueId: input.partnerType === "venue" ? input.partnerId : null,
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        purpose: "annual_subscription",
        settlementMode: "platform_collected",
        collector: "platform",
        provider,
        amountEtb,
        platformFeeEtb: amountEtb,
        netVenueAmountEtb: 0,
        referenceCode,
        receiptNote: input.receiptNote?.trim() || null,
        status: "pending_verification",
      })
      .returning();

    await logAuditEvent({
      actorId: input.callerId,
      action: "payment.submitted",
      targetType: "payment_transaction",
      targetId: payment.id,
      metadata: {
        purpose: "annual_subscription",
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        amountEtb,
      },
    });

    return { payment };
  }

  if (input.purpose === "fee_statement") {
    if (!input.targetReferenceId) {
      throw new Error("targetReferenceId (fee statement id) is required");
    }
    const [statement] = await db
      .select()
      .from(feeStatements)
      .where(eq(feeStatements.id, input.targetReferenceId))
      .limit(1);

    if (!statement) {
      throw new Error("Fee statement not found");
    }
    if (statement.status !== "open" && statement.status !== "overdue") {
      throw new Error(`Fee statement cannot be paid in '${statement.status}' status`);
    }

    const allowed = await authorizePartnerBillingAccess(
      statement.partnerType,
      statement.partnerId,
      input.callerId
    );
    if (!allowed) {
      throw new Error("Forbidden: not authorized to pay this fee statement");
    }

    const remaining = Math.max(0, statement.totalAmountEtb - statement.paidAmountEtb);
    const amountEtb = validatePositiveInt(input.amountEtb ?? remaining, "amountEtb");

    const [payment] = await db
      .insert(paymentTransactions)
      .values({
        payerAccountId: input.callerId,
        venueId: statement.partnerType === "venue" ? statement.partnerId : null,
        partnerType: statement.partnerType,
        partnerId: statement.partnerId,
        purpose: "fee_statement",
        settlementMode: "platform_collected",
        collector: "platform",
        provider,
        amountEtb,
        platformFeeEtb: amountEtb,
        netVenueAmountEtb: 0,
        targetReferenceId: statement.id,
        referenceCode,
        receiptNote: input.receiptNote?.trim() || null,
        status: "pending_verification",
      })
      .returning();

    await logAuditEvent({
      actorId: input.callerId,
      action: "payment.submitted",
      targetType: "payment_transaction",
      targetId: payment.id,
      metadata: {
        purpose: "fee_statement",
        statementId: statement.id,
        amountEtb,
      },
    });

    return { payment };
  }

  if (input.purpose === "premium_boost") {
    if (!input.partnerType || !input.partnerId) {
      throw new Error("partnerType and partnerId are required for premium_boost");
    }
    const allowed = await authorizePartnerBillingAccess(
      input.partnerType,
      input.partnerId,
      input.callerId
    );
    if (!allowed) {
      throw new Error("Forbidden: not authorized to purchase boost for this partner");
    }

    const amountEtb = validatePositiveInt(
      input.amountEtb ?? settings.premiumBoostPriceEtb,
      "amountEtb"
    );

    const [payment] = await db
      .insert(paymentTransactions)
      .values({
        payerAccountId: input.callerId,
        venueId: input.partnerType === "venue" ? input.partnerId : null,
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        purpose: "premium_boost",
        settlementMode: "platform_collected",
        collector: "platform",
        provider,
        amountEtb,
        platformFeeEtb: amountEtb,
        netVenueAmountEtb: 0,
        referenceCode,
        receiptNote: input.receiptNote?.trim() || null,
        status: "pending_verification",
      })
      .returning();

    await logAuditEvent({
      actorId: input.callerId,
      action: "payment.submitted",
      targetType: "payment_transaction",
      targetId: payment.id,
      metadata: {
        purpose: "premium_boost",
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        amountEtb,
      },
    });

    return { payment };
  }

  throw new Error(`Unsupported payment purpose '${input.purpose}'`);
}

export interface VerifyPaymentInput {
  paymentId: string;
  callerId: string;
  action: "approve" | "reject";
  rejectionReason?: string;
}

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
  if (payment.collector === "gateway") {
    throw new Error("Gateway split payments must be settled via signed gateway webhook");
  }

  const [caller] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, input.callerId))
    .limit(1);
  if (!caller) {
    throw new Error("Caller account not found");
  }

  if (payment.collector === "platform") {
    if (!isPlatformOpsRole(caller.role)) {
      throw new Error(
        "Unauthorized: only Yabota operations or super_admin can verify platform-collected payments"
      );
    }
  } else if (payment.collector === "venue") {
    if (!payment.venueId) {
      throw new Error("Invalid venue-collected payment without venueId");
    }
    const access = await checkVenueAccess(payment.venueId, input.callerId, "manager");
    if (!access.authorized) {
      throw new Error(
        "Unauthorized: only venue managers or concierge staff can verify direct venue payments"
      );
    }
  }

  const now = new Date();

  if (input.action === "reject") {
    const [rejected] = await db
      .update(paymentTransactions)
      .set({
        status: "rejected",
        rejectionReason: input.rejectionReason?.trim() || "Rejected during verification",
        verifiedById: input.callerId,
        verifiedAt: now,
        updatedAt: now,
      })
      .where(eq(paymentTransactions.id, payment.id))
      .returning();

    await logAuditEvent({
      actorId: input.callerId,
      action: "payment.rejected",
      targetType: "payment_transaction",
      targetId: payment.id,
      metadata: {
        purpose: payment.purpose,
        amountEtb: payment.amountEtb,
        reason: rejected.rejectionReason,
      },
    });

    if (payment.payerAccountId) {
      notifyAccountViaTelegram(payment.payerAccountId, {
        title: "Payment Verification Failed",
        body: `Reference ${payment.referenceCode} (${payment.amountEtb.toLocaleString()} ETB) was rejected: ${rejected.rejectionReason}.`,
        actionText: "View Payments",
        actionUrl: `${getBaseAppUrl()}/my-payments`,
      }).catch(() => {});
    }

    return rejected;
  }

  const outcome = await db.transaction(async (tx) => {
    const [approved] = await tx
      .update(paymentTransactions)
      .set({
        status: "succeeded",
        verifiedById: input.callerId,
        verifiedAt: now,
        updatedAt: now,
      })
      .where(eq(paymentTransactions.id, payment.id))
      .returning();

    let bookingConfirmedVenueName: string | null = null;
    let bookingCustomerId: string | null = null;
    let bookingIdConfirmed: string | null = null;
    let createdPayoutId: string | null = null;

    if (
      (payment.purpose === "booking_deposit" || payment.purpose === "booking_balance") &&
      payment.bookingId
    ) {
      const [booking] = await tx
        .select()
        .from(bookings)
        .where(eq(bookings.id, payment.bookingId))
        .limit(1);

      if (!booking) {
        throw new Error("Booking not found");
      }

      const [venue] = await tx
        .select()
        .from(venues)
        .where(eq(venues.id, booking.venueId))
        .limit(1);

      const [settingsRow] = await tx
        .select()
        .from(platformSettings)
        .where(eq(platformSettings.id, "default"))
        .limit(1);

      const newAmountPaid = booking.amountPaidEtb + payment.amountEtb;
      const shouldConfirm =
        booking.status === "requested" &&
        (booking.depositRequiredEtb === 0 || newAmountPaid >= booking.depositRequiredEtb);

      await tx
        .update(bookings)
        .set({
          amountPaidEtb: newAmountPaid,
          settlementModeSnapshot: booking.settlementModeSnapshot ?? payment.settlementMode,
          status: shouldConfirm ? "confirmed" : booking.status,
          updatedAt: now,
        })
        .where(eq(bookings.id, booking.id));

      if (shouldConfirm && venue) {
        bookingConfirmedVenueName = venue.name;
        bookingCustomerId = booking.customerId;
        bookingIdConfirmed = booking.id;
      }

      const effCommissionType: CommissionType =
        venue?.commissionTypeOverride ?? settingsRow?.defaultCommissionType ?? "percentage";
      const effCommissionValue: number =
        venue?.commissionValueOverride ?? settingsRow?.defaultCommissionValue ?? 5;

      if (payment.settlementMode === "platform_collected") {
        await tx.insert(commissionLedger).values({
          venueId: booking.venueId,
          bookingId: booking.id,
          paymentTransactionId: payment.id,
          grossBaseEtb: payment.amountEtb,
          commissionType: effCommissionType,
          commissionValue: effCommissionValue,
          commissionEtb: payment.platformFeeEtb,
          collectionMethod: "withheld_from_payout",
          status: "settled",
        });

        const venueAccts = await tx
          .select()
          .from(venuePayoutAccounts)
          .where(eq(venuePayoutAccounts.venueId, booking.venueId))
          .orderBy(
            desc(venuePayoutAccounts.isPrimary),
            desc(venuePayoutAccounts.verified),
            desc(venuePayoutAccounts.createdAt)
          );

        const preferredAccount = venueAccts[0] ?? null;
        const [payout] = await tx
          .insert(venuePayouts)
          .values({
            venueId: booking.venueId,
            bookingId: booking.id,
            paymentTransactionId: payment.id,
            payoutAccountId: preferredAccount?.id ?? null,
            grossCollectedEtb: payment.amountEtb,
            commissionWithheldEtb: payment.platformFeeEtb,
            netPayoutEtb: payment.netVenueAmountEtb,
            status: "pending_payout",
            transferProvider: preferredAccount?.provider ?? null,
          })
          .returning();

        createdPayoutId = payout.id;
      } else if (payment.settlementMode === "direct_to_venue" && payment.platformFeeEtb > 0) {
        await tx.insert(commissionLedger).values({
          venueId: booking.venueId,
          bookingId: booking.id,
          paymentTransactionId: payment.id,
          grossBaseEtb: payment.amountEtb,
          commissionType: effCommissionType,
          commissionValue: effCommissionValue,
          commissionEtb: payment.platformFeeEtb,
          collectionMethod: "invoiced_to_venue",
          status: "unbilled",
        });
      }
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
        .limit(1);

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
    } else if (payment.purpose === "fee_statement" && payment.targetReferenceId) {
      const [statement] = await tx
        .select()
        .from(feeStatements)
        .where(eq(feeStatements.id, payment.targetReferenceId))
        .limit(1);

      if (!statement) {
        throw new Error("Referenced fee statement not found");
      }

      const newPaid = statement.paidAmountEtb + payment.amountEtb;
      const newStatus = newPaid >= statement.totalAmountEtb ? "paid" : statement.status;

      await tx
        .update(feeStatements)
        .set({
          paidAmountEtb: newPaid,
          status: newStatus,
          paymentTransactionId: payment.id,
          updatedAt: now,
        })
        .where(eq(feeStatements.id, statement.id));

      if (newStatus === "paid") {
        await tx
          .update(commissionLedger)
          .set({ status: "settled", updatedAt: now })
          .where(eq(commissionLedger.statementId, statement.id));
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
          .limit(1);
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
          .limit(1);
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

    return {
      approved,
      bookingConfirmedVenueName,
      bookingCustomerId,
      bookingIdConfirmed,
      createdPayoutId,
    };
  });

  await logAuditEvent({
    actorId: input.callerId,
    action: "payment.verified",
    targetType: "payment_transaction",
    targetId: payment.id,
    metadata: {
      purpose: payment.purpose,
      settlementMode: payment.settlementMode,
      amountEtb: payment.amountEtb,
      platformFeeEtb: payment.platformFeeEtb,
      netVenueAmountEtb: payment.netVenueAmountEtb,
      createdPayoutId: outcome.createdPayoutId,
    },
  });

  if (outcome.bookingIdConfirmed && outcome.bookingCustomerId && outcome.bookingConfirmedVenueName) {
    await logAuditEvent({
      actorId: input.callerId,
      action: "booking.confirmed",
      targetType: "booking",
      targetId: outcome.bookingIdConfirmed,
      metadata: { viaPaymentId: payment.id },
    });

    notifyAccountViaTelegram(outcome.bookingCustomerId, {
      title: "Deposit Verified & Booking Confirmed",
      body: `Your ETB ${payment.amountEtb.toLocaleString()} payment at ${outcome.bookingConfirmedVenueName} was verified.`,
      actionText: "View Booking",
      actionUrl: `${getBaseAppUrl()}/my-bookings/${outcome.bookingIdConfirmed}`,
    }).catch(() => {});
  }

  return outcome.approved;
}

export async function listPaymentsForCaller(
  callerId: string,
  filters?: { status?: string; purpose?: string; venueId?: string }
) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller) {
    throw new Error("Caller account not found");
  }

  const conditions = [];
  if (filters?.status) {
    conditions.push(eq(paymentTransactions.status, filters.status as any));
  }
  if (filters?.purpose) {
    conditions.push(eq(paymentTransactions.purpose, filters.purpose as any));
  }
  if (filters?.venueId) {
    conditions.push(eq(paymentTransactions.venueId, filters.venueId));
  }

  let rows: PaymentTransaction[];

  if (caller.role === "super_admin") {
    rows = await db
      .select()
      .from(paymentTransactions)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(200);
  } else if (caller.role === "ops_admin") {
    const conciergeVenues = await db
      .select({ id: venues.id })
      .from(venues)
      .where(eq(venues.managementMode, "concierge_managed"));
    const conciergeIds = new Set(conciergeVenues.map((v) => v.id));

    const allRows = await db
      .select()
      .from(paymentTransactions)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(200);

    rows = allRows.filter(
      (r) =>
        r.collector === "platform" ||
        r.payerAccountId === callerId ||
        (r.venueId && conciergeIds.has(r.venueId))
    );
  } else if (caller.role === "venue_manager") {
    const managed = await listVenuesForAccount(callerId);
    const managedIds = new Set(managed.map((v) => v.id));
    const allRows = await db
      .select()
      .from(paymentTransactions)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(200);
    rows = allRows.filter(
      (r) => r.payerAccountId === callerId || (r.venueId && managedIds.has(r.venueId))
    );
  } else if (caller.role === "vendor") {
    const ownedVendors = await db
      .select({ id: vendors.id })
      .from(vendors)
      .where(eq(vendors.ownerId, callerId));
    const vendorIds = new Set(ownedVendors.map((v) => v.id));
    const allRows = await db
      .select()
      .from(paymentTransactions)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(200);
    rows = allRows.filter(
      (r) =>
        r.payerAccountId === callerId ||
        (r.partnerType === "vendor" && r.partnerId && vendorIds.has(r.partnerId))
    );
  } else {
    rows = await db
      .select()
      .from(paymentTransactions)
      .where(and(eq(paymentTransactions.payerAccountId, callerId), ...conditions))
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(200);
  }

  if (rows.length === 0) return [];

  const venueIds = [...new Set(rows.map((r) => r.venueId).filter((x): x is string => Boolean(x)))];
  const payerIds = [
    ...new Set(rows.map((r) => r.payerAccountId).filter((x): x is string => Boolean(x))),
  ];

  const [venueRows, payerRows] = await Promise.all([
    venueIds.length
      ? db.select({ id: venues.id, name: venues.name }).from(venues).where(inArray(venues.id, venueIds))
      : Promise.resolve([]),
    payerIds.length
      ? db
          .select({ id: accounts.id, name: accounts.name, phone: accounts.phone })
          .from(accounts)
          .where(inArray(accounts.id, payerIds))
      : Promise.resolve([]),
  ]);

  const venueMap = new Map(venueRows.map((v) => [v.id, v.name]));
  const payerMap = new Map(payerRows.map((p) => [p.id, p]));

  return rows.map((r) => ({
    ...r,
    venueName: r.venueId ? venueMap.get(r.venueId) ?? null : null,
    payerName: r.payerAccountId ? payerMap.get(r.payerAccountId)?.name ?? null : null,
    payerPhone: r.payerAccountId ? payerMap.get(r.payerAccountId)?.phone ?? null : null,
  }));
}
