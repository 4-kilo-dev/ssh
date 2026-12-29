import { and, desc, eq, isNotNull } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  bookings,
  inquiryMessages,
  paymentTransactions,
  vendorInquiries,
  vendors,
  venues,
  type CommissionBasis,
  type CommissionType,
  type PartnerReceivingAccount,
  type PaymentCollector,
  type SettlementMode,
} from "../../db/schema";
import { resolvePartnerMonetizationConfig } from "../credit-service";
import { listPartnerReceivingAccounts } from "../receiving-account-service";
import { checkVenueAccess, isPlatformOpsRole } from "../venue-staff-service";
import { getPlatformSettings } from "./settings";

export interface ResolvedVenueSettlementConfig {
  venueId: string;
  venueName: string;
  venueOverrideSettlementMode: SettlementMode | null;
  effectiveSettlementMode: SettlementMode;
  collector: PaymentCollector;
  commissionType: CommissionType;
  commissionValue: number;
  commissionBasis: CommissionBasis;
  minPriceFloorPct: number;
  hasVerifiedVenueAccount: boolean;
  hasSplitSubaccount: boolean;
  splitAccount: null;
  receivingAccounts: PartnerReceivingAccount[];
  verifiedVenueAccounts: PartnerReceivingAccount[];
  platformReceivingAccounts: {
    telebirrMerchantCode: string;
    telebirrPhone: string;
    cbeAccountNumber: string;
    cbeAccountHolder: string;
  };
}

export async function resolveVenueSettlementConfig(
  venueId: string
): Promise<ResolvedVenueSettlementConfig> {
  const db = getDb();
  const [venue] = await db.select().from(venues).where(eq(venues.id, venueId)).limit(1);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const [settings, monetization, receivingAccounts] = await Promise.all([
    getPlatformSettings(),
    resolvePartnerMonetizationConfig("venue", venueId),
    listPartnerReceivingAccounts("venue", venueId, false),
  ]);

  return {
    venueId: venue.id,
    venueName: venue.name,
    venueOverrideSettlementMode: venue.settlementMode ?? null,
    effectiveSettlementMode: "direct_to_venue",
    collector: "venue",
    commissionType: monetization.commissionType,
    commissionValue: monetization.commissionValue,
    commissionBasis: "subtotal",
    minPriceFloorPct: monetization.minPriceFloorPct,
    hasVerifiedVenueAccount: receivingAccounts.length > 0,
    hasSplitSubaccount: false,
    splitAccount: null,
    receivingAccounts,
    verifiedVenueAccounts: receivingAccounts,
    platformReceivingAccounts: {
      telebirrMerchantCode: settings.platformTelebirrMerchantCode,
      telebirrPhone: settings.platformTelebirrPhone,
      cbeAccountNumber: settings.platformCbeAccountNumber,
      cbeAccountHolder: settings.platformCbeAccountHolder,
    },
  };
}

export function computeBookingCommissionSplit(params: {
  amountEtb: number;
  bookingSubtotalEtb: number;
  alreadyChargedCommissionEtb: number;
  commissionType: CommissionType;
  commissionValue: number;
  commissionBasis: CommissionBasis;
}): { platformFeeEtb: number; netVenueAmountEtb: number } {
  const amount = Math.max(0, Math.trunc(params.amountEtb));
  const value = Math.max(0, Math.trunc(params.commissionValue));
  const already = Math.max(0, Math.trunc(params.alreadyChargedCommissionEtb));

  let platformFeeEtb = 0;

  if (params.commissionType === "fixed") {
    const remainingTarget = Math.max(0, value - already);
    platformFeeEtb = Math.min(amount, remainingTarget);
  } else if (params.commissionBasis === "subtotal") {
    const baseSubtotal = Math.max(amount, Math.trunc(params.bookingSubtotalEtb));
    const totalTarget = Math.round((baseSubtotal * Math.min(100, value)) / 100);
    const remainingTarget = Math.max(0, totalTarget - already);
    platformFeeEtb = Math.min(amount, remainingTarget);
  } else {
    platformFeeEtb = Math.min(amount, Math.round((amount * Math.min(100, value)) / 100));
  }

  const netVenueAmountEtb = Math.max(0, amount - platformFeeEtb);
  return { platformFeeEtb, netVenueAmountEtb };
}

