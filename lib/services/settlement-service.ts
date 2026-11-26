/**
 * Settlement, Payment & Payout Service — Phase C
 *
 * Implements Yabota's flexible 3-mode settlement engine:
 * 1. `platform_collected` (default): Customer pays Yabota's CBE/Telebirr account,
 *    ops_admin / super_admin verifies payment, booking confirms, commission is
 *    withheld (`withheld_from_payout`), and a `venue_payouts` record queues the
 *    net payout to the venue's verified CBE/Telebirr account.
 * 2. `direct_to_venue`: Customer pays the venue's verified account directly,
 *    venue manager / concierge verifies deposit, booking confirms, and an
 *    `unbilled` row in `commission_ledger` (`invoiced_to_venue`) is aggregated
 *    into periodic `fee_statements`.
 * 3. `gateway_split`: Checkout creates a split-enabled payment intent for the
 *    venue's subaccount (`gatewaySubaccountId`), and an HMAC-signed idempotent
 *    webhook (`/api/payments/webhook`) atomically marks payment `'succeeded'`,
 *    confirms the booking, and records both `split_at_gateway` commission and
 *    `settled_at_gateway` payout audit trail.
 *
 * All money fields are non-negative whole-Birr integers (ETB).
 */

import crypto from "node:crypto";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { getDb } from "../db/client";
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
  type CommissionBasis,
  type CommissionType,
  type PartnerType,
  type PaymentCollector,
  type PaymentProvider,
  type PaymentPurpose,
  type PaymentTransaction,
  type PayoutAccountProvider,
  type PlatformSettings,
  type SettlementMode,
  type VenuePayout,
  type VenuePayoutAccount,
  type VenuePayoutStatus,
} from "../db/schema";
import { checkVenueAccess, isPlatformOpsRole, listVenuesForAccount } from "./venue-staff-service";
import { logAuditEvent } from "./audit-service";
import { notifyAccountViaTelegram, notifyVenueStaff } from "@/lib/telegram-bot";

const ALLOWED_SETTLEMENT_MODES = new Set<SettlementMode>([
  "platform_collected",
  "direct_to_venue",
  "gateway_split",
]);
const ALLOWED_COMMISSION_TYPES = new Set<CommissionType>(["percentage", "fixed"]);
const ALLOWED_COMMISSION_BASIS = new Set<CommissionBasis>(["payment", "subtotal"]);
const ALLOWED_PROVIDERS = new Set<PaymentProvider>([
  "telebirr",
  "cbe",
  "bank_transfer",
  "gateway_split",
]);
const ALLOWED_PAYOUT_ACCOUNT_PROVIDERS = new Set<PayoutAccountProvider>(["cbe", "telebirr"]);

function getBaseAppUrl(): string {
  return (process.env.TELEGRAM_WEBAPP_URL || "https://yabota.et").replace(/\/+$/, "");
}

function getWebhookSecret(): string {
  return (
    process.env.PAYMENT_WEBHOOK_SECRET ||
    process.env.AUTH_SECRET ||
    "yabota-dev-webhook-secret"
  );
}

function validateNonNegativeInt(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error(`${field} must be a non-negative whole-Birr integer`);
  }
  return value;
}

function validatePositiveInt(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new Error(`${field} must be a positive whole-Birr integer`);
  }
  return value;
}

// ============================================================================
// 1. Platform Settings
// ============================================================================

export async function getPlatformSettings(): Promise<PlatformSettings> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.id, "default"))
    .limit(1);

  if (existing) {
    return existing;
  }

  await db
    .insert(platformSettings)
    .values({ id: "default" })
    .onConflictDoNothing();

  const [created] = await db
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.id, "default"))
    .limit(1);

  if (!created) {
    throw new Error("Failed to initialize default platform settings");
  }
  return created;
}

