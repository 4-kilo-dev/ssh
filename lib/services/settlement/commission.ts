import { desc, eq } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  bookings,
  commissionLedger,
  paymentTransactions,
  venues,
  type CommissionBasis,
  type CommissionType,
  type PaymentCollector,
  type SettlementMode,
  type VenuePayoutAccount,
} from "../../db/schema";
import { checkVenueAccess } from "../venue-staff-service";
import { getPlatformSettings } from "./settings";
import { listVenuePayoutAccounts } from "./payout-accounts";

export interface ResolvedVenueSettlementConfig {
  venueId: string;
  venueName: string;
  venueOverrideSettlementMode: SettlementMode | null;
  effectiveSettlementMode: SettlementMode;
  collector: PaymentCollector;
  commissionType: CommissionType;
  commissionValue: number;
  commissionBasis: CommissionBasis;
  hasVerifiedVenueAccount: boolean;
  hasSplitSubaccount: boolean;
  splitAccount: {
    payoutAccountId: string;
    gatewayProvider: string | null;
    gatewaySubaccountId: string;
  } | null;
  verifiedVenueAccounts: VenuePayoutAccount[];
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

  const settings = await getPlatformSettings();
  const payoutAccounts = await listVenuePayoutAccounts(venueId);

  const effectiveSettlementMode: SettlementMode =
    venue.settlementMode ?? settings.defaultSettlementMode;
  const collector: PaymentCollector =
    effectiveSettlementMode === "direct_to_venue"
      ? "venue"
      : effectiveSettlementMode === "gateway_split"
      ? "gateway"
      : "platform";

  const commissionType: CommissionType =
    venue.commissionTypeOverride ?? settings.defaultCommissionType;
  const commissionValue: number =
    venue.commissionValueOverride ?? settings.defaultCommissionValue;
  const commissionBasis: CommissionBasis = settings.defaultCommissionBasis;

  const verifiedVenueAccounts = payoutAccounts.filter((a) => a.verified);
  const splitCandidate = verifiedVenueAccounts.find(
    (a) => typeof a.gatewaySubaccountId === "string" && a.gatewaySubaccountId.trim().length > 0
  );

  return {
    venueId: venue.id,
    venueName: venue.name,
    venueOverrideSettlementMode: venue.settlementMode ?? null,
    effectiveSettlementMode,
    collector,
    commissionType,
    commissionValue,
    commissionBasis,
    hasVerifiedVenueAccount: verifiedVenueAccounts.length > 0,
    hasSplitSubaccount: Boolean(splitCandidate),
    splitAccount: splitCandidate
      ? {
          payoutAccountId: splitCandidate.id,
          gatewayProvider: splitCandidate.gatewayProvider ?? null,
          gatewaySubaccountId: splitCandidate.gatewaySubaccountId!,
        }
      : null,
    verifiedVenueAccounts,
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

  const config = await resolveVenueSettlementConfig(booking.venueId);
  const depositRemainingEtb = Math.max(0, booking.depositRequiredEtb - booking.amountPaidEtb);
  const totalRemainingEtb = Math.max(0, booking.subtotalEtb - booking.amountPaidEtb);
  const suggestedAmountEtb =
    depositRemainingEtb > 0
      ? depositRemainingEtb
      : totalRemainingEtb > 0
      ? totalRemainingEtb
      : booking.depositRequiredEtb || booking.subtotalEtb;

  const existingLedgerRows = await db
    .select({
      commissionEtb: commissionLedger.commissionEtb,
      status: commissionLedger.status,
    })
    .from(commissionLedger)
    .where(eq(commissionLedger.bookingId, booking.id));

  const alreadyChargedCommissionEtb = existingLedgerRows
    .filter((r) => r.status !== "waived")
    .reduce((sum, r) => sum + r.commissionEtb, 0);

  const splitPreview = computeBookingCommissionSplit({
    amountEtb: Math.max(0, suggestedAmountEtb),
    bookingSubtotalEtb: booking.subtotalEtb,
    alreadyChargedCommissionEtb,
    commissionType: config.commissionType,
    commissionValue: config.commissionValue,
    commissionBasis: config.commissionBasis,
  });

  const existingPayments = await db
    .select()
    .from(paymentTransactions)
    .where(eq(paymentTransactions.bookingId, booking.id))
    .orderBy(desc(paymentTransactions.createdAt));

  return {
    booking: {
      id: booking.id,
      venueId: booking.venueId,
      status: booking.status,
      packageName: booking.packageName,
      subtotalEtb: booking.subtotalEtb,
      depositRequiredEtb: booking.depositRequiredEtb,
      amountPaidEtb: booking.amountPaidEtb,
      depositRemainingEtb,
      totalRemainingEtb,
      holdExpiresAt: booking.holdExpiresAt,
      startTime: booking.startTime,
      endTime: booking.endTime,
    },
    settlement: {
      effectiveSettlementMode: config.effectiveSettlementMode,
      collector: config.collector,
      commissionType: config.commissionType,
      commissionValue: config.commissionValue,
      commissionBasis: config.commissionBasis,
      hasVerifiedVenueAccount: config.hasVerifiedVenueAccount,
      hasSplitSubaccount: config.hasSplitSubaccount,
      splitAccount: config.splitAccount,
      receivingAccounts:
        config.collector === "platform"
          ? {
              type: "platform" as const,
              ...config.platformReceivingAccounts,
            }
          : config.collector === "venue"
          ? {
              type: "venue" as const,
              venueName: config.venueName,
              accounts: config.verifiedVenueAccounts,
            }
          : {
              type: "gateway" as const,
              venueName: config.venueName,
              splitAccount: config.splitAccount,
            },
      splitPreview,
    },
    existingPayments,
  };
}
