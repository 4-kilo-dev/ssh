import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  bookingHalls,
  bookings,
  partnerCreditWallets,
  partnerReceivingAccounts,
  paymentTransactions,
  platformSettings,
  slotClaims,
  subscriptions,
  vendorInquiries,
  vendors,
  venues,
  type PartnerReceivingAccount,
  type PartnerType,
  type PaymentProvider,
  type PaymentPurpose,
  type PaymentTransaction,
} from "../../db/schema";
import { logAuditEvent } from "../audit-service";
import { releaseExpiredCheckoutHolds } from "../booking-service";
import {
  applyCreditTopupInTx,
  deductCreditForConfirmedDeal,
  dispatchCreditAlertNotifications,
  ensurePartnerCreditWallet,
  resolvePartnerMonetizationConfig,
} from "../credit-service";
import { createNotification } from "../notification-service";
import { publishChatRealtimeEvent, publishDataChanged } from "../../realtime/notify";
import { listPartnerReceivingAccounts } from "../receiving-account-service";
import { assertPartnerSubscriptionUnlocked } from "../subscription-guard";
import { checkVenueAccess, isPlatformOpsRole, listVenuesForAccount } from "../venue-staff-service";
import {
  ALLOWED_PROVIDERS,
  authorizePartnerBillingAccess,
  getBaseAppUrl,
  validatePositiveInt,
} from "./helpers";
import { getPlatformSettings } from "./settings";
import { normalizeOwnedReceiptUrl } from "../../storage/receipt-url";
import { notifyAccountViaTelegram, notifyVenueStaff } from "@/lib/telegram-bot";
import { randomUUID } from "node:crypto";

function normalizeSubmittedReference(referenceCode?: string, receiptImageUrl?: string | null): string {
  if (!receiptImageUrl?.trim()) {
    throw new Error("A receipt screenshot is required to report your transfer");
  }
  return referenceCode?.trim() || `RECEIPT-${randomUUID().slice(0, 12).toUpperCase()}`;
}

export interface SubmitPaymentInput {
  callerId: string;
  purpose: PaymentPurpose;
  provider?: PaymentProvider;
  bookingId?: string | null;
  vendorInquiryId?: string | null;
  receivingAccountId?: string | null;
  partnerType?: PartnerType | null;
  partnerId?: string | null;
  targetReferenceId?: string | null;
  agreedTotalEtb?: number;
  amountEtb?: number;
  referenceCode?: string;
  receiptImageUrl?: string | null;
  receiptNote?: string;
}

export interface SubmitPaymentResult {
  payment: PaymentTransaction;
}

async function resolveReceivingAccountForPayment(
  partnerType: PartnerType,
  partnerId: string,
  requestedAccountId?: string | null
): Promise<{
  account: PartnerReceivingAccount;
  persistedReceivingAccountId: string | null;
}> {
  const accountsList = await listPartnerReceivingAccounts(partnerType, partnerId, false);
  if (accountsList.length === 0) {
    throw new Error(
      `This ${partnerType} has not configured a receiving bank or Telebirr account yet`
    );
  }

  let selected = requestedAccountId
    ? accountsList.find((a) => a.id === requestedAccountId)
    : accountsList.find((a) => a.isPrimary) ?? accountsList[0];

  if (!selected) {
    throw new Error("Selected receiving account not found or inactive for this partner");
  }

  const db = getDb();
  const [existsInNewTable] = await db
    .select({ id: partnerReceivingAccounts.id })
    .from(partnerReceivingAccounts)
    .where(eq(partnerReceivingAccounts.id, selected.id))
    .limit(1);

  return {
    account: selected,
    persistedReceivingAccountId: existsInNewTable ? existsInNewTable.id : null,
  };
}