export interface PublicSettlementConfig {
  defaultSettlementMode: SettlementMode;
  annualVenueSubscriptionEtb: number;
  annualVendorSubscriptionEtb: number;
  premiumBoostPriceEtb: number;
  premiumBoostDurationDays: number;
  platformTelebirrMerchantCode: string;
  platformTelebirrPhone: string;
  platformCbeAccountNumber: string;
  platformCbeAccountHolder: string;
}

export async function getPublicSettlementConfig(): Promise<PublicSettlementConfig> {
  const s = await getPlatformSettings();
  return {
    defaultSettlementMode: s.defaultSettlementMode,
    annualVenueSubscriptionEtb: s.annualVenueSubscriptionEtb,
    annualVendorSubscriptionEtb: s.annualVendorSubscriptionEtb,
    premiumBoostPriceEtb: s.premiumBoostPriceEtb,
    premiumBoostDurationDays: s.premiumBoostDurationDays,
    platformTelebirrMerchantCode: s.platformTelebirrMerchantCode,
    platformTelebirrPhone: s.platformTelebirrPhone,
    platformCbeAccountNumber: s.platformCbeAccountNumber,
    platformCbeAccountHolder: s.platformCbeAccountHolder,
  };
}

export interface UpdatePlatformSettingsInput {
  defaultSettlementMode?: SettlementMode;
  defaultCommissionType?: CommissionType;
  defaultCommissionValue?: number;
  defaultCommissionBasis?: CommissionBasis;
  annualVenueSubscriptionEtb?: number;
  annualVendorSubscriptionEtb?: number;
  premiumBoostPriceEtb?: number;
  premiumBoostDurationDays?: number;
  platformTelebirrMerchantCode?: string;
  platformTelebirrPhone?: string;
  platformCbeAccountNumber?: string;
  platformCbeAccountHolder?: string;
}