export async function getCheckoutInfoForBooking(bookingId: string, callerId: string) {
  const db = getDb();
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (!booking) {
    throw new Error("Booking not found");
  }

  if (booking.customerId !== callerId) {
    const access = await checkVenueAccess(booking.venueId, callerId, "receptionist");
    if (!access.authorized) {
      throw new Error("Forbidden: not authorized to view checkout info for this booking");
    }
  }

  const [venue] = await db.select().from(venues).where(eq(venues.id, booking.venueId)).limit(1);
  if (!venue) throw new Error("Venue not found");

  const config = await resolveVenueSettlementConfig(booking.venueId);
  const holdMinutes = (await getPlatformSettings()).checkoutHoldMinutes ?? 30;
  const effectiveTotal = Math.max(booking.agreedTotalEtb, booking.subtotalEtb);
  const depositRemainingEtb = Math.max(0, booking.depositRequiredEtb - booking.amountPaidEtb);
  const totalRemainingEtb = Math.max(0, effectiveTotal - booking.amountPaidEtb);
  const suggestedAmountEtb =
    depositRemainingEtb > 0
      ? depositRemainingEtb
      : totalRemainingEtb > 0
      ? totalRemainingEtb
      : booking.depositRequiredEtb || effectiveTotal;

  const referencePriceEtb = Math.max(booking.subtotalEtb, venue.startingPriceEtb ?? 0);
  const minAgreedTotalEtb =
    referencePriceEtb > 0
      ? Math.ceil((referencePriceEtb * config.minPriceFloorPct) / 100)
      : 1;

  const [existingPayments, latestQuoteRow] = await Promise.all([
    db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.bookingId, booking.id))
      .orderBy(desc(paymentTransactions.createdAt)),
    booking.inquiryConversationId
      ? db
          .select({
            quotedTotalEtb: inquiryMessages.quotedTotalEtb,
            quotedDepositEtb: inquiryMessages.quotedDepositEtb,
          })
          .from(inquiryMessages)
          .where(
            and(
              eq(inquiryMessages.conversationId, booking.inquiryConversationId),
              isNotNull(inquiryMessages.quotedTotalEtb)
            )
          )
          .orderBy(desc(inquiryMessages.createdAt))
          .limit(1)
          .then((rows) => rows[0] ?? null)
      : Promise.resolve(null),
  ]);

  return {
    partnerType: "venue" as const,
    booking: {
      id: booking.id,
      venueId: booking.venueId,
      venueName: venue.name,
      status: booking.status,
      holdStage: booking.holdStage,
      packageName: booking.packageName,
      subtotalEtb: booking.subtotalEtb,
      agreedTotalEtb: effectiveTotal,
      depositRequiredEtb: booking.depositRequiredEtb,
      quotedTotalEtb: latestQuoteRow?.quotedTotalEtb ?? null,
      quotedDepositEtb: latestQuoteRow?.quotedDepositEtb ?? null,
      amountPaidEtb: booking.amountPaidEtb,
      commissionedAmountEtb: booking.commissionedAmountEtb,
      depositRemainingEtb,
      totalRemainingEtb,
      holdExpiresAt: booking.holdExpiresAt,
      checkoutHoldExpiresAt: booking.checkoutHoldExpiresAt,
      startTime: booking.startTime,
      endTime: booking.endTime,
    },
    holdMinutes,
    settlement: {
      effectiveSettlementMode: "direct_to_venue" as const,
      collector: "venue" as const,
      commissionType: config.commissionType,
      commissionValue: config.commissionValue,
      commissionBasis: "subtotal" as const,
      hasVerifiedVenueAccount: config.receivingAccounts.length > 0,
      hasSplitSubaccount: false,
      splitAccount: null,
      receivingAccounts: {
        type: "venue" as const,
        venueName: config.venueName,
        accounts: config.receivingAccounts,
      },
      priceFloor: {
        referencePriceEtb,
        minPriceFloorPct: config.minPriceFloorPct,
        minAgreedTotalEtb,
      },
    },
    existingPayments,
  };
}