export async function submitPaymentTransaction(
  input: SubmitPaymentInput
): Promise<SubmitPaymentResult> {
  const receiptImageUrl = normalizeOwnedReceiptUrl(input.receiptImageUrl, input.callerId);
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
  const now = new Date();
  const verificationDueAt = new Date(
    now.getTime() + (settings.paymentVerificationSlaHours ?? 24) * 3600_000
  );

  // 1. Customer direct payment for a Venue Booking
  if (input.purpose === "booking_deposit" || input.purpose === "booking_balance") {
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

  // 2. Customer direct payment for a Vendor Deal
  if (input.purpose === "vendor_deal_payment") {
    const inquiryId = input.vendorInquiryId ?? input.targetReferenceId;
    if (!inquiryId) {
      throw new Error("vendorInquiryId is required for vendor deal payments");
    }

    const [inquiry] = await db
      .select()
      .from(vendorInquiries)
      .where(eq(vendorInquiries.id, inquiryId))
      .limit(1);
    if (!inquiry) {
      throw new Error("Vendor inquiry not found");
    }
    if (inquiry.status === "declined") {
      throw new Error("Cannot submit payment for a declined vendor inquiry");
    }

    const [vendor] = await db
      .select()
      .from(vendors)
      .where(eq(vendors.id, inquiry.vendorId))
      .limit(1);
    if (!vendor) throw new Error("Vendor not found");

    if (inquiry.customerId !== input.callerId && vendor.ownerId !== input.callerId) {
      throw new Error("Forbidden: not authorized to submit payment for this vendor inquiry");
    }

    const { account: recvAcct, persistedReceivingAccountId } =
      await resolveReceivingAccountForPayment("vendor", vendor.id, input.receivingAccountId);

    const provider = (input.provider ?? recvAcct.provider) as PaymentProvider;
    if (!provider || !ALLOWED_PROVIDERS.has(provider) || provider === "gateway_split") {
      throw new Error("Unsupported payment transfer method");
    }

    const referenceCode = normalizeSubmittedReference(input.referenceCode, receiptImageUrl);

    const monetization = await resolvePartnerMonetizationConfig("vendor", vendor.id);
    const referencePriceEtb = Math.max(
      inquiry.quotedTotalEtb ?? 0,
      vendor.startingPriceEtb ?? 0
    );
    const minAgreedTotalEtb =
      referencePriceEtb > 0
        ? Math.ceil((referencePriceEtb * monetization.minPriceFloorPct) / 100)
        : 1;

    const fallbackAgreed =
      inquiry.agreedTotalEtb > 0
        ? inquiry.agreedTotalEtb
        : inquiry.quotedTotalEtb ?? vendor.startingPriceEtb ?? input.amountEtb;

    const agreedTotalEtb = validatePositiveInt(
      input.agreedTotalEtb ?? fallbackAgreed,
      "agreedTotalEtb"
    );

    if (referencePriceEtb > 0 && agreedTotalEtb < minAgreedTotalEtb) {
      throw new Error(
        `Total agreed price (ETB ${agreedTotalEtb.toLocaleString()}) cannot be below ${monetization.minPriceFloorPct}% of the vendor's listed starting/quoted price (minimum ETB ${minAgreedTotalEtb.toLocaleString()}).`
      );
    }

    const defaultAmount =
      inquiry.quotedDepositEtb && inquiry.amountPaidEtb === 0
        ? inquiry.quotedDepositEtb
        : Math.max(1, agreedTotalEtb - inquiry.amountPaidEtb);

    const amountEtb = validatePositiveInt(input.amountEtb ?? defaultAmount, "amountEtb");

    if (inquiry.amountPaidEtb + amountEtb > agreedTotalEtb) {
      throw new Error(
        `Amount sent plus previous payments (ETB ${(inquiry.amountPaidEtb + amountEtb).toLocaleString()}) exceeds Total Agreed Price (ETB ${agreedTotalEtb.toLocaleString()}).`
      );
    }

    const payment = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(paymentTransactions)
        .values({
          payerAccountId: input.callerId,
          vendorInquiryId: inquiry.id,
          partnerType: "vendor",
          partnerId: vendor.id,
          receivingAccountId: persistedReceivingAccountId,
          receivingAccountSnapshot: {
            provider: recvAcct.provider,
            bankName: recvAcct.bankName,
            accountHolderName: recvAcct.accountHolderName,
            accountNumber: recvAcct.accountNumber,
          },
          purpose: "vendor_deal_payment",
          settlementMode: "direct_to_venue",
          collector: "vendor",
          provider,
          agreedTotalEtb,
          amountEtb,
          platformFeeEtb: 0,
          netVenueAmountEtb: amountEtb,
          targetReferenceId: inquiry.id,
          referenceCode,
          receiptImageUrl: receiptImageUrl,
          receiptNote: input.receiptNote?.trim() || null,
          verificationDueAt,
          status: "pending_verification",
        })
        .returning();

      // agreedTotalEtb stays on the payment row until the vendor verifies it.
      await tx
        .update(vendorInquiries)
        .set({
          checkoutHoldExpiresAt: null,
          updatedAt: now,
        })
        .where(eq(vendorInquiries.id, inquiry.id));

      return created;
    });

    await logAuditEvent({
      actorId: input.callerId,
      action: "payment.submitted",
      targetType: "payment_transaction",
      targetId: payment.id,
      metadata: {
        purpose: "vendor_deal_payment",
        vendorInquiryId: inquiry.id,
        vendorId: vendor.id,
        agreedTotalEtb,
        amountEtb,
        referenceCode,
      },
    });

    await createNotification({
      accountId: vendor.ownerId,
      kind: "payment",
      title: "Customer reported payment — confirm received",
      body: `Ref ${referenceCode} for ETB ${amountEtb.toLocaleString()} (Agreed Total: ETB ${agreedTotalEtb.toLocaleString()}). Click Confirm Paid once funds clear.`,
      href: `/vendor/inquiries/${inquiry.id}`,
    });

    notifyAccountViaTelegram(vendor.ownerId, {
      title: "Customer Reported Payment",
      body: `Ref ${referenceCode} for ETB ${amountEtb.toLocaleString()} on ${vendor.name}. Review & Confirm Paid within 24h.`,
      actionText: "Review Payment",
      actionUrl: `${getBaseAppUrl()}/vendor/inquiries/${inquiry.id}`,
    }).catch(() => {});

    publishDataChanged({
      domains: ["payments", "inquiries", "notifications", "admin"],
      vendorId: vendor.id,
      recipientAccountIds: [input.callerId, vendor.ownerId],
      includeAdmins: true,
    }).catch(() => {});

    return { payment };
  }

  // 3. Partner-to-Platform B2B payments (credit_topup, annual_subscription, premium_boost)
  const provider = input.provider;
  if (!provider || !ALLOWED_PROVIDERS.has(provider) || provider === "gateway_split") {
    throw new Error("provider must be a valid Ethiopian bank or Telebirr method");
  }
  const referenceCode = normalizeSubmittedReference(input.referenceCode, receiptImageUrl);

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
        receiptImageUrl: receiptImageUrl,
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

    publishDataChanged({
      domains: ["payments", "admin"],
      venueId: input.partnerType === "venue" ? input.partnerId : undefined,
      vendorId: input.partnerType === "vendor" ? input.partnerId : undefined,
      recipientAccountIds: [input.callerId],
      includeAdmins: true,
    }).catch(() => {});

    return { payment };
  }

  if (input.purpose === "credit_topup") {
    if (!input.partnerType || !input.partnerId) {
      throw new Error("partnerType and partnerId are required for credit_topup");
    }
    const allowed = await authorizePartnerBillingAccess(
      input.partnerType,
      input.partnerId,
      input.callerId
    );
    if (!allowed) {
      throw new Error("Forbidden: not authorized to submit credit top-up for this partner");
    }

    await assertPartnerSubscriptionUnlocked(input.partnerType, input.partnerId, caller.role);

    const wallet = await ensurePartnerCreditWallet(input.partnerType, input.partnerId, false);
    const shortfall = Math.max(0, settings.relistingFloorEtb - wallet.balanceEtb);
    const minRequired = wallet.isCreditListed
      ? settings.minCreditTopupEtb
      : Math.max(settings.minCreditTopupEtb, shortfall);

    const amountEtb = validatePositiveInt(input.amountEtb ?? minRequired, "amountEtb");
    if (!isPlatformOpsRole(caller.role) && amountEtb < minRequired) {
      throw new Error(
        wallet.isCreditListed
          ? `Minimum credit top-up is ETB ${minRequired.toLocaleString()}.`
          : shortfall >= settings.minCreditTopupEtb
            ? `Your listing is paused at ETB ${wallet.balanceEtb.toLocaleString()}. Top up at least ETB ${minRequired.toLocaleString()} to reach the ETB ${settings.relistingFloorEtb.toLocaleString()} relisting floor.`
            : `Your listing is paused at ETB ${wallet.balanceEtb.toLocaleString()} (relisting floor ETB ${settings.relistingFloorEtb.toLocaleString()}). Minimum credit top-up is ETB ${minRequired.toLocaleString()}.`
      );
    }

    const [payment] = await db
      .insert(paymentTransactions)
      .values({
        payerAccountId: input.callerId,
        venueId: input.partnerType === "venue" ? input.partnerId : null,
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        purpose: "credit_topup",
        settlementMode: "platform_collected",
        collector: "platform",
        provider,
        amountEtb,
        platformFeeEtb: amountEtb,
        netVenueAmountEtb: 0,
        referenceCode,
        receiptImageUrl: receiptImageUrl,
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
        purpose: "credit_topup",
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        amountEtb,
      },
    });

    publishDataChanged({
      domains: ["payments", "credits", "admin"],
      venueId: input.partnerType === "venue" ? input.partnerId : undefined,
      vendorId: input.partnerType === "vendor" ? input.partnerId : undefined,
      recipientAccountIds: [input.callerId],
      includeAdmins: true,
    }).catch(() => {});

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

    await assertPartnerSubscriptionUnlocked(input.partnerType, input.partnerId, caller.role);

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
        receiptImageUrl: receiptImageUrl,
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

    publishDataChanged({
      domains: ["payments", "admin"],
      venueId: input.partnerType === "venue" ? input.partnerId : undefined,
      vendorId: input.partnerType === "vendor" ? input.partnerId : undefined,
      recipientAccountIds: [input.callerId],
      includeAdmins: true,
    }).catch(() => {});

    return { payment };
  }

  throw new Error(
    `Payment purpose '${input.purpose}' has been retired under the unified prepaid credit model.`
  );
}