export async function updatePlatformSettings(
  callerId: string,
  updates: UpdatePlatformSettingsInput
): Promise<PlatformSettings> {
  const db = getDb();
  const [caller] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, callerId))
    .limit(1);

  if (!caller || caller.role !== "super_admin") {
    throw new Error("Unauthorized: super_admin required to modify platform settlement settings");
  }

  const current = await getPlatformSettings();
  const patch: Partial<typeof platformSettings.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (updates.defaultSettlementMode !== undefined) {
    if (!ALLOWED_SETTLEMENT_MODES.has(updates.defaultSettlementMode)) {
      throw new Error("Invalid defaultSettlementMode");
    }
    patch.defaultSettlementMode = updates.defaultSettlementMode;
  }

  if (updates.defaultCommissionType !== undefined) {
    if (!ALLOWED_COMMISSION_TYPES.has(updates.defaultCommissionType)) {
      throw new Error("Invalid defaultCommissionType");
    }
    patch.defaultCommissionType = updates.defaultCommissionType;
  }

  if (updates.defaultCommissionValue !== undefined) {
    patch.defaultCommissionValue = validateNonNegativeInt(
      updates.defaultCommissionValue,
      "defaultCommissionValue"
    );
  }

  const effectiveType = patch.defaultCommissionType ?? current.defaultCommissionType;
  const effectiveValue = patch.defaultCommissionValue ?? current.defaultCommissionValue;
  if (effectiveType === "percentage" && effectiveValue > 100) {
    throw new Error("Percentage commission value cannot exceed 100");
  }

  if (updates.defaultCommissionBasis !== undefined) {
    if (!ALLOWED_COMMISSION_BASIS.has(updates.defaultCommissionBasis)) {
      throw new Error("Invalid defaultCommissionBasis");
    }
    patch.defaultCommissionBasis = updates.defaultCommissionBasis;
  }

  if (updates.annualVenueSubscriptionEtb !== undefined) {
    patch.annualVenueSubscriptionEtb = validateNonNegativeInt(
      updates.annualVenueSubscriptionEtb,
      "annualVenueSubscriptionEtb"
    );
  }
  if (updates.annualVendorSubscriptionEtb !== undefined) {
    patch.annualVendorSubscriptionEtb = validateNonNegativeInt(
      updates.annualVendorSubscriptionEtb,
      "annualVendorSubscriptionEtb"
    );
  }
  if (updates.premiumBoostPriceEtb !== undefined) {
    patch.premiumBoostPriceEtb = validateNonNegativeInt(
      updates.premiumBoostPriceEtb,
      "premiumBoostPriceEtb"
    );
  }
  if (updates.premiumBoostDurationDays !== undefined) {
    patch.premiumBoostDurationDays = validatePositiveInt(
      updates.premiumBoostDurationDays,
      "premiumBoostDurationDays"
    );
  }

  if (typeof updates.platformTelebirrMerchantCode === "string") {
    const val = updates.platformTelebirrMerchantCode.trim();
    if (!val) throw new Error("platformTelebirrMerchantCode cannot be empty");
    patch.platformTelebirrMerchantCode = val;
  }
  if (typeof updates.platformTelebirrPhone === "string") {
    const val = updates.platformTelebirrPhone.trim();
    if (!val) throw new Error("platformTelebirrPhone cannot be empty");
    patch.platformTelebirrPhone = val;
  }
  if (typeof updates.platformCbeAccountNumber === "string") {
    const val = updates.platformCbeAccountNumber.trim();
    if (!val) throw new Error("platformCbeAccountNumber cannot be empty");
    patch.platformCbeAccountNumber = val;
  }
  if (typeof updates.platformCbeAccountHolder === "string") {
    const val = updates.platformCbeAccountHolder.trim();
    if (!val) throw new Error("platformCbeAccountHolder cannot be empty");
    patch.platformCbeAccountHolder = val;
  }

  const [updated] = await db
    .update(platformSettings)
    .set(patch)
    .where(eq(platformSettings.id, "default"))
    .returning();

  await logAuditEvent({
    actorId: callerId,
    action: "platform.settings_updated",
    targetType: "platform_settings",
    targetId: "default",
    metadata: { fields: Object.keys(updates) },
  });

  return updated;
}

// ============================================================================
// 2. Venue Payout Accounts
// ============================================================================

export async function listVenuePayoutAccounts(venueId: string): Promise<VenuePayoutAccount[]> {
  const db = getDb();
  return await db
    .select()
    .from(venuePayoutAccounts)
    .where(eq(venuePayoutAccounts.venueId, venueId))
    .orderBy(
      desc(venuePayoutAccounts.isPrimary),
      desc(venuePayoutAccounts.verified),
      desc(venuePayoutAccounts.createdAt)
    );
}

export interface CreateVenuePayoutAccountInput {
  venueId: string;
  callerId: string;
  provider: PayoutAccountProvider;
  accountHolderName: string;
  accountNumber: string;
  merchantCode?: string | null;
  gatewayProvider?: string | null;
  gatewaySubaccountId?: string | null;
  isPrimary?: boolean;
  verified?: boolean;
}