export async function getCheckoutInfoForVendorInquiry(
  vendorInquiryId: string,
  callerId: string,
  callerRole?: string
) {
  const db = getDb();
  const [inquiry] = await db
    .select()
    .from(vendorInquiries)
    .where(eq(vendorInquiries.id, vendorInquiryId))
    .limit(1);
  if (!inquiry) {
    throw new Error("Vendor inquiry not found");
  }

  const [vendor] = await db
    .select()
    .from(vendors)
    .where(eq(vendors.id, inquiry.vendorId))
    .limit(1);
  if (!vendor) {
    throw new Error("Vendor not found");
  }

  if (
    inquiry.customerId !== callerId &&
    vendor.ownerId !== callerId &&
    !isPlatformOpsRole(callerRole)
  ) {
    throw new Error("Forbidden: not authorized to view checkout info for this vendor inquiry");
  }

  const [monetization, receivingAccounts, existingPayments] = await Promise.all([
    resolvePartnerMonetizationConfig("vendor", vendor.id),
    listPartnerReceivingAccounts("vendor", vendor.id, false),
    db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.vendorInquiryId, inquiry.id))
      .orderBy(desc(paymentTransactions.createdAt)),
  ]);
  const holdMinutes = (await getPlatformSettings()).checkoutHoldMinutes ?? 30;

  const referencePriceEtb = Math.max(
    inquiry.quotedTotalEtb ?? 0,
    vendor.startingPriceEtb ?? 0
  );
  const minAgreedTotalEtb =
    referencePriceEtb > 0
      ? Math.ceil((referencePriceEtb * monetization.minPriceFloorPct) / 100)
      : 1;
  const effectiveTotal = Math.max(
    inquiry.agreedTotalEtb,
    inquiry.quotedTotalEtb ?? 0,
    vendor.startingPriceEtb ?? 0
  );
  const totalRemainingEtb = Math.max(0, effectiveTotal - inquiry.amountPaidEtb);
  const depositRemainingEtb = Math.max(
    0,
    (inquiry.quotedDepositEtb ?? 0) - inquiry.amountPaidEtb
  );

  return {
    partnerType: "vendor" as const,
    vendorInquiry: {
      id: inquiry.id,
      vendorId: vendor.id,
      vendorName: vendor.name,
      vendorCategory: vendor.category,
      status: inquiry.status,
      eventDate: inquiry.eventDate,
      quotedTotalEtb: inquiry.quotedTotalEtb,
      quotedDepositEtb: inquiry.quotedDepositEtb,
      agreedTotalEtb: effectiveTotal,
      amountPaidEtb: inquiry.amountPaidEtb,
      commissionedAmountEtb: inquiry.commissionedAmountEtb,
      depositRemainingEtb,
      totalRemainingEtb,
      checkoutHoldExpiresAt: inquiry.checkoutHoldExpiresAt,
    },
    holdMinutes,
    settlement: {
      effectiveSettlementMode: "direct_to_venue" as const,
      collector: "vendor" as const,
      commissionType: monetization.commissionType,
      commissionValue: monetization.commissionValue,
      commissionBasis: "subtotal" as const,
      receivingAccounts: {
        type: "vendor" as const,
        vendorName: vendor.name,
        accounts: receivingAccounts,
      },
      priceFloor: {
        referencePriceEtb,
        minPriceFloorPct: monetization.minPriceFloorPct,
        minAgreedTotalEtb,
      },
    },
    existingPayments,
  };
}