export interface VerifyPaymentInput {
  paymentId: string;
  callerId: string;
  action: "approve" | "reject";
  rejectionReason?: string;
  overrideReason?: string;
}

/**
 * Row-locks a payment inside a verification transaction and re-checks that it is
 * still pending. Concurrent approve/reject calls serialize on this lock, so only
 * the first one applies its side effects; later callers see the committed status.
 */
async function lockPendingPaymentInTx(
  tx: Pick<ReturnType<typeof getDb>, "select">,
  paymentId: string
): Promise<void> {
  const [locked] = await tx
    .select({ status: paymentTransactions.status })
    .from(paymentTransactions)
    .where(eq(paymentTransactions.id, paymentId))
    .limit(1)
    .for("update");
  if (!locked) {
    throw new Error("Payment transaction not found");
  }
  if (locked.status !== "pending_verification") {
    throw new Error(`Payment has already been processed (${locked.status})`);
  }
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
        "Unauthorized: only Yabota operations or super_admin can verify platform-collected payments"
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

    const rejected = await db.transaction(async (tx) => {
      await lockPendingPaymentInTx(tx, payment.id);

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

      // Release unpaid venue slot hold if booking is still 'requested' and has no other active/succeeded payment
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
        }
      }

      return row;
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

    if (payment.payerAccountId) {
      await createNotification({
        accountId: payment.payerAccountId,
        kind: "payment",
        title: isOpsOverride
          ? "Yabota Ops updated your payment status (Rejected)"
          : "Payment Verification Failed",
        body: `Ref ${payment.referenceCode} (${payment.amountEtb.toLocaleString()} ETB) was rejected. Reason: ${reasonText}.`,
        href: "/my-payments",
      });
      notifyAccountViaTelegram(payment.payerAccountId, {
        title: "Payment Verification Failed",
        body: `Reference ${payment.referenceCode} (${payment.amountEtb.toLocaleString()} ETB) was rejected: ${reasonText}.`,
        actionText: "View Payments",
        actionUrl: `${getBaseAppUrl()}/my-payments`,
      }).catch(() => {});
    }

    if (isOpsOverride && partnerOwnerAccountId) {
      await createNotification({
        accountId: partnerOwnerAccountId,
        kind: "payment",
        title: `Yabota Ops updated ${partnerName} payment status (Rejected)`,
        body: `Payment ref ${payment.referenceCode} (ETB ${payment.amountEtb.toLocaleString()}) was rejected by Operations. Reason: ${resolvedOverrideReason}.`,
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
      const newAgreedTotal = Math.max(
        booking.agreedTotalEtb,
        payment.agreedTotalEtb ?? 0,
        booking.subtotalEtb,
        newAmountPaid
      );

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
      if (ded.alertEvent) {
        alertInfo = {
          partnerType: "venue",
          partnerId: booking.venueId,
          balanceEtb: ded.wallet.balanceEtb,
          relistingFloorEtb: ded.relistingFloorEtb,
          alertEvent: ded.alertEvent,
        };
      }

      await tx
        .update(bookings)
        .set({
          amountPaidEtb: newAmountPaid,
          agreedTotalEtb: newAgreedTotal,
          commissionedAmountEtb: ded.newCommissionedEtb,
          settlementModeSnapshot: "direct_to_venue",
          status: "confirmed",
          holdStage: "confirmed",
          checkoutHoldExpiresAt: null,
          verificationEscalatesAt: null,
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
      const newAgreedTotal = Math.max(
        inquiry.agreedTotalEtb,
        payment.agreedTotalEtb ?? 0,
        newAmountPaid
      );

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
      if (ded.alertEvent) {
        alertInfo = {
          partnerType: "vendor",
          partnerId: inquiry.vendorId,
          balanceEtb: ded.wallet.balanceEtb,
          relistingFloorEtb: ded.relistingFloorEtb,
          alertEvent: ded.alertEvent,
        };
      }

      await tx
        .update(vendorInquiries)
        .set({
          status: "confirmed",
          amountPaidEtb: newAmountPaid,
          agreedTotalEtb: newAgreedTotal,
          commissionedAmountEtb: ded.newCommissionedEtb,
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
        ? "Yabota Ops Verified Payment & Confirmed Booking"
        : "Payment Confirmed & Booking Locked",
      body: isOpsOverride
        ? `Your ETB ${payment.amountEtb.toLocaleString()} payment at ${outcome.confirmedName} was verified by Yabota Ops. Reason: ${resolvedOverrideReason}.`
        : `Your ETB ${payment.amountEtb.toLocaleString()} payment at ${outcome.confirmedName} was confirmed paid.`,
      href: `/my-bookings/${outcome.bookingIdConfirmed}`,
    });

    notifyAccountViaTelegram(outcome.customerId, {
      title: "Deposit Verified & Booking Confirmed",
      body: isOpsOverride
        ? `Your ETB ${payment.amountEtb.toLocaleString()} payment at ${outcome.confirmedName} was verified by Yabota Ops. Reason: ${resolvedOverrideReason}`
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
        ? "Yabota Ops Verified Vendor Payment"
        : "Vendor Payment Confirmed",
      body: isOpsOverride
        ? `Your ETB ${payment.amountEtb.toLocaleString()} payment to ${outcome.confirmedName} was verified by Yabota Ops. Reason: ${resolvedOverrideReason}.`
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
      title: `Yabota Ops verified payment for ${partnerName}`,
      body: `Ref ${payment.referenceCode} (ETB ${payment.amountEtb.toLocaleString()}) was marked Confirmed Paid by Yabota Ops. Reason: ${resolvedOverrideReason}.`,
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
      title: outcome.topupRelisted ? "Credit Top-Up Approved & Listing Restored!" : "Credit Top-Up Approved",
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
    venueId: payment.venueId ?? (payment.partnerType === "venue" ? payment.partnerId ?? undefined : undefined),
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

export async function disputePaymentTransaction(input: {
  paymentId: string;
  callerId: string;
  reason: string;
}): Promise<PaymentTransaction> {
  const db = getDb();
  const [payment] = await db
    .select()
    .from(paymentTransactions)
    .where(eq(paymentTransactions.id, input.paymentId))
    .limit(1);

  if (!payment) {
    throw new Error("Payment transaction not found");
  }
  if (payment.payerAccountId !== input.callerId) {
    throw new Error("Forbidden: only the customer who submitted this payment can dispute it");
  }
  if (payment.status !== "pending_verification" && payment.status !== "rejected") {
    throw new Error(`Cannot dispute a payment in '${payment.status}' status`);
  }

  const reason = input.reason?.trim();
  if (!reason) {
    throw new Error("A dispute explanation is required");
  }

  const now = new Date();
  const [updated] = await db
    .update(paymentTransactions)
    .set({
      disputedAt: now,
      disputeReason: reason,
      updatedAt: now,
    })
    .where(eq(paymentTransactions.id, payment.id))
    .returning();

  await logAuditEvent({
    actorId: input.callerId,
    action: "payment.disputed",
    targetType: "payment_transaction",
    targetId: payment.id,
    metadata: { reason, amountEtb: payment.amountEtb, referenceCode: payment.referenceCode },
  });

  const opsUsers = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(inArray(accounts.role, ["ops_admin", "super_admin"]));

  for (const ops of opsUsers) {
    await createNotification({
      accountId: ops.id,
      kind: "payment",
      title: "Customer Payment Dispute Escalated",
      body: `Ref ${payment.referenceCode} (ETB ${payment.amountEtb.toLocaleString()}) disputed: ${reason}`,
      href: "/admin?tab=settlements",
    });
  }

  publishDataChanged({
    domains: ["payments", "notifications", "admin"],
    venueId: payment.venueId ?? (payment.partnerType === "venue" ? payment.partnerId ?? undefined : undefined),
    vendorId: payment.partnerType === "vendor" ? payment.partnerId ?? undefined : undefined,
    recipientAccountIds: payment.payerAccountId ? [payment.payerAccountId] : undefined,
    includeAdmins: true,
  }).catch(() => {});

  return updated;
}

export async function listPaymentsForCaller(
  callerId: string,
  filters?: { status?: string; purpose?: string; venueId?: string; escalatedOnly?: boolean }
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

  const nowMs = Date.now();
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

    rows = allRows.filter((r) => {
      const isEscalated =
        Boolean(r.disputedAt) ||
        (r.status === "pending_verification" &&
          r.verificationDueAt !== null &&
          r.verificationDueAt.getTime() <= nowMs);
      return (
        r.collector === "platform" ||
        r.payerAccountId === callerId ||
        isEscalated ||
        (r.venueId && conciergeIds.has(r.venueId))
      );
    });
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

  if (filters?.escalatedOnly) {
    rows = rows.filter(
      (r) =>
        Boolean(r.disputedAt) ||
        (r.status === "pending_verification" &&
          r.verificationDueAt !== null &&
          r.verificationDueAt.getTime() <= nowMs)
    );
  }

  if (rows.length === 0) return [];

  const venueIds = [...new Set(rows.map((r) => r.venueId).filter((x): x is string => Boolean(x)))];
  const vendorIds = [
    ...new Set(
      rows
        .filter((r) => r.partnerType === "vendor" && r.partnerId)
        .map((r) => r.partnerId as string)
    ),
  ];
  const payerIds = [
    ...new Set(rows.map((r) => r.payerAccountId).filter((x): x is string => Boolean(x))),
  ];

  const [venueRows, vendorRows, payerRows] = await Promise.all([
    venueIds.length
      ? db.select({ id: venues.id, name: venues.name }).from(venues).where(inArray(venues.id, venueIds))
      : Promise.resolve([]),
    vendorIds.length
      ? db.select({ id: vendors.id, name: vendors.name }).from(vendors).where(inArray(vendors.id, vendorIds))
      : Promise.resolve([]),
    payerIds.length
      ? db
          .select({ id: accounts.id, name: accounts.name, phone: accounts.phone })
          .from(accounts)
          .where(inArray(accounts.id, payerIds))
      : Promise.resolve([]),
  ]);

  const venueMap = new Map(venueRows.map((v) => [v.id, v.name]));
  const vendorMap = new Map(vendorRows.map((v) => [v.id, v.name]));
  const payerMap = new Map(payerRows.map((p) => [p.id, p]));

  return rows.map((r) => {
    const isOverdue =
      r.status === "pending_verification" &&
      r.verificationDueAt !== null &&
      r.verificationDueAt.getTime() <= nowMs;
    const isEscalated = Boolean(r.disputedAt) || isOverdue;
    const partnerName =
      r.venueId
        ? venueMap.get(r.venueId) ?? null
        : r.partnerType === "vendor" && r.partnerId
        ? vendorMap.get(r.partnerId) ?? null
        : null;
    return {
      ...r,
      venueName: r.venueId ? venueMap.get(r.venueId) ?? null : null,
      partnerName,
      payerName: r.payerAccountId ? payerMap.get(r.payerAccountId)?.name ?? null : null,
      payerPhone: r.payerAccountId ? payerMap.get(r.payerAccountId)?.phone ?? null : null,
      isOverdue,
      isEscalated,
    };
  });
}