export async function createVenuePayoutAccount(
  input: CreateVenuePayoutAccountInput
): Promise<VenuePayoutAccount> {
  const db = getDb();
  const [venue] = await db.select().from(venues).where(eq(venues.id, input.venueId)).limit(1);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller) {
    throw new Error("Caller account not found");
  }

  const isOps = isPlatformOpsRole(caller.role);
  const access = await checkVenueAccess(input.venueId, input.callerId, "owner");
  if (!access.authorized) {
    throw new Error("Unauthorized: only venue owners or concierge staff can add payout accounts");
  }

  if (!ALLOWED_PAYOUT_ACCOUNT_PROVIDERS.has(input.provider)) {
    throw new Error("Provider must be 'cbe' or 'telebirr'");
  }

  const accountHolderName = input.accountHolderName?.trim();
  const accountNumber = input.accountNumber?.trim();
  if (!accountHolderName || !accountNumber) {
    throw new Error("accountHolderName and accountNumber are required");
  }

  if ((input.verified !== undefined || input.gatewaySubaccountId !== undefined || input.gatewayProvider !== undefined) && !isOps) {
    throw new Error("Unauthorized: only Yabota ops or super_admin can verify accounts or set gateway split subaccounts");
  }

  const isPrimary = input.isPrimary ?? true;
  const verified = isOps && input.verified === true;

  const created = await db.transaction(async (tx) => {
    if (isPrimary) {
      await tx
        .update(venuePayoutAccounts)
        .set({ isPrimary: false, updatedAt: new Date() })
        .where(eq(venuePayoutAccounts.venueId, input.venueId));
    }

    const [row] = await tx
      .insert(venuePayoutAccounts)
      .values({
        venueId: input.venueId,
        provider: input.provider,
        accountHolderName,
        accountNumber,
        merchantCode: input.merchantCode?.trim() || null,
        gatewayProvider: isOps ? input.gatewayProvider?.trim() || null : null,
        gatewaySubaccountId: isOps ? input.gatewaySubaccountId?.trim() || null : null,
        isPrimary,
        verified,
        verifiedById: verified ? input.callerId : null,
      })
      .returning();

    return row;
  });

  await logAuditEvent({
    actorId: input.callerId,
    action: "venue.payout_account_created",
    targetType: "venue_payout_account",
    targetId: created.id,
    metadata: {
      venueId: input.venueId,
      provider: created.provider,
      verified: created.verified,
      hasGatewaySubaccount: Boolean(created.gatewaySubaccountId),
    },
  });

  return created;
}

export interface UpdateVenuePayoutAccountInput {
  venueId: string;
  accountId: string;
  callerId: string;
  provider?: PayoutAccountProvider;
  accountHolderName?: string;
  accountNumber?: string;
  merchantCode?: string | null;
  gatewayProvider?: string | null;
  gatewaySubaccountId?: string | null;
  isPrimary?: boolean;
  verified?: boolean;
}

export async function updateVenuePayoutAccount(
  input: UpdateVenuePayoutAccountInput
): Promise<VenuePayoutAccount> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(venuePayoutAccounts)
    .where(
      and(
        eq(venuePayoutAccounts.id, input.accountId),
        eq(venuePayoutAccounts.venueId, input.venueId)
      )
    )
    .limit(1);

  if (!existing) {
    throw new Error("Payout account not found");
  }

  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller) {
    throw new Error("Caller account not found");
  }

  const isOps = isPlatformOpsRole(caller.role);
  const access = await checkVenueAccess(input.venueId, input.callerId, "owner");
  if (!access.authorized) {
    throw new Error("Unauthorized: only venue owners or concierge staff can update payout accounts");
  }

  if ((input.verified !== undefined || input.gatewaySubaccountId !== undefined || input.gatewayProvider !== undefined) && !isOps) {
    throw new Error("Unauthorized: only Yabota ops or super_admin can verify payout accounts or set gateway split subaccounts");
  }

  const patch: Partial<typeof venuePayoutAccounts.$inferInsert> = {
    updatedAt: new Date(),
  };

  let sensitiveDetailsChanged = false;

  if (input.provider !== undefined) {
    if (!ALLOWED_PAYOUT_ACCOUNT_PROVIDERS.has(input.provider)) {
      throw new Error("Provider must be 'cbe' or 'telebirr'");
    }
    patch.provider = input.provider;
    if (input.provider !== existing.provider) sensitiveDetailsChanged = true;
  }

  if (typeof input.accountHolderName === "string") {
    const trimmed = input.accountHolderName.trim();
    if (!trimmed) throw new Error("accountHolderName cannot be empty");
    patch.accountHolderName = trimmed;
  }

  if (typeof input.accountNumber === "string") {
    const trimmed = input.accountNumber.trim();
    if (!trimmed) throw new Error("accountNumber cannot be empty");
    patch.accountNumber = trimmed;
    if (trimmed !== existing.accountNumber) sensitiveDetailsChanged = true;
  }

  if (input.merchantCode !== undefined) {
    const trimmed = typeof input.merchantCode === "string" ? input.merchantCode.trim() : null;
    patch.merchantCode = trimmed || null;
    if ((trimmed || null) !== existing.merchantCode) sensitiveDetailsChanged = true;
  }

  if (isOps) {
    if (input.gatewayProvider !== undefined) {
      patch.gatewayProvider =
        typeof input.gatewayProvider === "string" ? input.gatewayProvider.trim() || null : null;
    }
    if (input.gatewaySubaccountId !== undefined) {
      patch.gatewaySubaccountId =
        typeof input.gatewaySubaccountId === "string"
          ? input.gatewaySubaccountId.trim() || null
          : null;
    }
    if (input.verified !== undefined) {
      patch.verified = input.verified;
      patch.verifiedById = input.verified ? input.callerId : null;
    }
  } else if (sensitiveDetailsChanged) {
    patch.verified = false;
    patch.verifiedById = null;
  }

  if (input.isPrimary !== undefined) {
    patch.isPrimary = input.isPrimary;
  }

  const updated = await db.transaction(async (tx) => {
    if (input.isPrimary === true) {
      await tx
        .update(venuePayoutAccounts)
        .set({ isPrimary: false, updatedAt: new Date() })
        .where(
          and(
            eq(venuePayoutAccounts.venueId, input.venueId),
            ne(venuePayoutAccounts.id, input.accountId)
          )
        );
    }

    const [row] = await tx
      .update(venuePayoutAccounts)
      .set(patch)
      .where(eq(venuePayoutAccounts.id, input.accountId))
      .returning();

    return row;
  });

  await logAuditEvent({
    actorId: input.callerId,
    action: "venue.payout_account_updated",
    targetType: "venue_payout_account",
    targetId: updated.id,
    metadata: {
      venueId: input.venueId,
      verified: updated.verified,
      hasGatewaySubaccount: Boolean(updated.gatewaySubaccountId),
    },
  });

  return updated;
}

export async function deleteVenuePayoutAccount(
  venueId: string,
  accountId: string,
  callerId: string
): Promise<void> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(venuePayoutAccounts)
    .where(
      and(
        eq(venuePayoutAccounts.id, accountId),
        eq(venuePayoutAccounts.venueId, venueId)
      )
    )
    .limit(1);

  if (!existing) {
    throw new Error("Payout account not found");
  }

  const access = await checkVenueAccess(venueId, callerId, "owner");
  if (!access.authorized) {
    throw new Error("Unauthorized: only venue owners or super admin can delete payout accounts");
  }

  await db.delete(venuePayoutAccounts).where(eq(venuePayoutAccounts.id, accountId));

  await logAuditEvent({
    actorId: callerId,
    action: "venue.payout_account_deleted",
    targetType: "venue_payout_account",
    targetId: accountId,
    metadata: { venueId },
  });
}

// ============================================================================
// 3. Settlement Config Resolver & Deterministic Commission Math
// ============================================================================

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

// ============================================================================
// 4. Submit & Verify Payments + Signed Idempotent Gateway Split Webhook
// ============================================================================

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

async function authorizePartnerBillingAccess(
  partnerType: PartnerType,
  partnerId: string,
  callerId: string
): Promise<boolean> {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller) return false;
  if (isPlatformOpsRole(caller.role)) return true;

  if (partnerType === "venue") {
    const access = await checkVenueAccess(partnerId, callerId, "manager");
    return access.authorized;
  }

  const [vendor] = await db.select().from(vendors).where(eq(vendors.id, partnerId)).limit(1);
  return Boolean(vendor && vendor.ownerId === callerId);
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

export function signGatewayWebhookPayload(rawBody: string): string {
  return crypto.createHmac("sha256", getWebhookSecret()).update(rawBody).digest("hex");
}

function verifyWebhookSignature(rawBody: string, signatureHeader: string | null): boolean {
  if (!signatureHeader) return false;
  const expected = signGatewayWebhookPayload(rawBody);
  const actualBuf = Buffer.from(signatureHeader.trim(), "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export interface ProcessWebhookInput {
  rawBody: string;
  signatureHeader: string | null;
}

export interface ProcessWebhookResult {
  idempotent: boolean;
  payment: PaymentTransaction;
}

export async function processGatewaySplitWebhook(
  input: ProcessWebhookInput
): Promise<ProcessWebhookResult> {
  if (!verifyWebhookSignature(input.rawBody, input.signatureHeader)) {
    throw new Error("Invalid webhook signature");
  }

  let payload: Record<string, any>;
  try {
    payload = JSON.parse(input.rawBody);
  } catch {
    throw new Error("Invalid webhook JSON payload");
  }

  const event = String(payload.event ?? "").trim();
  const referenceCode = typeof payload.referenceCode === "string" ? payload.referenceCode.trim() : "";
  const providerTxnId =
    typeof payload.providerTxnId === "string" && payload.providerTxnId.trim()
      ? payload.providerTxnId.trim()
      : null;

  if (!event || !referenceCode) {
    throw new Error("Webhook payload requires event and referenceCode");
  }

  const db = getDb();

  if (providerTxnId) {
    const [existingByTxn] = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.providerTxnId, providerTxnId))
      .limit(1);
    if (existingByTxn && existingByTxn.status === "succeeded") {
      return { idempotent: true, payment: existingByTxn };
    }
  }

  const [payment] = await db
    .select()
    .from(paymentTransactions)
    .where(eq(paymentTransactions.referenceCode, referenceCode))
    .limit(1);

  if (!payment) {
    throw new Error("Payment transaction not found for referenceCode");
  }

  if (payment.status === "succeeded") {
    return { idempotent: true, payment };
  }

  if (event === "charge.failed") {
    const [failed] = await db
      .update(paymentTransactions)
      .set({
        status: "rejected",
        providerTxnId: providerTxnId ?? payment.providerTxnId,
        rejectionReason: String(payload.reason ?? "Gateway charge failed"),
        rawWebhookPayload: payload,
        updatedAt: new Date(),
      })
      .where(eq(paymentTransactions.id, payment.id))
      .returning();

    await logAuditEvent({
      actorId: null,
      action: "payment.webhook_failed",
      targetType: "payment_transaction",
      targetId: payment.id,
      metadata: { referenceCode, providerTxnId },
    });

    return { idempotent: false, payment: failed };
  }

  if (event !== "charge.success") {
    throw new Error(`Unsupported webhook event '${event}'`);
  }

  if (payment.settlementMode !== "gateway_split") {
    throw new Error("Payment is not a gateway_split transaction");
  }

  const webhookAmount = Number(payload.amountEtb);
  if (!Number.isInteger(webhookAmount) || webhookAmount !== payment.amountEtb) {
    throw new Error("Webhook amountEtb mismatch");
  }

  const finalProviderTxnId = providerTxnId || `GW-${referenceCode}`;
  const now = new Date();

  const updated = await db.transaction(async (tx) => {
    const [fresh] = await tx
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.id, payment.id))
      .limit(1);

    if (!fresh || fresh.status === "succeeded") {
      return { idempotent: true, payment: fresh! };
    }

    const [settled] = await tx
      .update(paymentTransactions)
      .set({
        status: "succeeded",
        providerTxnId: finalProviderTxnId,
        verifiedAt: now,
        rawWebhookPayload: payload,
        updatedAt: now,
      })
      .where(eq(paymentTransactions.id, payment.id))
      .returning();

    if (payment.bookingId) {
      const [booking] = await tx
        .select()
        .from(bookings)
        .where(eq(bookings.id, payment.bookingId))
        .limit(1);

      if (booking) {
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

        const newPaid = booking.amountPaidEtb + payment.amountEtb;
        const shouldConfirm =
          booking.status === "requested" &&
          (booking.depositRequiredEtb === 0 || newPaid >= booking.depositRequiredEtb);

        await tx
          .update(bookings)
          .set({
            amountPaidEtb: newPaid,
            settlementModeSnapshot: "gateway_split",
            status: shouldConfirm ? "confirmed" : booking.status,
            updatedAt: now,
          })
          .where(eq(bookings.id, booking.id));

        const effCommissionType: CommissionType =
          venue?.commissionTypeOverride ?? settingsRow?.defaultCommissionType ?? "percentage";
        const effCommissionValue: number =
          venue?.commissionValueOverride ?? settingsRow?.defaultCommissionValue ?? 5;

        await tx.insert(commissionLedger).values({
          venueId: booking.venueId,
          bookingId: booking.id,
          paymentTransactionId: payment.id,
          grossBaseEtb: payment.amountEtb,
          commissionType: effCommissionType,
          commissionValue: effCommissionValue,
          commissionEtb: payment.platformFeeEtb,
          collectionMethod: "split_at_gateway",
          status: "settled",
        });

        await tx.insert(venuePayouts).values({
          venueId: booking.venueId,
          bookingId: booking.id,
          paymentTransactionId: payment.id,
          grossCollectedEtb: payment.amountEtb,
          commissionWithheldEtb: payment.platformFeeEtb,
          netPayoutEtb: payment.netVenueAmountEtb,
          status: "settled_at_gateway",
          transferProvider: "gateway_split",
          transferReference: finalProviderTxnId,
          disbursedAt: now,
          notes: `Split settled directly to subaccount ${payment.gatewaySubaccountId ?? ""}`.trim(),
        });
      }
    }

    return { idempotent: false, payment: settled };
  });

  if (!updated.idempotent) {
    await logAuditEvent({
      actorId: null,
      action: "payment.webhook_split_settled",
      targetType: "payment_transaction",
      targetId: payment.id,
      metadata: {
        referenceCode,
        providerTxnId: finalProviderTxnId,
        amountEtb: payment.amountEtb,
        platformFeeEtb: payment.platformFeeEtb,
        netVenueAmountEtb: payment.netVenueAmountEtb,
      },
    });
  }

  return updated;
}

// ============================================================================
// 5. Payment & Venue Payout Queries + Disbursement
// ============================================================================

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
    // ops_admin sees platform_collected payments and concierge_managed venue payments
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

export async function listVenuePayoutsForAdmin(
  callerId: string,
  filters?: { status?: string; venueId?: string }
) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: Operations or Super Admin access required");
  }

  const conditions = [];
  if (filters?.status) {
    conditions.push(eq(venuePayouts.status, filters.status as VenuePayoutStatus));
  }
  if (filters?.venueId) {
    conditions.push(eq(venuePayouts.venueId, filters.venueId));
  }

  const rows = await db
    .select()
    .from(venuePayouts)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(venuePayouts.createdAt))
    .limit(200);

  if (rows.length === 0) return [];

  const venueIds = [...new Set(rows.map((r) => r.venueId))];
  const acctIds = [
    ...new Set(rows.map((r) => r.payoutAccountId).filter((x): x is string => Boolean(x))),
  ];

  const [venueRows, payoutAcctRows] = await Promise.all([
    db.select({ id: venues.id, name: venues.name }).from(venues).where(inArray(venues.id, venueIds)),
    acctIds.length
      ? db
          .select()
          .from(venuePayoutAccounts)
          .where(inArray(venuePayoutAccounts.id, acctIds))
      : Promise.resolve([]),
  ]);

  const venueMap = new Map(venueRows.map((v) => [v.id, v.name]));
  const acctMap = new Map(payoutAcctRows.map((a) => [a.id, a]));

  return rows.map((p) => ({
    ...p,
    venueName: venueMap.get(p.venueId) ?? "Venue",
    destinationAccount: p.payoutAccountId ? acctMap.get(p.payoutAccountId) ?? null : null,
  }));
}

export async function listPayoutsAndLedgerForVenue(venueId: string, callerId: string) {
  const access = await checkVenueAccess(venueId, callerId, "manager");
  if (!access.authorized) {
    throw new Error("Forbidden: venue manager or concierge access required");
  }

  const db = getDb();
  const [payouts, ledger, config] = await Promise.all([
    db
      .select()
      .from(venuePayouts)
      .where(eq(venuePayouts.venueId, venueId))
      .orderBy(desc(venuePayouts.createdAt)),
    db
      .select()
      .from(commissionLedger)
      .where(eq(commissionLedger.venueId, venueId))
      .orderBy(desc(commissionLedger.createdAt)),
    resolveVenueSettlementConfig(venueId),
  ]);

  return {
    config,
    payouts,
    commissionLedger: ledger,
  };
}

export interface DisburseVenuePayoutInput {
  payoutId: string;
  callerId: string;
  status: "processing" | "paid" | "cancelled";
  transferProvider?: string;
  transferReference?: string;
  notes?: string;
}

export async function disburseVenuePayout(
  input: DisburseVenuePayoutInput
): Promise<VenuePayout> {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: Operations or Super Admin access required");
  }

  if ((input.status === "paid" || input.status === "cancelled") && caller.role !== "super_admin") {
    throw new Error("Unauthorized: only super_admin can mark a venue payout as paid or cancelled");
  }

  const [existing] = await db
    .select()
    .from(venuePayouts)
    .where(eq(venuePayouts.id, input.payoutId))
    .limit(1);
  if (!existing) {
    throw new Error("Venue payout not found");
  }

  if (existing.status === "paid" || existing.status === "settled_at_gateway" || existing.status === "cancelled") {
    throw new Error(`Venue payout is already finalized (${existing.status})`);
  }

  if (input.status === "paid" && !input.transferReference?.trim()) {
    throw new Error("transferReference (CBE FT or Telebirr receipt) is required to mark payout paid");
  }

  const now = new Date();
  const [updated] = await db
    .update(venuePayouts)
    .set({
      status: input.status,
      transferProvider: input.transferProvider?.trim() || existing.transferProvider,
      transferReference: input.transferReference?.trim() || existing.transferReference,
      notes: input.notes !== undefined ? input.notes.trim() || null : existing.notes,
      disbursedById: input.status === "paid" ? input.callerId : existing.disbursedById,
      disbursedAt: input.status === "paid" ? now : existing.disbursedAt,
      updatedAt: now,
    })
    .where(eq(venuePayouts.id, existing.id))
    .returning();

  await logAuditEvent({
    actorId: input.callerId,
    action: `payout.${input.status}`,
    targetType: "venue_payout",
    targetId: updated.id,
    metadata: {
      venueId: updated.venueId,
      netPayoutEtb: updated.netPayoutEtb,
      transferProvider: updated.transferProvider,
      transferReference: updated.transferReference,
    },
  });

  if (input.status === "paid") {
    notifyVenueStaff(updated.venueId, {
      title: "Payout Routed to Your Account",
      body: `ETB ${updated.netPayoutEtb.toLocaleString()} (Ref: ${updated.transferReference}) has been transferred for booking settlement.`,
      actionText: "View Payouts",
      actionUrl: `${getBaseAppUrl()}/manager/venue?venueId=${updated.venueId}`,
    }).catch(() => {});
  }

  return updated;
}
