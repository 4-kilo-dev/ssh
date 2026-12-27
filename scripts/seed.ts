/**
 * Database Seed Script — Realistic Addis Ababa Venue & Vendor Marketplace Data
 *
 * 100% Idempotent Upsert Seeder (safe to run on every deploy):
 * - NEVER truncates or deletes existing records (preserves all live data, uploaded S3 media, and moderation decisions).
 * - Upserts Super Admin, Ops Admins, Venue Managers & Venue Team Staff, Customers, and Event Vendors.
 * - Upserts 14 Venues across Addis Ababa, 29 bookable Halls (with daily/morning/evening rates), and 28+ Venue Packages.
 * - Ensures Platform Settings, Venue Payout Accounts, Partner Subscriptions, Bookings with Package Pricing,
 *   Slot Blocks, Inquiries, Payments, Commission Ledger entries, Venue Payouts, Fee Statements,
 *   Vendor Inquiries, Saved Favorites, Notifications, and Support Tickets.
 * - Sets seeded account passwords to 'password123'.
 *
 * Run with: pnpm db:seed
 */

import "dotenv/config";
import { and, eq } from "drizzle-orm";
import { getDb } from "../lib/db/client";
import {
  accounts,
  bookings,
  bookingHalls,
  chatModerationRules,
  commissionLedger,
  feeStatements,
  halls,
  inquiryConversations,
  notifications,
  partnerCreditLedger,
  partnerCreditWallets,
  partnerReceivingAccounts,
  paymentTransactions,
  platformSettings,
  savedVendors,
  savedVenues,
  slotClaims,
  subscriptions,
  supportTickets,
  vendorInquiries,
  vendorInquiryMessages,
  vendors,
  venueMembers,
  venuePackages,
  venuePayoutAccounts,
  venuePayouts,
  venues,
  type Account,
  type AccountRole,
  type CommissionCollectionMethod,
  type CommissionStatus,
  type FeeStatementRow,
  type FeeStatementStatus,
  type Hall,
  type HallSetting,
  type PackagePricingModel,
  type PartnerType,
  type PaymentCollector,
  type PaymentProvider,
  type PaymentPurpose,
  type PaymentStatus,
  type PayoutAccountProvider,
  type SettlementMode,
  type SubscriptionStatus,
  type Vendor,
  type VendorApplicationStatus,
  type VendorBoostStatus,
  type VendorInquiryStatus,
  type VendorStatus,
  type Venue,
  type VenueListingStatus,
  type VenueManagementMode,
  type VenueMemberRole,
  type VenuePackage,
  type VenuePayoutAccount,
  type VenuePayoutStatus,
} from "../lib/db/schema";
import { setPassword } from "../lib/services/account-service";
import { createBooking, cancelBooking, confirmBooking } from "../lib/services/booking-service";
import { createHall } from "../lib/services/hall-service";
import { createConversation, sendMessage } from "../lib/services/inquiry-service";
import { createSlotBlock } from "../lib/services/slot-block-service";
import { createTicket, updateTicketStatus } from "../lib/services/ticket-service";
import { createVendor } from "../lib/services/vendor-service";
import { createVenue } from "../lib/services/venue-service";
import { seedMultiYearRichData } from "./seed-multiyear";

function getRelativeDate(daysOffset: number, hour: number = 10, minute: number = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(hour, minute, 0, 0);
  return d;
}

const DEFAULT_NOTIFICATION_PREFS: Record<string, boolean> = {
  booking: true,
  inquiry: true,
  payment: true,
  vendor: true,
};

// ==========================================
// Idempotent Upsert Helpers (Zero Deletions)
// ==========================================

async function upsertAccount(input: {
  name: string;
  phone: string;
  email?: string | null;
  role: AccountRole;
  telegramId?: string | null;
  password?: string;
}): Promise<Account> {
  const db = getDb();
  const normalizedPhone = input.phone.trim();
  let [acc] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.phone, normalizedPhone))
    .limit(1);

  const isNew = !acc;
  if (!acc) {
    [acc] = await db
      .insert(accounts)
      .values({
        name: input.name.trim(),
        phone: normalizedPhone,
        email: input.email?.trim() ?? null,
        role: input.role,
        telegramId: input.telegramId?.trim() ?? null,
        notificationPreferences: DEFAULT_NOTIFICATION_PREFS,
      })
      .returning();
  } else {
    [acc] = await db
      .update(accounts)
      .set({
        name: input.name.trim(),
        role: input.role,
        email: acc.email ?? input.email?.trim() ?? null,
        telegramId: input.telegramId?.trim() ?? acc.telegramId,
        notificationPreferences: acc.notificationPreferences ?? DEFAULT_NOTIFICATION_PREFS,
        updatedAt: new Date(),
      })
      .where(eq(accounts.id, acc.id))
      .returning();
  }

  // Only new accounts get the seed password. Overwriting existing passwords would
  // reset real (including admin) accounts to a known password on every deploy,
  // because the deploy workflow runs this seed against production.
  if (input.password && isNew) {
    await setPassword(acc.id, input.password);
  }

  return acc;
}

async function ensureVenueMember(input: {
  venueId: string;
  accountId: string;
  role: VenueMemberRole;
  title: string;
}) {
  const db = getDb();
  await db
    .insert(venueMembers)
    .values({
      venueId: input.venueId,
      accountId: input.accountId,
      role: input.role,
      title: input.title,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: [venueMembers.venueId, venueMembers.accountId],
      set: {
        role: input.role,
        title: input.title,
        isActive: true,
        updatedAt: new Date(),
      },
    });
}

async function upsertVenue(input: {
  managerId: string;
  name: string;
  area: string;
  type: string;
  description: string;
  contactPhone: string;
  contactEmail: string;
  amenities: string[];
  policies: string;
  photos: string[];
  startingPriceEtb: number;
  depositType?: "percentage" | "fixed";
  depositValue?: number;
  managementMode?: VenueManagementMode;
  listingStatus?: VenueListingStatus;
  settlementMode?: SettlementMode | null;
  verified?: boolean;
  boostStatus?: VendorBoostStatus;
  boostScore?: number;
}): Promise<Venue> {
  const db = getDb();
  let [existing] = await db.select().from(venues).where(eq(venues.name, input.name)).limit(1);

  const boostStatus: VendorBoostStatus = input.boostStatus ?? "standard";
  const boostExpiresAt = boostStatus === "boosted" ? getRelativeDate(45, 23, 59) : null;

  if (!existing) {
    existing = await createVenue({
      managerId: input.managerId,
      name: input.name,
      area: input.area,
      type: input.type,
      description: input.description,
      contactPhone: input.contactPhone,
      contactEmail: input.contactEmail,
      amenities: input.amenities,
      policies: input.policies,
      photos: input.photos,
      startingPriceEtb: input.startingPriceEtb,
      depositType: input.depositType ?? "percentage",
      depositValue: input.depositValue ?? 25,
      managementMode: input.managementMode ?? "co_managed",
      listingStatus: input.listingStatus ?? "published",
      allowMultiple: true,
    });
  }

  const mergedPhotos = Array.from(
    new Set([...(Array.isArray(existing.photos) ? existing.photos : []), ...input.photos])
  );

  const [updated] = await db
    .update(venues)
    .set({
      managerId: input.managerId,
      area: input.area,
      type: input.type,
      description: input.description,
      contactPhone: input.contactPhone,
      contactEmail: input.contactEmail,
      amenities: input.amenities,
      policies: input.policies,
      photos: mergedPhotos,
      startingPriceEtb: input.startingPriceEtb,
      depositType: input.depositType ?? existing.depositType,
      depositValue: input.depositValue ?? existing.depositValue,
      managementMode: input.managementMode ?? existing.managementMode,
      listingStatus: input.listingStatus ?? "published",
      settlementMode: input.settlementMode !== undefined ? input.settlementMode : existing.settlementMode,
      verified: input.verified ?? existing.verified,
      boostStatus,
      boostScore: input.boostScore ?? 0,
      boostExpiresAt,
      updatedAt: new Date(),
    })
    .where(eq(venues.id, existing.id))
    .returning();

  await ensureVenueMember({
    venueId: updated.id,
    accountId: input.managerId,
    role: "owner",
    title: "Primary Owner",
  });

  return updated;
}

async function upsertHall(
  managerId: string,
  input: {
    venueId: string;
    name: string;
    capacity: number;
    setting: HallSetting;
    notes?: string;
    pricePerDayEtb: number;
    morningPriceEtb?: number | null;
    eveningPriceEtb?: number | null;
  }
): Promise<Hall> {
  const db = getDb();
  let [hall] = await db
    .select()
    .from(halls)
    .where(and(eq(halls.venueId, input.venueId), eq(halls.name, input.name)))
    .limit(1);

  if (!hall) {
    hall = await createHall(managerId, input);
  } else {
    [hall] = await db
      .update(halls)
      .set({
        capacity: input.capacity,
        setting: input.setting,
        notes: input.notes ?? null,
        pricePerDayEtb: input.pricePerDayEtb,
        morningPriceEtb: input.morningPriceEtb ?? null,
        eveningPriceEtb: input.eveningPriceEtb ?? null,
        updatedAt: new Date(),
      })
      .where(eq(halls.id, hall.id))
      .returning();
  }

  return hall;
}

async function upsertVenuePackage(input: {
  venueId: string;
  hallId?: string | null;
  name: string;
  description: string;
  pricingModel: PackagePricingModel;
  priceEtb: number;
  minGuests?: number | null;
  maxGuests?: number | null;
  sortOrder: number;
}): Promise<VenuePackage> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(venuePackages)
    .where(and(eq(venuePackages.venueId, input.venueId), eq(venuePackages.name, input.name)))
    .limit(1);

  if (!existing) {
    const [created] = await db
      .insert(venuePackages)
      .values({
        venueId: input.venueId,
        hallId: input.hallId ?? null,
        name: input.name,
        description: input.description,
        pricingModel: input.pricingModel,
        priceEtb: input.priceEtb,
        minGuests: input.minGuests ?? null,
        maxGuests: input.maxGuests ?? null,
        isActive: true,
        sortOrder: input.sortOrder,
      })
      .returning();
    return created;
  }

  const [updated] = await db
    .update(venuePackages)
    .set({
      hallId: input.hallId ?? null,
      description: input.description,
      pricingModel: input.pricingModel,
      priceEtb: input.priceEtb,
      minGuests: input.minGuests ?? null,
      maxGuests: input.maxGuests ?? null,
      isActive: true,
      sortOrder: input.sortOrder,
      updatedAt: new Date(),
    })
    .where(eq(venuePackages.id, existing.id))
    .returning();

  return updated;
}

async function upsertVendor(input: {
  ownerId: string;
  name: string;
  category: string;
  description: string;
  priceRange: string;
  startingPriceEtb: number;
  phone: string;
  email: string;
  area: string;
  services: string[];
  media: string[];
  videos?: string[];
  status?: VendorStatus;
  applicationStatus?: VendorApplicationStatus;
  reviewNote?: string | null;
  boostStatus?: VendorBoostStatus;
  boostScore?: number;
  verified?: boolean;
}): Promise<Vendor> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(vendors)
    .where(eq(vendors.name, input.name))
    .limit(1);

  const boostStatus: VendorBoostStatus = input.boostStatus ?? "standard";
  const boostExpiresAt = boostStatus === "boosted" ? getRelativeDate(45, 23, 59) : null;

  if (!existing) {
    const created = await createVendor({
      ownerId: input.ownerId,
      name: input.name,
      category: input.category,
      description: input.description,
      priceRange: input.priceRange,
      startingPriceEtb: input.startingPriceEtb,
      phone: input.phone,
      email: input.email,
      area: input.area,
      services: input.services,
      media: input.media,
      videos: input.videos ?? [],
      status: input.status ?? "active",
      applicationStatus: input.applicationStatus ?? "approved",
    });

    const [updated] = await db
      .update(vendors)
      .set({
        reviewNote: input.reviewNote ?? null,
        verified: input.verified ?? false,
        boostStatus,
        boostScore: input.boostScore ?? 0,
        boostExpiresAt,
        updatedAt: new Date(),
      })
      .where(eq(vendors.id, created.id))
      .returning();

    return updated;
  }

  const mergedMedia = Array.from(
    new Set([...(Array.isArray(existing.media) ? existing.media : []), ...input.media])
  );
  const mergedVideos = Array.from(
    new Set([...(Array.isArray(existing.videos) ? existing.videos : []), ...(input.videos ?? [])])
  );

  // Preserve admin-moderated status/applicationStatus/reviewNote if already in DB
  const [updated] = await db
    .update(vendors)
    .set({
      ownerId: input.ownerId,
      category: input.category,
      description: input.description,
      priceRange: input.priceRange,
      startingPriceEtb: input.startingPriceEtb,
      phone: input.phone,
      email: input.email,
      area: input.area,
      services: input.services,
      media: mergedMedia,
      videos: mergedVideos,
      verified: input.verified ?? existing.verified,
      boostStatus,
      boostScore: input.boostScore ?? existing.boostScore,
      boostExpiresAt: boostExpiresAt ?? existing.boostExpiresAt,
      updatedAt: new Date(),
    })
    .where(eq(vendors.id, existing.id))
    .returning();

  return updated;
}

async function ensurePlatformSettings() {
  const db = getDb();
  await db
    .insert(platformSettings)
    .values({
      id: "default",
      defaultSettlementMode: "direct_to_venue",
      defaultCommissionType: "percentage",
      defaultCommissionValue: 3,
      defaultCommissionBasis: "subtotal",
      annualVenueSubscriptionEtb: 12000,
      annualVendorSubscriptionEtb: 6000,
      premiumBoostPriceEtb: 2500,
      premiumBoostDurationDays: 30,
      initialVenueCreditEtb: 10000,
      initialVendorCreditEtb: 10000,
      relistingFloorEtb: 3000,
      lowCreditThresholdEtb: 2500,
      minCreditTopupEtb: 1000,
      venueMinPriceFloorPct: 80,
      vendorMinPriceFloorPct: 70,
      checkoutHoldMinutes: 10,
      paymentVerificationSlaHours: 24,
      onboardingGraceDays: 120,
      platformTelebirrMerchantCode: "YABOTA-MERCHANT",
      platformTelebirrPhone: "+251911000000",
      platformCbeAccountNumber: "1000000000000",
      platformCbeAccountHolder: "Yabota Events PLC",
    })
    .onConflictDoNothing();
}

async function upsertPayoutAccount(input: {
  venueId: string;
  provider: PayoutAccountProvider;
  accountHolderName: string;
  accountNumber: string;
  merchantCode?: string | null;
  isPrimary: boolean;
  verified: boolean;
  verifiedById?: string | null;
}): Promise<VenuePayoutAccount> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(venuePayoutAccounts)
    .where(
      and(
        eq(venuePayoutAccounts.venueId, input.venueId),
        eq(venuePayoutAccounts.provider, input.provider),
        eq(venuePayoutAccounts.accountNumber, input.accountNumber)
      )
    )
    .limit(1);

  let row: VenuePayoutAccount;
  if (!existing) {
    const [created] = await db
      .insert(venuePayoutAccounts)
      .values({
        venueId: input.venueId,
        provider: input.provider,
        accountHolderName: input.accountHolderName,
        accountNumber: input.accountNumber,
        merchantCode: input.merchantCode ?? null,
        isPrimary: input.isPrimary,
        verified: input.verified,
        verifiedById: input.verified ? input.verifiedById ?? null : null,
      })
      .returning();
    row = created;
  } else {
    const [updated] = await db
      .update(venuePayoutAccounts)
      .set({
        accountHolderName: input.accountHolderName,
        merchantCode: input.merchantCode ?? null,
        isPrimary: input.isPrimary,
        verified: input.verified,
        verifiedById: input.verified ? input.verifiedById ?? null : existing.verifiedById,
        updatedAt: new Date(),
      })
      .where(eq(venuePayoutAccounts.id, existing.id))
      .returning();
    row = updated;
  }

  await db
    .insert(partnerReceivingAccounts)
    .values({
      id: row.id,
      partnerType: "venue",
      partnerId: input.venueId,
      provider: input.provider,
      accountHolderName: input.accountHolderName,
      accountNumber: input.accountNumber,
      isPrimary: input.isPrimary,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: partnerReceivingAccounts.id,
      set: {
        provider: input.provider,
        accountHolderName: input.accountHolderName,
        accountNumber: input.accountNumber,
        isPrimary: input.isPrimary,
        isActive: true,
        updatedAt: new Date(),
      },
    });

  return row;
}

async function ensureReceivingAccount(input: {
  partnerType: PartnerType;
  partnerId: string;
  provider: PayoutAccountProvider;
  bankName?: string | null;
  accountHolderName: string;
  accountNumber: string;
  isPrimary?: boolean;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(partnerReceivingAccounts)
    .where(
      and(
        eq(partnerReceivingAccounts.partnerType, input.partnerType),
        eq(partnerReceivingAccounts.partnerId, input.partnerId),
        eq(partnerReceivingAccounts.isActive, true)
      )
    )
    .limit(1);

  if (existing) return existing;

  const [created] = await db
    .insert(partnerReceivingAccounts)
    .values({
      partnerType: input.partnerType,
      partnerId: input.partnerId,
      provider: input.provider,
      bankName: input.bankName ?? null,
      accountHolderName: input.accountHolderName,
      accountNumber: input.accountNumber,
      isPrimary: input.isPrimary ?? true,
      isActive: true,
    })
    .returning();
  return created;
}

async function ensureSeedCreditWallet(input: {
  partnerType: PartnerType;
  partnerId: string;
  balanceEtb: number;
  isCreditListed: boolean;
  promoGrantedEtb?: number;
  totalCommissionDeductedEtb?: number;
  lowCreditAlertedAt?: Date | null;
  delistedAlertedAt?: Date | null;
  note: string;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(partnerCreditWallets)
    .where(
      and(
        eq(partnerCreditWallets.partnerType, input.partnerType),
        eq(partnerCreditWallets.partnerId, input.partnerId)
      )
    )
    .limit(1);

  if (existing) return existing;

  const promoGranted = input.promoGrantedEtb ?? 10000;
  const deducted = input.totalCommissionDeductedEtb ?? Math.max(0, promoGranted - input.balanceEtb);

  const [wallet] = await db
    .insert(partnerCreditWallets)
    .values({
      partnerType: input.partnerType,
      partnerId: input.partnerId,
      balanceEtb: input.balanceEtb,
      promoGrantedEtb: promoGranted,
      totalTopupEtb: 0,
      totalCommissionDeductedEtb: deducted,
      isCreditListed: input.isCreditListed,
      lowCreditAlertedAt: input.lowCreditAlertedAt ?? null,
      delistedAlertedAt: input.delistedAlertedAt ?? null,
    })
    .returning();

  await db
    .insert(partnerCreditLedger)
    .values({
      walletId: wallet.id,
      partnerType: input.partnerType,
      partnerId: input.partnerId,
      entryType: "initial_grant",
      amountEtb: promoGranted,
      balanceAfterEtb: promoGranted,
      idempotencyKey: `initial_grant:${input.partnerType}:${input.partnerId}`,
      note: "Starter promotional commission credit grant",
    })
    .onConflictDoNothing();

  if (deducted > 0) {
    await db
      .insert(partnerCreditLedger)
      .values({
        walletId: wallet.id,
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        entryType:
          input.partnerType === "venue"
            ? "booking_commission_debit"
            : "vendor_commission_debit",
        amountEtb: -deducted,
        balanceAfterEtb: input.balanceEtb,
        idempotencyKey: `seed_deduct:${input.partnerType}:${input.partnerId}`,
        note: input.note,
      })
      .onConflictDoNothing();
  }

  return wallet;
}

async function ensureModerationRule(input: {
  name: string;
  ruleType: "keyword" | "regex" | "allowlist";
  pattern: string;
  action: "warn_and_flag" | "redact_and_warn" | "block_message";
  description: string;
  createdById: string;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(chatModerationRules)
    .where(eq(chatModerationRules.name, input.name))
    .limit(1);
  if (existing) return existing;
  const [created] = await db
    .insert(chatModerationRules)
    .values({
      name: input.name,
      ruleType: input.ruleType,
      pattern: input.pattern,
      action: input.action,
      description: input.description,
      isActive: true,
      createdById: input.createdById,
    })
    .returning();
  return created;
}

async function ensureSubscription(input: {
  partnerType: PartnerType;
  partnerId: string;
  status: SubscriptionStatus;
  annualFeeEtb: number;
  notes?: string;
}) {
  const db = getDb();
  await db
    .insert(subscriptions)
    .values({
      partnerType: input.partnerType,
      partnerId: input.partnerId,
      status: input.status,
      annualFeeEtb: input.annualFeeEtb,
      currentPeriodStart: getRelativeDate(-15, 0, 0),
      currentPeriodEnd: getRelativeDate(350, 23, 59),
      notes: input.notes ?? null,
    })
    .onConflictDoNothing();
}

async function ensureBooking(input: {
  venue: Venue;
  customerId: string;
  hallIds: string[];
  pkg: VenuePackage;
  startTime: Date;
  endTime: Date;
  guestCount: number;
  notes: string;
  confirmWithManagerId?: string;
  cancelWithReason?: string;
  amountPaidEtb?: number;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.customerId, input.customerId),
        eq(bookings.venueId, input.venue.id),
        eq(bookings.notes, input.notes)
      )
    )
    .limit(1);

  const computedUnitPrice = input.pkg.priceEtb;
  const computedSubtotal =
    input.pkg.pricingModel === "per_guest"
      ? input.pkg.priceEtb * Math.max(1, input.guestCount)
      : input.pkg.priceEtb;
  const computedDeposit =
    input.venue.depositType === "fixed"
      ? Math.min(computedSubtotal, Math.max(0, input.venue.depositValue))
      : Math.round(
          (computedSubtotal * Math.min(100, Math.max(0, input.venue.depositValue))) / 100
        );
  const settlementSnapshot: SettlementMode =
    input.venue.settlementMode ?? "platform_collected";

  if (existing) {
    if (existing.subtotalEtb === 0 || !existing.packageId) {
      const targetPaid =
        input.amountPaidEtb ??
        (existing.status === "confirmed" ? computedDeposit : existing.amountPaidEtb);
      const [patched] = await db
        .update(bookings)
        .set({
          packageId: input.pkg.id,
          packageName: input.pkg.name,
          unitPriceEtb: computedUnitPrice,
          subtotalEtb: computedSubtotal,
          depositRequiredEtb: computedDeposit,
          settlementModeSnapshot: existing.settlementModeSnapshot ?? settlementSnapshot,
          amountPaidEtb: Math.max(existing.amountPaidEtb, targetPaid),
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, existing.id))
        .returning();
      return patched;
    }
    return existing;
  }

  try {
    let created = await createBooking({
      venueId: input.venue.id,
      customerId: input.customerId,
      hallIds: input.hallIds,
      packageId: input.pkg.id,
      startTime: input.startTime,
      endTime: input.endTime,
      guestCount: input.guestCount,
      notes: input.notes,
    });

    if (input.confirmWithManagerId) {
      await confirmBooking({
        bookingId: created.id,
        callerId: input.confirmWithManagerId,
      });
    } else if (input.cancelWithReason) {
      await cancelBooking({
        bookingId: created.id,
        callerId: input.customerId,
        reason: input.cancelWithReason,
      });
    }

    if (input.amountPaidEtb && input.amountPaidEtb > 0) {
      await db
        .update(bookings)
        .set({ amountPaidEtb: input.amountPaidEtb, updatedAt: new Date() })
        .where(eq(bookings.id, created.id));
    }

    const [latest] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, created.id))
      .limit(1);
    return latest ?? created;
  } catch (err: any) {
    console.warn(`Booking skipped (${err.message})`);
    return null;
  }
}

async function ensureSlotBlock(input: {
  hallId: string;
  managerId: string;
  startTime: Date;
  endTime: Date;
  reason: string;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(slotClaims)
    .where(
      and(
        eq(slotClaims.hallId, input.hallId),
        eq(slotClaims.claimType, "block"),
        eq(slotClaims.reason, input.reason),
        eq(slotClaims.status, "active")
      )
    )
    .limit(1);

  if (existing) {
    return existing;
  }

  try {
    return await createSlotBlock(input);
  } catch (err: any) {
    console.warn(`SlotBlock skipped (${err.message})`);
    return null;
  }
}

async function ensureInquiry(input: {
  venueId: string;
  customerId: string;
  subject: string;
  initialMessage: string;
  followUps?: { senderId: string; content: string }[];
}) {
  const db = getDb();
  let [conv] = await db
    .select()
    .from(inquiryConversations)
    .where(
      and(
        eq(inquiryConversations.venueId, input.venueId),
        eq(inquiryConversations.customerId, input.customerId),
        eq(inquiryConversations.subject, input.subject)
      )
    )
    .limit(1);

  if (conv) {
    return conv;
  }

  conv = await createConversation({
    venueId: input.venueId,
    customerId: input.customerId,
    subject: input.subject,
    initialMessage: input.initialMessage,
  });

  if (input.followUps) {
    for (const f of input.followUps) {
      await sendMessage({
        conversationId: conv.id,
        senderId: f.senderId,
        content: f.content,
      });
    }
  }

  return conv;
}

async function ensureTicket(input: {
  authorId: string;
  category: "venue_verification" | "booking_dispute" | "billing" | "technical" | "other";
  subject: string;
  message: string;
  statusUpdate?: {
    callerId: string;
    status: "open" | "in_progress" | "resolved";
    adminNotes?: string;
  };
}) {
  const db = getDb();
  let [ticket] = await db
    .select()
    .from(supportTickets)
    .where(
      and(
        eq(supportTickets.authorId, input.authorId),
        eq(supportTickets.subject, input.subject)
      )
    )
    .limit(1);

  if (!ticket) {
    ticket = await createTicket({
      authorId: input.authorId,
      category: input.category,
      subject: input.subject,
      message: input.message,
    });
  }

  if (input.statusUpdate && ticket.status === "open" && input.statusUpdate.status !== "open") {
    ticket = await updateTicketStatus({
      ticketId: ticket.id,
      callerId: input.statusUpdate.callerId,
      status: input.statusUpdate.status,
      adminNotes: input.statusUpdate.adminNotes,
    });
  }

  return ticket;
}

async function ensurePaymentAndSettlement(input: {
  providerTxnId: string;
  referenceCode: string;
  payerAccountId: string;
  bookingId?: string | null;
  venueId?: string | null;
  partnerType?: PartnerType | null;
  partnerId?: string | null;
  purpose: PaymentPurpose;
  settlementMode: SettlementMode;
  collector: PaymentCollector;
  provider: PaymentProvider;
  amountEtb: number;
  platformFeeEtb: number;
  netVenueAmountEtb: number;
  status: PaymentStatus;
  receiptNote?: string;
  verifiedById?: string | null;
  payoutAccountId?: string | null;
  payoutStatus?: VenuePayoutStatus;
  transferProvider?: string;
  transferReference?: string;
  commissionCollectionMethod?: CommissionCollectionMethod;
  commissionStatus?: CommissionStatus;
  statementId?: string | null;
}) {
  const db = getDb();
  let [txRow] = await db
    .select()
    .from(paymentTransactions)
    .where(eq(paymentTransactions.providerTxnId, input.providerTxnId))
    .limit(1);

  if (!txRow) {
    [txRow] = await db
      .insert(paymentTransactions)
      .values({
        payerAccountId: input.payerAccountId,
        bookingId: input.bookingId ?? null,
        venueId: input.venueId ?? null,
        partnerType: input.partnerType ?? null,
        partnerId: input.partnerId ?? null,
        purpose: input.purpose,
        settlementMode: input.settlementMode,
        collector: input.collector,
        provider: input.provider,
        amountEtb: input.amountEtb,
        platformFeeEtb: input.platformFeeEtb,
        netVenueAmountEtb: input.netVenueAmountEtb,
        referenceCode: input.referenceCode,
        providerTxnId: input.providerTxnId,
        receiptNote: input.receiptNote ?? null,
        status: input.status,
        verifiedById: input.status === "succeeded" ? input.verifiedById ?? null : null,
        verifiedAt: input.status === "succeeded" ? getRelativeDate(-2, 14, 0) : null,
      })
      .returning();
  }

  if (
    input.bookingId &&
    input.venueId &&
    input.purpose === "booking_deposit" &&
    input.status === "succeeded"
  ) {
    const [existingLedger] = await db
      .select()
      .from(commissionLedger)
      .where(eq(commissionLedger.bookingId, input.bookingId))
      .limit(1);

    if (!existingLedger && input.platformFeeEtb > 0) {
      await db.insert(commissionLedger).values({
        venueId: input.venueId,
        bookingId: input.bookingId,
        paymentTransactionId: txRow.id,
        grossBaseEtb: input.amountEtb,
        commissionType: "percentage",
        commissionValue: 5,
        commissionEtb: input.platformFeeEtb,
        collectionMethod: input.commissionCollectionMethod ?? "withheld_from_payout",
        status: input.commissionStatus ?? "settled",
        statementId: input.statementId ?? null,
      });
    }

    if (input.settlementMode === "platform_collected") {
      const [existingPayout] = await db
        .select()
        .from(venuePayouts)
        .where(eq(venuePayouts.paymentTransactionId, txRow.id))
        .limit(1);

      if (!existingPayout) {
        const payoutStatus = input.payoutStatus ?? "pending_payout";
        await db.insert(venuePayouts).values({
          venueId: input.venueId,
          bookingId: input.bookingId,
          paymentTransactionId: txRow.id,
          payoutAccountId: input.payoutAccountId ?? null,
          grossCollectedEtb: input.amountEtb,
          commissionWithheldEtb: input.platformFeeEtb,
          netPayoutEtb: input.netVenueAmountEtb,
          status: payoutStatus,
          transferProvider: payoutStatus === "paid" ? input.transferProvider ?? "CBE" : null,
          transferReference: payoutStatus === "paid" ? input.transferReference ?? null : null,
          disbursedById: payoutStatus === "paid" ? input.verifiedById ?? null : null,
          disbursedAt: payoutStatus === "paid" ? getRelativeDate(-1, 16, 0) : null,
          notes:
            payoutStatus === "paid"
              ? "Disbursed to verified primary venue account"
              : "Awaiting weekly disbursement batch",
        });
      }
    }
  }

  return txRow;
}

async function ensureFeeStatement(input: {
  partnerType: PartnerType;
  partnerId: string;
  totalAmountEtb: number;
  paidAmountEtb: number;
  status: FeeStatementStatus;
  notes: string;
}): Promise<FeeStatementRow> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(feeStatements)
    .where(
      and(
        eq(feeStatements.partnerType, input.partnerType),
        eq(feeStatements.partnerId, input.partnerId),
        eq(feeStatements.notes, input.notes)
      )
    )
    .limit(1);

  if (existing) {
    return existing;
  }

  const [created] = await db
    .insert(feeStatements)
    .values({
      partnerType: input.partnerType,
      partnerId: input.partnerId,
      periodStart: getRelativeDate(-30, 0, 0),
      periodEnd: getRelativeDate(0, 23, 59),
      totalAmountEtb: input.totalAmountEtb,
      paidAmountEtb: input.paidAmountEtb,
      status: input.status,
      notes: input.notes,
    })
    .returning();

  return created;
}

async function ensureVendorInquiry(input: {
  vendorId: string;
  customerId: string;
  eventDate: string;
  detail: string;
  status: VendorInquiryStatus;
  response?: string | null;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(vendorInquiries)
    .where(
      and(
        eq(vendorInquiries.vendorId, input.vendorId),
        eq(vendorInquiries.customerId, input.customerId),
        eq(vendorInquiries.detail, input.detail)
      )
    )
    .limit(1);

  if (existing) {
    return existing;
  }

  const [created] = await db
    .insert(vendorInquiries)
    .values({
      vendorId: input.vendorId,
      customerId: input.customerId,
      eventDate: input.eventDate,
      detail: input.detail,
      status: input.status,
      response: input.response ?? null,
    })
    .returning();

  return created;
}

async function ensureSavedVenue(accountId: string, venueId: string) {
  const db = getDb();
  await db.insert(savedVenues).values({ accountId, venueId }).onConflictDoNothing();
}

async function ensureSavedVendor(accountId: string, vendorId: string) {
  const db = getDb();
  await db.insert(savedVendors).values({ accountId, vendorId }).onConflictDoNothing();
}

async function ensureNotification(input: {
  accountId: string;
  kind: string;
  title: string;
  body: string;
  href?: string | null;
  read?: boolean;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.accountId, input.accountId),
        eq(notifications.kind, input.kind),
        eq(notifications.title, input.title)
      )
    )
    .limit(1);

  if (existing) {
    return existing;
  }

  const [created] = await db
    .insert(notifications)
    .values({
      accountId: input.accountId,
      kind: input.kind,
      title: input.title,
      body: input.body,
      href: input.href ?? null,
      readAt: input.read ? getRelativeDate(-1, 10, 0) : null,
    })
    .returning();

  return created;
}

// ==========================================
// Main Seeder (100% Idempotent Upsert Flow)
// ==========================================

async function main() {
  console.log("🌱 Starting Addis Gathering Full-Schema Idempotent Upsert Seeding...\n");

  // 0. Singleton Platform Settings
  await ensurePlatformSettings();
  console.log("✓ Platform settlement & monetization defaults ensured");

  // 1. Platform Admins (1 Super Admin + 2 Operations Concierge Staff)
  console.log("\n👤 Upserting Platform Admins & Ops Concierge Staff...");
  const admin = await upsertAccount({
    name: "Addis Administrator",
    phone: "+251911000000",
    email: "admin@addisgathering.com",
    role: "super_admin",
    telegramId: "tg_admin",
    password: "password123",
  });
  const opsSelam = await upsertAccount({
    name: "Selam Tadesse",
    phone: "+251911000101",
    email: "selam.ops@addisgathering.com",
    role: "ops_admin",
    telegramId: "tg_ops_selam",
    password: "password123",
  });
  const opsBiniam = await upsertAccount({
    name: "Biniam Alemu",
    phone: "+251911000102",
    email: "biniam.ops@addisgathering.com",
    role: "ops_admin",
    telegramId: "tg_ops_biniam",
    password: "password123",
  });
  console.log(`✓ Platform Staff ready: ${admin.name}, ${opsSelam.name}, ${opsBiniam.name}`);

  // 2. Venue Managers, 14 Venues, 29 Halls, and 28 Packages
  console.log("\n🏨 Upserting Venue Managers, Venues, Halls & Packages...");

  // 2.1 Skylight Grand Hotel
  const mgrAbebe = await upsertAccount({
    name: "Abebe Kebede",
    phone: "+251911223344",
    email: "banquets@skylightaddis.com",
    role: "venue_manager",
    telegramId: "tg_mgr_a",
    password: "password123",
  });
  const venueSkylight = await upsertVenue({
    managerId: mgrAbebe.id,
    name: "Skylight Grand Hotel",
    area: "Bole",
    type: "Hotel ballroom",
    description:
      "Premier 5-star venue near Bole International Airport featuring luxury banquet halls, expansive terraces, and state-of-the-art audiovisual support.",
    contactPhone: "+251911223344",
    contactEmail: "banquets@skylightaddis.com",
    amenities: [
      "Valet Parking (500+ cars)",
      "High-Speed Wi-Fi",
      "Full Stage & Pro Lighting",
      "VIP Changing Rooms",
      "Backup Generators",
    ],
    policies: "Outside catering not permitted. Acoustic curfews at 23:00 for outdoor terraces.",
    photos: ["/images/landing.jpg", "/images/landingtwo.jpg"],
    startingPriceEtb: 280000,
    depositType: "percentage",
    depositValue: 30,
    managementMode: "co_managed",
    settlementMode: "platform_collected",
    verified: true,
    boostStatus: "boosted",
    boostScore: 100,
  });
  const hallSkylight1 = await upsertHall(mgrAbebe.id, {
    venueId: venueSkylight.id,
    name: "Imperial Ballroom",
    capacity: 1200,
    setting: "indoor",
    notes: "Divisible into 3 sound-isolated salons. Pillarless hall with 8m ceiling height.",
    pricePerDayEtb: 480000,
    morningPriceEtb: 260000,
    eveningPriceEtb: 340000,
  });
  const hallSkylight2 = await upsertHall(mgrAbebe.id, {
    venueId: venueSkylight.id,
    name: "Sky Deck Pavilion",
    capacity: 400,
    setting: "covered-outdoor",
    notes: "Panoramic city views over Bole with automated retractable glass canopy.",
    pricePerDayEtb: 280000,
    morningPriceEtb: 160000,
    eveningPriceEtb: 210000,
  });
  const hallSkylight3 = await upsertHall(mgrAbebe.id, {
    venueId: venueSkylight.id,
    name: "Bole Executive Boardroom",
    capacity: 60,
    setting: "indoor",
    notes: "Executive conferencing with dual 85-inch screens and wireless presentation matrix.",
    pricePerDayEtb: 75000,
    morningPriceEtb: 45000,
    eveningPriceEtb: 52000,
  });
  const pkgSkylightRoyal = await upsertVenuePackage({
    venueId: venueSkylight.id,
    hallId: hallSkylight1.id,
    name: "Imperial Wedding Banquet",
    description:
      "Full-day ballroom exclusivity, bridal preparation suite, live Ethiopian coffee ceremony station, and LED stage backdrop.",
    pricingModel: "flat",
    priceEtb: 480000,
    minGuests: 300,
    maxGuests: 1200,
    sortOrder: 1,
  });
  const pkgSkylightForum = await upsertVenuePackage({
    venueId: venueSkylight.id,
    name: "International Summit & Coffee Breaks",
    description:
      "Per-delegate international conference catering including morning pastries, buffet lunch, and afternoon tea service.",
    pricingModel: "per_guest",
    priceEtb: 2400,
    minGuests: 40,
    maxGuests: 1000,
    sortOrder: 2,
  });

  // 2.2 Bellevue Hotel
  const mgrKebede = await upsertAccount({
    name: "Kebede Tadesse",
    phone: "+251911999902",
    email: "events@bellevueaddis.com",
    role: "venue_manager",
    telegramId: "tg_mgr_b",
    password: "password123",
  });
  const venueBellevue = await upsertVenue({
    managerId: mgrKebede.id,
    name: "Bellevue Hotel",
    area: "Central Megenagna",
    type: "Hotel ballroom",
    description:
      "Located uphill from Diaspora Square, Bellevue hosts celebrations, weddings, and conferences with scenic hilltop views.",
    contactPhone: "+251911999902",
    contactEmail: "events@bellevueaddis.com",
    amenities: ["Parking for 60 cars", "Dedicated Catering Staff", "Sound System", "Elevator Access"],
    policies: "Flammable items and outside draft tella prohibited. No outside catering.",
    photos: ["/images/bellevue.jpg"],
    startingPriceEtb: 145000,
    depositType: "percentage",
    depositValue: 25,
    managementMode: "co_managed",
    settlementMode: "platform_collected",
    verified: true,
  });
  const hallBellevue1 = await upsertHall(mgrKebede.id, {
    venueId: venueBellevue.id,
    name: "Diaspora Ballroom",
    capacity: 350,
    setting: "indoor",
    notes: "Warm crystal chandeliers, hardwood dance floor, and direct bridal suite entrance.",
    pricePerDayEtb: 185000,
    morningPriceEtb: 110000,
    eveningPriceEtb: 145000,
  });
  const hallBellevue2 = await upsertHall(mgrKebede.id, {
    venueId: venueBellevue.id,
    name: "Hillside Terrace Garden",
    capacity: 200,
    setting: "uncovered-outdoor",
    notes: "Landscaped hillside garden overlooking Megenagna valley, ideal for daytime receptions.",
    pricePerDayEtb: 145000,
    morningPriceEtb: 90000,
    eveningPriceEtb: 115000,
  });
  const pkgBellevueBanquet = await upsertVenuePackage({
    venueId: venueBellevue.id,
    hallId: hallBellevue1.id,
    name: "Hilltop Celebration Hall & Dinner",
    description:
      "Full evening ballroom buyout with stage lighting, bridal room, and three-course Ethiopian & continental dinner service.",
    pricingModel: "per_guest",
    priceEtb: 1650,
    minGuests: 80,
    maxGuests: 350,
    sortOrder: 1,
  });
  await upsertVenuePackage({
    venueId: venueBellevue.id,
    hallId: hallBellevue2.id,
    name: "Garden Luncheon Package",
    description: "Covered outdoor setup with buffet luncheon and live acoustic sound support.",
    pricingModel: "flat",
    priceEtb: 145000,
    minGuests: 50,
    maxGuests: 200,
    sortOrder: 2,
  });

  // 2.3 Tor Hailoch Golf Club (direct_to_venue showcase)
  const mgrTigist = await upsertAccount({
    name: "Tigist Haile",
    phone: "+251911334455",
    email: "events@torhailochgolf.com",
    role: "venue_manager",
    telegramId: "tg_mgr_c",
    password: "password123",
  });
  const venueGolf = await upsertVenue({
    managerId: mgrTigist.id,
    name: "Tor Hailoch Golf Club",
    area: "Tor Hailoch",
    type: "Garden venue",
    description:
      "Sprawling natural green lawns in Tor Hailoch for grand cultural weddings, massive banquets, and outdoor music showcases.",
    contactPhone: "+251911334455",
    contactEmail: "events@torhailochgolf.com",
    amenities: [
      "200+ Car Parking",
      "Outside Catering Permitted",
      "Open Fairway Lawns",
      "Tent & Gazebo Rentals",
    ],
    policies: "Outside catering permitted with a 400 ETB per plate kitchen surcharge.",
    photos: ["/images/Golf.jpg"],
    startingPriceEtb: 195000,
    depositType: "percentage",
    depositValue: 25,
    managementMode: "self_managed",
    settlementMode: "direct_to_venue",
    verified: true,
  });
  const hallGolf1 = await upsertHall(mgrTigist.id, {
    venueId: venueGolf.id,
    name: "Fairway Grand Lawn",
    capacity: 2500,
    setting: "uncovered-outdoor",
    notes: "Main tournament-grade lawn capable of hosting large marquees and full festival setups.",
    pricePerDayEtb: 390000,
    morningPriceEtb: 220000,
    eveningPriceEtb: 290000,
  });
  const hallGolf2 = await upsertHall(mgrTigist.id, {
    venueId: venueGolf.id,
    name: "Clubhouse Banquet Pavilion",
    capacity: 500,
    setting: "covered-outdoor",
    notes: "Sheltered permanent pavilion with open garden verandas and rustic stone fireplaces.",
    pricePerDayEtb: 210000,
    morningPriceEtb: 125000,
    eveningPriceEtb: 165000,
  });
  const pkgGolfGala = await upsertVenuePackage({
    venueId: venueGolf.id,
    hallId: hallGolf1.id,
    name: "Grand Fairway Marquee Grounds",
    description:
      "Exclusive fairway lawn access for large cultural weddings, graduations, and charity concerts with perimeter security and generator backup.",
    pricingModel: "flat",
    priceEtb: 390000,
    minGuests: 400,
    maxGuests: 2500,
    sortOrder: 1,
  });
  const pkgGolfClubhouse = await upsertVenuePackage({
    venueId: venueGolf.id,
    hallId: hallGolf2.id,
    name: "Clubhouse Pavilion Reception",
    description: "Covered garden pavilion rental with setup crew and 200-vehicle guarded parking.",
    pricingModel: "flat",
    priceEtb: 210000,
    minGuests: 120,
    maxGuests: 500,
    sortOrder: 2,
  });

  // 2.4 Harmony Hotel & Suites
  const mgrDawitMgr = await upsertAccount({
    name: "Dawit Zeleke",
    phone: "+251911556677",
    email: "banquet@harmonyaddis.com",
    role: "venue_manager",
    telegramId: "tg_mgr_d",
    password: "password123",
  });
  const venueHarmony = await upsertVenue({
    managerId: mgrDawitMgr.id,
    name: "Harmony Hotel & Suites",
    area: "Bole Medhanialem",
    type: "Hotel ballroom",
    description:
      "Bustling central venue across from Medhanialem Cathedral, popular for corporate gatherings, banquets, and social dinners.",
    contactPhone: "+251911556677",
    contactEmail: "banquet@harmonyaddis.com",
    amenities: [
      "Underground Parking",
      "Integrated Translation Booths",
      "Buffet Stations",
      "High-Tech AV",
    ],
    policies: "Music permitted until 00:00 midnight.",
    photos: ["/images/landingtwo.jpg"],
    startingPriceEtb: 165000,
    depositType: "percentage",
    depositValue: 25,
    managementMode: "co_managed",
    settlementMode: "platform_collected",
    verified: true,
  });
  const hallHarmony1 = await upsertHall(mgrDawitMgr.id, {
    venueId: venueHarmony.id,
    name: "Abyssinia Ballroom",
    capacity: 500,
    setting: "indoor",
    notes: "Central ballroom equipped with acoustic wall paneling and professional stage.",
    pricePerDayEtb: 240000,
    morningPriceEtb: 140000,
    eveningPriceEtb: 185000,
  });
  const hallHarmony2 = await upsertHall(mgrDawitMgr.id, {
    venueId: venueHarmony.id,
    name: "Sheba Garden Terrace",
    capacity: 150,
    setting: "covered-outdoor",
    notes: "Rooftop terrace garden featuring custom glass pergolas.",
    pricePerDayEtb: 135000,
    morningPriceEtb: 80000,
    eveningPriceEtb: 105000,
  });
  const pkgHarmonyForum = await upsertVenuePackage({
    venueId: venueHarmony.id,
    hallId: hallHarmony1.id,
    name: "Executive Forum & Buffet Delegate",
    description:
      "Simultaneous translation booth readiness, wireless microphones, hot lunch buffet, and two coffee breaks per guest.",
    pricingModel: "per_guest",
    priceEtb: 1900,
    minGuests: 80,
    maxGuests: 500,
    sortOrder: 1,
  });
  await upsertVenuePackage({
    venueId: venueHarmony.id,
    hallId: hallHarmony2.id,
    name: "Medhanialem Terrace Evening",
    description: "Glass-pergola evening reception for bridal showers, birthdays, and cocktails.",
    pricingModel: "flat",
    priceEtb: 165000,
    minGuests: 40,
    maxGuests: 150,
    sortOrder: 2,
  });

  // 2.5 Vibes Hotel and Spa
  const mgrVibes = await upsertAccount({
    name: "Tewodros Kassahun",
    phone: "+251911999903",
    email: "events@vibesaddis.com",
    role: "venue_manager",
    password: "password123",
  });
  const venueVibes = await upsertVenue({
    managerId: mgrVibes.id,
    name: "Vibes Hotel and Spa",
    area: "22 to Megenagna",
    type: "Hotel ballroom",
    description:
      "Vibes Hotel and Spa is on the road from 22 to Megenagna, at the turn to the condominium entrance. It accommodates 20–300 guests and hosts birthdays through small-scale concerts.",
    contactPhone: "+251911999903",
    contactEmail: "events@vibesaddis.com",
    amenities: [
      "Parking for 50 cars",
      "Three hall options",
      "Three catering options",
      "Birthdays and small-scale concerts",
    ],
    policies:
      "Flammable items and Tella (traditional Ethiopian beer) are prohibited. Beer and soft drinks are excluded; other beverages may be brought in with a corkage fee.",
    photos: ["/images/vibeshotel.jpg"],
    startingPriceEtb: 95000,
    managementMode: "concierge_managed",
    verified: true,
  });
  const hallVibes1 = await upsertHall(mgrVibes.id, {
    venueId: venueVibes.id,
    name: "Diamond Ballroom",
    capacity: 300,
    setting: "indoor",
    notes: "Elegant crystal fixtures, full acoustic wall treatment, and sound booth.",
    pricePerDayEtb: 145000,
    morningPriceEtb: 85000,
    eveningPriceEtb: 115000,
  });
  await upsertHall(mgrVibes.id, {
    venueId: venueVibes.id,
    name: "Special Salon",
    capacity: 120,
    setting: "indoor",
    notes: "Intimate hall ideal for bridal showers, birthdays, and private dinners.",
    pricePerDayEtb: 95000,
    morningPriceEtb: 55000,
    eveningPriceEtb: 75000,
  });
  await upsertVenuePackage({
    venueId: venueVibes.id,
    hallId: hallVibes1.id,
    name: "Diamond Evening Celebration",
    description: "In-house dinner buffet, sound control booth, and mood lighting setup.",
    pricingModel: "per_guest",
    priceEtb: 1550,
    minGuests: 60,
    maxGuests: 300,
    sortOrder: 1,
  });
  await upsertVenuePackage({
    venueId: venueVibes.id,
    name: "Boutique Salon Full Day",
    description: "Private salon hire ideal for bridal showers, birthdays, and family dinners.",
    pricingModel: "flat",
    priceEtb: 95000,
    minGuests: 20,
    maxGuests: 120,
    sortOrder: 2,
  });

  // 2.6 Kaleb Hotel
  const mgrKaleb = await upsertAccount({
    name: "Almaz Bekele",
    phone: "+251911999904",
    email: "banquets@kalebhotel.et",
    role: "venue_manager",
    password: "password123",
  });
  const venueKaleb = await upsertVenue({
    managerId: mgrKaleb.id,
    name: "Kaleb Hotel",
    area: "Bole / Edna Mall",
    type: "Hotel ballroom",
    description:
      "Kaleb Hotel is just inside from Edna Mall, next to Harmony Hotel. It provides tables, chairs, a stage, a projector, and a sound system for weddings, bridal showers, engagements, graduations, birthdays, and meetings.",
    contactPhone: "+251911999904",
    contactEmail: "banquets@kalebhotel.et",
    amenities: [
      "Parking for 30–50 cars",
      "Tables and chairs",
      "Stage, projector, and sound system",
      "Three hall options",
    ],
    policies:
      "Outside catering is allowed with a corkage fee. Meetings cost 1,350 ETB for a full day or 1,100 ETB for a half day. Events end by 10:00 PM (4:00 LT). Tella and flammable items are prohibited. Book at least one month in advance.",
    photos: ["/images/kaleb.jpg"],
    startingPriceEtb: 110000,
    managementMode: "co_managed",
    verified: true,
  });
  const hallKaleb1 = await upsertHall(mgrKaleb.id, {
    venueId: venueKaleb.id,
    name: "Grand Edna Hall",
    capacity: 250,
    setting: "indoor",
    notes: "Complete banquet hall with stage, professional projector, and surround sound.",
    pricePerDayEtb: 150000,
    morningPriceEtb: 90000,
    eveningPriceEtb: 120000,
  });
  await upsertHall(mgrKaleb.id, {
    venueId: venueKaleb.id,
    name: "Bole Conference Suite",
    capacity: 80,
    setting: "indoor",
    notes: "Equipped boardroom for presentations, meetings, and intimate gatherings.",
    pricePerDayEtb: 75000,
    morningPriceEtb: 45000,
    eveningPriceEtb: 58000,
  });
  const pkgKalebBanquet = await upsertVenuePackage({
    venueId: venueKaleb.id,
    hallId: hallKaleb1.id,
    name: "Edna Hall Banquet & Stage",
    description: "Includes dressed tables, banquet chairs, PA system, and stage lighting.",
    pricingModel: "flat",
    priceEtb: 150000,
    minGuests: 60,
    maxGuests: 250,
    sortOrder: 1,
  });
  await upsertVenuePackage({
    venueId: venueKaleb.id,
    name: "Full-Day Corporate Seminar",
    description: "Per-delegate conference lunch, tea breaks, projector, and stationery kit.",
    pricingModel: "per_guest",
    priceEtb: 1350,
    minGuests: 20,
    maxGuests: 120,
    sortOrder: 2,
  });

  // 2.7 Stay Easy Hotel
  const mgrStayEasy = await upsertAccount({
    name: "Mulugeta Assefa",
    phone: "+251911999905",
    email: "info@stayeasyhotel.et",
    role: "venue_manager",
    password: "password123",
  });
  const venueStayEasy = await upsertVenue({
    managerId: mgrStayEasy.id,
    name: "Stay Easy Hotel",
    area: "Addisu Gebeya",
    type: "Hotel ballroom",
    description:
      "Stay Easy Hotel is next to the Total Gas Station in Addisu Gebeya. It hosts weddings, concerts, bridal showers, graduations, birthdays, and meetings.",
    contactPhone: "+251911999905",
    contactEmail: "info@stayeasyhotel.et",
    amenities: ["Parking for 300+ cars", "Tables and chairs", "Stage", "Six or more hall options"],
    policies:
      "Outside catering is not allowed. In-house catering costs 2,000–2,500 ETB per plate. Events end by 10:00 PM (4:00 LT). Tella and flammable items are prohibited. Book at least one month in advance.",
    photos: ["/images/stayeasy.jpg"],
    startingPriceEtb: 220000,
    managementMode: "self_managed",
    verified: true,
  });
  const hallStayEasy1 = await upsertHall(mgrStayEasy.id, {
    venueId: venueStayEasy.id,
    name: "Grand Celebration Hall",
    capacity: 1000,
    setting: "indoor",
    notes: "Massive pillarless celebration hall with dedicated backstage and VIP suite.",
    pricePerDayEtb: 340000,
    morningPriceEtb: 195000,
    eveningPriceEtb: 260000,
  });
  await upsertHall(mgrStayEasy.id, {
    venueId: venueStayEasy.id,
    name: "Terrace Banquet Hall",
    capacity: 300,
    setting: "indoor",
    notes: "Mid-sized hall with private bar setup and exterior terrace access.",
    pricePerDayEtb: 175000,
    morningPriceEtb: 105000,
    eveningPriceEtb: 135000,
  });
  const pkgStayEasyGrand = await upsertVenuePackage({
    venueId: venueStayEasy.id,
    hallId: hallStayEasy1.id,
    name: "Addisu Grand Wedding Buffet",
    description: "In-house Ethiopian & continental feast with backstage suite and 300+ car lot.",
    pricingModel: "per_guest",
    priceEtb: 2200,
    minGuests: 200,
    maxGuests: 1000,
    sortOrder: 1,
  });
  await upsertVenuePackage({
    venueId: venueStayEasy.id,
    name: "Celebration Hall Exclusive",
    description: "Full-day hall charter with stage trussing and generator backup.",
    pricingModel: "flat",
    priceEtb: 340000,
    minGuests: 150,
    maxGuests: 1000,
    sortOrder: 2,
  });

  // 2.8 Sapphire Addis
  const mgrSapphire = await upsertAccount({
    name: "Hiwot Girma",
    phone: "+251911999906",
    email: "events@sapphireaddis.com",
    role: "venue_manager",
    password: "password123",
  });
  const venueSapphire = await upsertVenue({
    managerId: mgrSapphire.id,
    name: "Sapphire Addis",
    area: "Atlas",
    type: "Hotel ballroom",
    description:
      "Sapphire Addis is in front of Tomoca Coffee in Atlas. It hosts weddings, concerts, bridal showers, graduations, birthdays, and meetings.",
    contactPhone: "+251911999906",
    contactEmail: "events@sapphireaddis.com",
    amenities: [
      "Parking for 40+ cars",
      "Tables and chairs",
      "Stage, speakers, and microphone",
      "Five hall options",
    ],
    policies:
      "Outside catering is not allowed. In-house catering costs 2,000–2,500 ETB per plate. Events end by 10:00 PM (4:00 LT). Tella and flammable items are prohibited. Book at least five months in advance.",
    photos: ["/images/sap.jpg"],
    startingPriceEtb: 190000,
    managementMode: "co_managed",
    verified: true,
  });
  const hallSapphire1 = await upsertHall(mgrSapphire.id, {
    venueId: venueSapphire.id,
    name: "Sapphire Crystal Hall",
    capacity: 400,
    setting: "indoor",
    notes: "Luxury ballroom with ornate chandeliers and direct elevator access.",
    pricePerDayEtb: 260000,
    morningPriceEtb: 150000,
    eveningPriceEtb: 195000,
  });
  await upsertHall(mgrSapphire.id, {
    venueId: venueSapphire.id,
    name: "Atlas Executive Lounge",
    capacity: 120,
    setting: "indoor",
    notes: "Cozy private room for receptions, dinners, and small engagements.",
    pricePerDayEtb: 120000,
    morningPriceEtb: 75000,
    eveningPriceEtb: 95000,
  });
  const pkgSapphireCrystal = await upsertVenuePackage({
    venueId: venueSapphire.id,
    hallId: hallSapphire1.id,
    name: "Sapphire Crystal Gala",
    description: "Ornate chandelier hall, full plate service, and dedicated banquet captains.",
    pricingModel: "per_guest",
    priceEtb: 2300,
    minGuests: 100,
    maxGuests: 400,
    sortOrder: 1,
  });
  await upsertVenuePackage({
    venueId: venueSapphire.id,
    name: "Atlas Engagement Suite",
    description: "Private reception space for family melse and engagement evenings.",
    pricingModel: "flat",
    priceEtb: 190000,
    minGuests: 40,
    maxGuests: 120,
    sortOrder: 2,
  });

  // 2.9 De Leopol Hotel (direct_to_venue showcase)
  const mgrDeLeopol = await upsertAccount({
    name: "Yohannes Mengistu",
    phone: "+251911999907",
    email: "sales@deleopolhotel.et",
    role: "venue_manager",
    password: "password123",
  });
  const venueDeLeopol = await upsertVenue({
    managerId: mgrDeLeopol.id,
    name: "De Leopol Hotel",
    area: "Urael",
    type: "Hotel ballroom",
    description:
      "De Leopol Hotel is in Urael, behind Bambis Supermarket. It hosts weddings, concerts, bridal showers, engagements, graduations, birthdays, and meetings.",
    contactPhone: "+251911999907",
    contactEmail: "sales@deleopolhotel.et",
    amenities: ["Parking for 375 cars", "Four hall options", "Four catering options"],
    policies:
      "Outside beverages except beer and soft drinks can be brought in with a corkage fee. Tella and flammable items are prohibited.",
    photos: ["/images/deo.jpg"],
    startingPriceEtb: 240000,
    managementMode: "self_managed",
    settlementMode: "direct_to_venue",
    verified: true,
  });
  const hallDeLeopol1 = await upsertHall(mgrDeLeopol.id, {
    venueId: venueDeLeopol.id,
    name: "Leopol Grand Ballroom",
    capacity: 1000,
    setting: "indoor",
    notes: "Expansive ballroom with private entrance, stage, and integrated lighting.",
    pricePerDayEtb: 360000,
    morningPriceEtb: 210000,
    eveningPriceEtb: 280000,
  });
  await upsertHall(mgrDeLeopol.id, {
    venueId: venueDeLeopol.id,
    name: "Bambis Garden Salon",
    capacity: 350,
    setting: "covered-outdoor",
    notes: "Covered veranda with garden perimeter, ideal for wedding cocktail hours.",
    pricePerDayEtb: 195000,
    morningPriceEtb: 115000,
    eveningPriceEtb: 155000,
  });
  const pkgDeLeopolRoyal = await upsertVenuePackage({
    venueId: venueDeLeopol.id,
    hallId: hallDeLeopol1.id,
    name: "Leopol Royal 1000 Ballroom",
    description: "Private entrance ballroom with integrated lighting and 375-car parking lot.",
    pricingModel: "flat",
    priceEtb: 360000,
    minGuests: 250,
    maxGuests: 1000,
    sortOrder: 1,
  });
  await upsertVenuePackage({
    venueId: venueDeLeopol.id,
    name: "Urael Catering & Hall Package",
    description: "Per-guest gourmet buffet menu including hall seating and stage setup.",
    pricingModel: "per_guest",
    priceEtb: 2100,
    minGuests: 120,
    maxGuests: 1000,
    sortOrder: 2,
  });

  // 2.10 Golden Tulip Addis Ababa Hotel
  const mgrGoldenTulip = await upsertAccount({
    name: "Solomon Worku",
    phone: "+251911999908",
    email: "banqueting@goldentulipaddis.com",
    role: "venue_manager",
    password: "password123",
  });
  const venueGoldenTulip = await upsertVenue({
    managerId: mgrGoldenTulip.id,
    name: "Golden Tulip Addis Ababa Hotel",
    area: "Berhane Adere Mall",
    type: "Hotel ballroom",
    description:
      "Golden Tulip Addis Ababa Hotel is 50 meters inside from Berhane Adere Mall. It hosts birthdays and small-scale concerts.",
    contactPhone: "+251911999908",
    contactEmail: "banqueting@goldentulipaddis.com",
    amenities: [
      "Parking for 70 cars",
      "Seven hall options",
      "Three wedding halls and four meeting halls",
    ],
    policies:
      "Kitfo and Qurt are allowed for outside catering. All types of beverages can be brought in. Flammable items and outside catering are prohibited.",
    photos: ["/images/gold.jpg"],
    startingPriceEtb: 135000,
    managementMode: "concierge_managed",
  });
  const hallGoldenTulip1 = await upsertHall(mgrGoldenTulip.id, {
    venueId: venueGoldenTulip.id,
    name: "Tulip Banquet Salon",
    capacity: 150,
    setting: "indoor",
    notes: "Upscale dining and celebration salon with international audio-video support.",
    pricePerDayEtb: 155000,
    morningPriceEtb: 92000,
    eveningPriceEtb: 125000,
  });
  await upsertHall(mgrGoldenTulip.id, {
    venueId: venueGoldenTulip.id,
    name: "Adere Meeting Hall",
    capacity: 60,
    setting: "indoor",
    notes: "Private executive room for corporate meetings and family dinners.",
    pricePerDayEtb: 85000,
    morningPriceEtb: 50000,
    eveningPriceEtb: 65000,
  });
  await upsertVenuePackage({
    venueId: venueGoldenTulip.id,
    hallId: hallGoldenTulip1.id,
    name: "Tulip Intimate Reception",
    description: "International dining room with AV support and beverage flexibility.",
    pricingModel: "flat",
    priceEtb: 155000,
    minGuests: 40,
    maxGuests: 150,
    sortOrder: 1,
  });
  await upsertVenuePackage({
    venueId: venueGoldenTulip.id,
    name: "Executive Dinner Menu",
    description: "Plated dinner service for diplomacy, birthdays, and executive roundtables.",
    pricingModel: "per_guest",
    priceEtb: 1850,
    minGuests: 20,
    maxGuests: 150,
    sortOrder: 2,
  });

  // 2.11 Elilly International Hotel
  const mgrElilly = await upsertAccount({
    name: "Rahel Berhanu",
    phone: "+251911999909",
    email: "banquet@elillyhotel.com",
    role: "venue_manager",
    password: "password123",
  });
  const venueElilly = await upsertVenue({
    managerId: mgrElilly.id,
    name: "Elilly International Hotel",
    area: "Kazanchis",
    type: "Hotel ballroom",
    description:
      "Elilly International Hotel is in Kazanchis, next to ECA. It hosts weddings, concerts, bridal showers, engagements, graduations, birthdays, and meetings.",
    contactPhone: "+251911999909",
    contactEmail: "banquet@elillyhotel.com",
    amenities: [
      "Parking for 250 cars",
      "Thirteen hall options",
      "Platinum, Gold, and Silver catering",
    ],
    policies: "Tella and flammable items are prohibited.",
    photos: ["/images/eli.jpg"],
    startingPriceEtb: 295000,
    depositType: "percentage",
    depositValue: 30,
    managementMode: "co_managed",
    settlementMode: "platform_collected",
    verified: true,
    boostStatus: "boosted",
    boostScore: 85,
  });
  const hallElilly1 = await upsertHall(mgrElilly.id, {
    venueId: venueElilly.id,
    name: "Queen Sheba Ballroom",
    capacity: 1000,
    setting: "indoor",
    notes: "Grand Kazanchis ballroom, high ceilings, VIP dressing rooms, and stage.",
    pricePerDayEtb: 450000,
    morningPriceEtb: 250000,
    eveningPriceEtb: 330000,
  });
  await upsertHall(mgrElilly.id, {
    venueId: venueElilly.id,
    name: "Blue Nile Banquet Hall",
    capacity: 400,
    setting: "indoor",
    notes: "Versatile medium banquet space with dedicated buffet and beverage stations.",
    pricePerDayEtb: 240000,
    morningPriceEtb: 140000,
    eveningPriceEtb: 185000,
  });
  const pkgElillyPlatinum = await upsertVenuePackage({
    venueId: venueElilly.id,
    hallId: hallElilly1.id,
    name: "Queen Sheba Platinum Banquet",
    description:
      "Kazanchis premier wedding package with Platinum menu, bridal suite, and full lighting rig.",
    pricingModel: "per_guest",
    priceEtb: 2650,
    minGuests: 200,
    maxGuests: 1000,
    sortOrder: 1,
  });
  await upsertVenuePackage({
    venueId: venueElilly.id,
    name: "Diplomatic Conference Full Charter",
    description: "AU/ECA-adjacent conference hall charter with concurrent breakout rooms.",
    pricingModel: "flat",
    priceEtb: 320000,
    minGuests: 100,
    maxGuests: 1000,
    sortOrder: 2,
  });

  // 2.12 Magnolia Hotel
  const mgrMagnolia = await upsertAccount({
    name: "Henok Fisseha",
    phone: "+251911999910",
    email: "events@magnoliaaddis.et",
    role: "venue_manager",
    password: "password123",
  });
  const venueMagnolia = await upsertVenue({
    managerId: mgrMagnolia.id,
    name: "Magnolia Hotel",
    area: "Atlas",
    type: "Hotel ballroom",
    description:
      "Magnolia Hotel is in Atlas, inside from 2000 Habesha and next to Koba Pastry. It hosts birthdays and small-scale concerts.",
    contactPhone: "+251911999910",
    contactEmail: "events@magnoliaaddis.et",
    amenities: ["Parking for 50–80 cars", "Three hall options", "Two catering options"],
    policies:
      "Wine, whiskey, liquor, Tej, and cake can be brought in with a corkage fee. Outside catering is prohibited. Tella and flammable items are prohibited.",
    photos: ["/images/mon.jpg"],
    startingPriceEtb: 170000,
    managementMode: "concierge_managed",
  });
  const hallMagnolia1 = await upsertHall(mgrMagnolia.id, {
    venueId: venueMagnolia.id,
    name: "Magnolia Grand Hall",
    capacity: 500,
    setting: "indoor",
    notes: "Modern banquet hall with mood lighting, sound control, and stage.",
    pricePerDayEtb: 220000,
    morningPriceEtb: 130000,
    eveningPriceEtb: 175000,
  });
  await upsertHall(mgrMagnolia.id, {
    venueId: venueMagnolia.id,
    name: "Koba Terrace Pavilion",
    capacity: 150,
    setting: "covered-outdoor",
    notes: "Covered terrace garden pavilion overlooking Atlas area.",
    pricePerDayEtb: 125000,
    morningPriceEtb: 75000,
    eveningPriceEtb: 98000,
  });
  await upsertVenuePackage({
    venueId: venueMagnolia.id,
    hallId: hallMagnolia1.id,
    name: "Magnolia Silver Banquet",
    description: "Modern ballroom hire with sound control, stage lighting, and buffet catering.",
    pricingModel: "per_guest",
    priceEtb: 1950,
    minGuests: 80,
    maxGuests: 500,
    sortOrder: 1,
  });
  await upsertVenuePackage({
    venueId: venueMagnolia.id,
    name: "Atlas Terrace Cocktail",
    description: "Covered evening terrace hire with Tej & custom cake corkage included.",
    pricingModel: "flat",
    priceEtb: 170000,
    minGuests: 40,
    maxGuests: 150,
    sortOrder: 2,
  });

  // 2.13 Getfam Hotel
  const mgrGetfam = await upsertAccount({
    name: "Kidist Alemu",
    phone: "+251911999911",
    email: "banquets@getfamhotel.com",
    role: "venue_manager",
    password: "password123",
  });
  const venueGetfam = await upsertVenue({
    managerId: mgrGetfam.id,
    name: "Getfam Hotel",
    area: "22",
    type: "Hotel ballroom",
    description:
      "Getfam Hotel is in 22, next to Getahun Besha. It hosts weddings, concerts, bridal showers, graduations, birthdays, and meetings.",
    contactPhone: "+251911999911",
    contactEmail: "banquets@getfamhotel.com",
    amenities: [
      "Parking for 500+ cars",
      "Seven hall options",
      "Suite room and spa access for weddings over 400 guests",
    ],
    policies:
      "Outside beverages except beer can be brought in with a corkage fee. In-house catering costs 2,000–2,500 ETB per plate. Events end by 10:00 PM (4:00 LT). Tella and flammable items are prohibited. Book at least six months in advance.",
    photos: ["/images/get.jpg"],
    startingPriceEtb: 260000,
    depositType: "percentage",
    depositValue: 25,
    managementMode: "co_managed",
    settlementMode: "platform_collected",
    verified: true,
    boostStatus: "boosted",
    boostScore: 80,
  });
  const hallGetfam1 = await upsertHall(mgrGetfam.id, {
    venueId: venueGetfam.id,
    name: "Getfam Imperial Hall",
    capacity: 1000,
    setting: "indoor",
    notes: "5-star ballroom with VIP suite access, translation booths, and high ceilings.",
    pricePerDayEtb: 420000,
    morningPriceEtb: 240000,
    eveningPriceEtb: 310000,
  });
  await upsertHall(mgrGetfam.id, {
    venueId: venueGetfam.id,
    name: "Besha Grand Salon",
    capacity: 450,
    setting: "indoor",
    notes: "Spacious hall suited for gala dinners, conferences, and engagements.",
    pricePerDayEtb: 250000,
    morningPriceEtb: 145000,
    eveningPriceEtb: 195000,
  });
  const pkgGetfamImperial = await upsertVenuePackage({
    venueId: venueGetfam.id,
    hallId: hallGetfam1.id,
    name: "Getfam Imperial Wedding Suite",
    description:
      "Includes complimentary bridal suite & spa pass for weddings above 400 guests, full dinner buffet, and 500-car underground lot.",
    pricingModel: "per_guest",
    priceEtb: 2450,
    minGuests: 250,
    maxGuests: 1000,
    sortOrder: 1,
  });
  await upsertVenuePackage({
    venueId: venueGetfam.id,
    name: "Besha Gala Charter",
    description: "Full-day hall rental with acoustic rigging and VIP green room.",
    pricingModel: "flat",
    priceEtb: 260000,
    minGuests: 100,
    maxGuests: 450,
    sortOrder: 2,
  });

  // 2.14 Ras Amba Hotel
  const mgrRasAmba = await upsertAccount({
    name: "Fikadu Tefera",
    phone: "+251911999912",
    email: "events@rasambahotel.et",
    role: "venue_manager",
    password: "password123",
  });
  const venueRasAmba = await upsertVenue({
    managerId: mgrRasAmba.id,
    name: "Ras Amba Hotel",
    area: "4 Kilo / Elizabeth Street",
    type: "Hotel ballroom",
    description:
      "Ras Amba Hotel at 4 Kilo Shi 80, commonly known as Elizabeth Street. The venue provides tables, chairs, a stage, and a microphone for weddings, concerts, bridal showers, graduations, birthdays, and meetings.",
    contactPhone: "+251911999912",
    contactEmail: "events@rasambahotel.et",
    amenities: [
      "Parking for 50+ cars",
      "Tables and chairs",
      "Stage and microphone",
      "Six hall options",
    ],
    policies:
      "Events end by 11:00 PM (5:00 LT). Tella and flammable items are prohibited. Book at least one week in advance. Decor may be self-provided or arranged by the hotel.",
    photos: ["/images/ras.jpg"],
    startingPriceEtb: 85000,
    managementMode: "self_managed",
    verified: true,
  });
  const hallRasAmba1 = await upsertHall(mgrRasAmba.id, {
    venueId: venueRasAmba.id,
    name: "Ras Amba Celebration Hall",
    capacity: 500,
    setting: "indoor",
    notes: "Historic hall overlooking Addis valley with stage and PA system.",
    pricePerDayEtb: 165000,
    morningPriceEtb: 95000,
    eveningPriceEtb: 125000,
  });
  await upsertHall(mgrRasAmba.id, {
    venueId: venueRasAmba.id,
    name: "Elizabeth Terrace Hall",
    capacity: 120,
    setting: "indoor",
    notes: "Panoramic rooftop banquet room for intimate gatherings.",
    pricePerDayEtb: 85000,
    morningPriceEtb: 50000,
    eveningPriceEtb: 65000,
  });
  const pkgRasAmbaCelebration = await upsertVenuePackage({
    venueId: venueRasAmba.id,
    hallId: hallRasAmba1.id,
    name: "Ras Amba Heritage Wedding & PA",
    description: "Includes tables, dressed seating, main stage, and PA microphones.",
    pricingModel: "flat",
    priceEtb: 165000,
    minGuests: 80,
    maxGuests: 500,
    sortOrder: 1,
  });
  await upsertVenuePackage({
    venueId: venueRasAmba.id,
    name: "4 Kilo Graduation Dinner",
    description: "Traditional buffet & rooftop terrace access with valley views.",
    pricingModel: "per_guest",
    priceEtb: 1400,
    minGuests: 30,
    maxGuests: 120,
    sortOrder: 2,
  });

  console.log("✓ 14 Venues, 29 Halls, and 28 Venue Packages ready");

  // 2.15 Venue Team Staff (co-managers & receptionists)
  const teamSeeds: Array<{
    name: string;
    phone: string;
    email: string;
    venueId: string;
    role: VenueMemberRole;
    title: string;
  }> = [
    {
      name: "Mekdes Hailu",
      phone: "+251912100001",
      email: "mekdes.events@skylightaddis.com",
      venueId: venueSkylight.id,
      role: "manager",
      title: "Senior Banquet Coordinator",
    },
    {
      name: "Biruk Tessema",
      phone: "+251912100002",
      email: "desk@skylightaddis.com",
      venueId: venueSkylight.id,
      role: "receptionist",
      title: "Events Front Desk",
    },
    {
      name: "Kalkidan Negash",
      phone: "+251912100003",
      email: "kalkidan@bellevueaddis.com",
      venueId: venueBellevue.id,
      role: "manager",
      title: "Banquet Sales Lead",
    },
    {
      name: "Robel Demeke",
      phone: "+251912100004",
      email: "robel@torhailochgolf.com",
      venueId: venueGolf.id,
      role: "receptionist",
      title: "Grounds Scheduler",
    },
    {
      name: "Bethelhem Wondimu",
      phone: "+251912100005",
      email: "bethel@elillyhotel.com",
      venueId: venueElilly.id,
      role: "manager",
      title: "Director of Catering",
    },
    {
      name: "Daniel Getachew",
      phone: "+251912100006",
      email: "daniel@getfamhotel.com",
      venueId: venueGetfam.id,
      role: "manager",
      title: "Banquet Operations Lead",
    },
  ];

  for (const member of teamSeeds) {
    const staffAcc = await upsertAccount({
      name: member.name,
      phone: member.phone,
      email: member.email,
      role: "venue_manager",
      password: "password123",
    });
    await ensureVenueMember({
      venueId: member.venueId,
      accountId: staffAcc.id,
      role: member.role,
      title: member.title,
    });
  }
  console.log(`✓ ${teamSeeds.length} Venue Team Staff accounts ready`);

  // 3. Verified Payout Accounts & Subscriptions for Venues
  console.log("\n💳 Ensuring Venue Payout Accounts & Subscriptions...");
  const payoutSkylight = await upsertPayoutAccount({
    venueId: venueSkylight.id,
    provider: "cbe",
    accountHolderName: "Skylight Grand Hotel PLC",
    accountNumber: "1000234567891",
    isPrimary: true,
    verified: true,
    verifiedById: admin.id,
  });
  const payoutBellevue = await upsertPayoutAccount({
    venueId: venueBellevue.id,
    provider: "telebirr",
    accountHolderName: "Bellevue Hospitality Ethiopia",
    accountNumber: "+251911999902",
    merchantCode: "BELLEVUE-TB",
    isPrimary: true,
    verified: true,
    verifiedById: admin.id,
  });
  const payoutHarmony = await upsertPayoutAccount({
    venueId: venueHarmony.id,
    provider: "cbe",
    accountHolderName: "Harmony Hotel & Suites PLC",
    accountNumber: "1000556677889",
    isPrimary: true,
    verified: true,
    verifiedById: admin.id,
  });
  await upsertPayoutAccount({
    venueId: venueGolf.id,
    provider: "cbe",
    accountHolderName: "Tor Hailoch Golf & Country Club",
    accountNumber: "1000334455667",
    isPrimary: true,
    verified: true,
    verifiedById: admin.id,
  });
  await upsertPayoutAccount({
    venueId: venueDeLeopol.id,
    provider: "cbe",
    accountHolderName: "De Leopol Hospitality PLC",
    accountNumber: "1000998877665",
    isPrimary: true,
    verified: true,
    verifiedById: admin.id,
  });
  const payoutElilly = await upsertPayoutAccount({
    venueId: venueElilly.id,
    provider: "cbe",
    accountHolderName: "Elilly International Hotel",
    accountNumber: "1000778899001",
    isPrimary: true,
    verified: true,
    verifiedById: admin.id,
  });
  const payoutGetfam = await upsertPayoutAccount({
    venueId: venueGetfam.id,
    provider: "cbe",
    accountHolderName: "Getfam Hotel PLC",
    accountNumber: "1000665544332",
    isPrimary: true,
    verified: true,
    verifiedById: admin.id,
  });
  await upsertPayoutAccount({
    venueId: venueSapphire.id,
    provider: "telebirr",
    accountHolderName: "Sapphire Addis Events",
    accountNumber: "+251911999906",
    merchantCode: "SAPPHIRE-TB",
    isPrimary: true,
    verified: true,
    verifiedById: admin.id,
  });

  const allSeededVenues = [
    venueSkylight,
    venueBellevue,
    venueGolf,
    venueHarmony,
    venueVibes,
    venueKaleb,
    venueStayEasy,
    venueSapphire,
    venueDeLeopol,
    venueGoldenTulip,
    venueElilly,
    venueMagnolia,
    venueGetfam,
    venueRasAmba,
  ];
  for (const v of allSeededVenues) {
    await ensureSubscription({
      partnerType: "venue",
      partnerId: v.id,
      status: v.verified ? "active" : "onboarding_grace",
      annualFeeEtb: 12000,
      notes: `${v.name} annual marketplace plan`,
    });
    await ensureReceivingAccount({
      partnerType: "venue",
      partnerId: v.id,
      provider: "cbe",
      accountHolderName: `${v.name} PLC`,
      accountNumber: `1000${v.id.replace(/[^0-9]/g, "").padEnd(9, "1").slice(0, 9)}`,
      isPrimary: true,
    });
    const isLowCreditVenue = v.id === venueVibes.id;
    await ensureSeedCreditWallet({
      partnerType: "venue",
      partnerId: v.id,
      balanceEtb: isLowCreditVenue ? 1800 : 10000,
      isCreditListed: true,
      lowCreditAlertedAt: isLowCreditVenue ? getRelativeDate(-1, 10, 0) : null,
      note: isLowCreditVenue
        ? "3% commission cut from seeded corporate booking left balance below ETB 2,500"
        : "Starter credit wallet active",
    });
  }
  console.log("✓ Venue receiving accounts, credit wallets & 14 venue subscriptions verified");

  // 4. Event Vendors (6 enriched existing + 2 new active + 2 pending moderation queue)
  console.log("\n✨ Upserting Event Vendors (Active & Moderation Queue)...");
  const accSelam = await upsertAccount({
    name: "Selamawit Photography",
    phone: "+251911440001",
    email: "selamawit@addisvisuals.et",
    role: "vendor",
    telegramId: "tg_vendor_demo",
    password: "password123",
  });
  const vendorSelam = await upsertVendor({
    ownerId: accSelam.id,
    name: "Selamawit Fine Art Photography",
    category: "Photography",
    description:
      "Capturing authentic Ethiopian wedding moments, traditional melse ceremonies, and gala summits.",
    priceRange: "ETB 35,000 - 90,000",
    startingPriceEtb: 35000,
    phone: "+251911440001",
    email: "selamawit@addisvisuals.et",
    area: "Bole",
    services: [
      "Full-day wedding photography",
      "Traditional melse coverage",
      "Two-camera 4K cinema reel",
      "Same-day highlight gallery",
      "Handcrafted leather photobook",
    ],
    media: ["/images/vendor-photography-1.svg", "/images/vendor-photography-2.svg"],
    boostStatus: "boosted",
    boostScore: 100,
    verified: true,
  });

  const accFikru = await upsertAccount({
    name: "Fikru Royal Catering",
    phone: "+251911440002",
    email: "info@finfinneroyal.et",
    role: "vendor",
    password: "password123",
  });
  const vendorFinfinne = await upsertVendor({
    ownerId: accFikru.id,
    name: "Finfinne Royal Catering",
    category: "Catering",
    description:
      "Exceptional culinary experiences combining traditional Ethiopian feasts and continental banquets.",
    priceRange: "ETB 450 - 950 per guest",
    startingPriceEtb: 45000,
    phone: "+251911440002",
    email: "info@finfinneroyal.et",
    area: "Kazanchis",
    services: [
      "Traditional Ethiopian doro & kitfo buffet",
      "Continental plated gala dinner",
      "Live coffee & jebena lounge",
      "Uniformed banquet waitstaff",
    ],
    media: ["/images/vendor-catering-1.svg", "/images/vendor-catering-2.svg"],
    boostStatus: "boosted",
    boostScore: 75,
    verified: true,
  });

  const accMartha = await upsertAccount({
    name: "Martha Decor",
    phone: "+251911440003",
    email: "decor@enatwedding.et",
    role: "vendor",
    password: "password123",
  });
  const vendorEnat = await upsertVendor({
    ownerId: accMartha.id,
    name: "Enat Wedding Stage & Florals",
    category: "Decor & Stage",
    description:
      "Modern bespoke floral arches, luxury crystal chandeliers, and grand Ethiopian bridal stages.",
    priceRange: "ETB 60,000 - 180,000",
    startingPriceEtb: 60000,
    phone: "+251911440003",
    email: "decor@enatwedding.et",
    area: "Bole",
    services: [
      "Custom floral arch & walkway",
      "Velvet bridal sofa & canopy",
      "Table centerpieces & candle scaping",
      "Traditional woven ceiling drapery",
    ],
    media: ["/images/vendor-decor-1.svg", "/images/vendor-decor-2.svg"],
    verified: true,
  });

  const accGenet = await upsertAccount({
    name: "Genet Traditional Wear",
    phone: "+251911440004",
    email: "zemen@addisattire.et",
    role: "vendor",
    password: "password123",
  });
  const vendorZemen = await upsertVendor({
    ownerId: accGenet.id,
    name: "Zemen Traditional Bridal Attire",
    category: "Traditional Attire",
    description:
      "Handwoven luxury Shewa and Gondar style bridal habesha kemis with custom gold embroidery.",
    priceRange: "ETB 15,000 - 45,000",
    startingPriceEtb: 15000,
    phone: "+251911440004",
    email: "zemen@addisattire.et",
    area: "Old Airport",
    services: [
      "Custom bridal habesha kemis",
      "Matching groom kaba & bernos",
      "Bridesmaid tibeb sets",
      "Bespoke sizing & fitting",
    ],
    media: ["/images/vendor-generic-1.svg", "/images/vendor-generic-2.svg"],
    verified: true,
  });

  const accErmias = await upsertAccount({
    name: "Ermias Sound",
    phone: "+251911440005",
    email: "shegergroove@sound.et",
    role: "vendor",
    password: "password123",
  });
  const vendorSheger = await upsertVendor({
    ownerId: accErmias.id,
    name: "Sheger Groove Sound & Lighting",
    category: "Sound & DJ",
    description:
      "Line-array concert grade acoustics, digital wireless mics, intelligent beam lighting, and wedding DJs.",
    priceRange: "ETB 25,000 - 65,000",
    startingPriceEtb: 25000,
    phone: "+251911440005",
    email: "shegergroove@sound.et",
    area: "Piazza",
    services: [
      "Line-array PA system",
      "Bilingual MC & wedding DJ",
      "Moving-head stage beams",
      "Wireless handheld & lapel mics",
    ],
    media: ["/images/vendor-music-sound-1.svg", "/images/vendor-music-sound-2.svg"],
  });

  const accRuth = await upsertAccount({
    name: "Ruth Pastry",
    phone: "+251911440006",
    email: "ruth@entotocakes.et",
    role: "vendor",
    password: "password123",
  });
  const vendorEntoto = await upsertVendor({
    ownerId: accRuth.id,
    name: "Entoto Sweet Treats & Wedding Cakes",
    category: "Cake & Pastry",
    description:
      "Multi-tiered artisanal wedding cakes, French macarons, and decadent dessert banquet tables.",
    priceRange: "ETB 12,000 - 35,000",
    startingPriceEtb: 12000,
    phone: "+251911440006",
    email: "ruth@entotocakes.et",
    area: "Tor Hailoch",
    services: [
      "Multi-tier wedding cakes",
      "Custom tasting box consultation",
      "Dessert bar & macaron towers",
      "Venue setup & floral cake finish",
    ],
    media: ["/images/vendor-generic-2.svg", "/images/vendor-generic-3.svg"],
  });

  // Two additional verified active vendors
  const accSaba = await upsertAccount({
    name: "Saba Bridal Studio",
    phone: "+251911440007",
    email: "bookings@sababridal.et",
    role: "vendor",
    password: "password123",
  });
  const vendorSaba = await upsertVendor({
    ownerId: accSaba.id,
    name: "Saba Bridal Beauty & Hair Studio",
    category: "Beauty",
    description:
      "Bridal makeup artistry, traditional tilfi braiding, and on-location bridal party hair & beauty teams.",
    priceRange: "ETB 18,000 - 48,000",
    startingPriceEtb: 18000,
    phone: "+251911440007",
    email: "bookings@sababridal.et",
    area: "Old Airport",
    services: [
      "HD bridal makeup & lash artistry",
      "Traditional bridal braiding & shuruba",
      "Groom & mothers glam add-on",
      "Pre-wedding skin prep trial",
    ],
    media: ["/images/vendor-beauty-1.svg", "/images/vendor-beauty-2.svg"],
    verified: true,
  });

  const accAbyssinia = await upsertAccount({
    name: "Abyssinia Cinema",
    phone: "+251911440008",
    email: "studio@abyssiniacinema.et",
    role: "vendor",
    password: "password123",
  });
  const vendorAbyssinia = await upsertVendor({
    ownerId: accAbyssinia.id,
    name: "Abyssinia Cinema & Drone Weddings",
    category: "Photography",
    description:
      "Story-driven wedding films, aerial drone cinematography across Addis Ababa, and multi-cam summit live streams.",
    priceRange: "ETB 45,000 - 110,000",
    startingPriceEtb: 45000,
    phone: "+251911440008",
    email: "studio@abyssiniacinema.et",
    area: "Kazanchis",
    services: [
      "Full 4K wedding feature film",
      "Licensed drone aerial footage",
      "Same-day reception edit screening",
      "Corporate conference livestreaming",
    ],
    media: ["/images/vendor-photography-2.svg", "/images/vendor-photography-3.svg"],
    verified: true,
  });

  // Two moderation-queue vendors (pending + needs_changes for Admin Vendors tab)
  const accLalibela = await upsertAccount({
    name: "Lalibela Cultural Band",
    phone: "+251911440009",
    email: "contact@lalibelaband.et",
    role: "vendor",
    password: "password123",
  });
  const vendorPending = await upsertVendor({
    ownerId: accLalibela.id,
    name: "Lalibela Cultural Band & Eskista Troupe",
    category: "Sound & DJ",
    description:
      "Live krar, masinko, kebero ensembles and choreographed eskista dancers for traditional Ethiopian receptions.",
    priceRange: "ETB 22,000 - 55,000",
    startingPriceEtb: 22000,
    phone: "+251911440009",
    email: "contact@lalibelaband.et",
    area: "Megenagna",
    services: [
      "6-piece live traditional band",
      "Eskista bridal entrance troupe",
      "Mesob dinner background acoustic set",
    ],
    media: ["/images/vendor-music-sound-2.svg"],
    status: "pending",
    applicationStatus: "pending",
  });

  const accHabeshaTents = await upsertAccount({
    name: "Habesha Tent Rentals",
    phone: "+251911440010",
    email: "rentals@habeshatents.et",
    role: "vendor",
    password: "password123",
  });
  await upsertVendor({
    ownerId: accHabeshaTents.id,
    name: "Habesha Royal Tent & Lighting Rentals",
    category: "Decor & Stage",
    description:
      "Clear-span glass marquees, pagoda gazebos, fairy light canopies, and portable flooring for garden weddings.",
    priceRange: "ETB 70,000 - 210,000",
    startingPriceEtb: 70000,
    phone: "+251911440010",
    email: "rentals@habeshatents.et",
    area: "CMC",
    services: [
      "Clear-span marquee structures",
      "Wooden banquet dance floor",
      "Warm Edison bistro string lights",
    ],
    media: ["/images/vendor-decor-3.svg"],
    status: "pending",
    applicationStatus: "needs_changes",
    reviewNote: "Please upload clear photos of past tent installations and confirm CMC warehouse address.",
  });

  for (const v of [
    vendorSelam,
    vendorFinfinne,
    vendorEnat,
    vendorZemen,
    vendorSheger,
    vendorEntoto,
    vendorSaba,
    vendorAbyssinia,
  ]) {
    await ensureSubscription({
      partnerType: "vendor",
      partnerId: v.id,
      status: v.verified ? "active" : "onboarding_grace",
      annualFeeEtb: 6000,
      notes: `${v.name} annual directory plan`,
    });
    await ensureReceivingAccount({
      partnerType: "vendor",
      partnerId: v.id,
      provider: "telebirr",
      accountHolderName: v.name,
      accountNumber: v.phone || "+251911440099",
      isPrimary: true,
    });
    const isDelistedVendor = v.id === vendorAbyssinia.id;
    await ensureSeedCreditWallet({
      partnerType: "vendor",
      partnerId: v.id,
      balanceEtb: isDelistedVendor ? -2000 : 10000,
      isCreditListed: !isDelistedVendor,
      lowCreditAlertedAt: isDelistedVendor ? getRelativeDate(-2, 12, 0) : null,
      delistedAlertedAt: isDelistedVendor ? getRelativeDate(-1, 14, 0) : null,
      note: isDelistedVendor
        ? "Two large production deals exhausted ETB 10,000 credit to -ETB 2,000; relisted once >= ETB 3,000"
        : "Starter vendor credit wallet active",
    });
  }
  console.log("✓ 10 Vendors ready (receiving accounts & credit wallets initialized, including -2,000 ETB worker call queue sample)");

  // 5. Customer Accounts (5 existing + 3 additional)
  console.log("\n👥 Upserting Customer Accounts...");
  const custDawit = await upsertAccount({
    name: "Dawit Customer",
    phone: "+251915112233",
    email: "dawit.c@example.et",
    role: "user",
    telegramId: "tg_user_dawit",
    password: "password123",
  });
  const custSara = await upsertAccount({
    name: "Sara Customer",
    phone: "+251915999902",
    email: "sara.c@example.et",
    role: "user",
    telegramId: "tg_user_sara",
    password: "password123",
  });
  const custBetty = await upsertAccount({
    name: "Bethlehem Customer",
    phone: "+251915443322",
    email: "betty.c@example.et",
    role: "user",
    telegramId: "tg_user_betty",
    password: "password123",
  });
  const custYared = await upsertAccount({
    name: "Yared Customer",
    phone: "+251915778899",
    email: "yared.c@example.et",
    role: "user",
    telegramId: "tg_user_yared",
    password: "password123",
  });
  const custElias = await upsertAccount({
    name: "Elias Customer",
    phone: "+251915667788",
    email: "elias.c@example.et",
    role: "user",
    telegramId: "tg_user_elias",
    password: "password123",
  });
  const custMeron = await upsertAccount({
    name: "Meron Tadesse",
    phone: "+251915223344",
    email: "meron.t@example.et",
    role: "user",
    telegramId: "tg_user_meron",
    password: "password123",
  });
  const custNahom = await upsertAccount({
    name: "Nahom Bekele",
    phone: "+251915334455",
    email: "nahom.b@example.et",
    role: "user",
    telegramId: "tg_user_nahom",
    password: "password123",
  });
  const custLiya = await upsertAccount({
    name: "Liya Mekonnen",
    phone: "+251915556677",
    email: "liya.m@example.et",
    role: "user",
    telegramId: "tg_user_liya",
    password: "password123",
  });
  console.log("✓ 8 Customer accounts ready");

  // 6. Bookings (Enrich existing + add rich cross-venue bookings with real ETB totals)
  console.log("\n📅 Ensuring Priced Bookings...");
  const bSkylight = await ensureBooking({
    venue: venueSkylight,
    customerId: custDawit.id,
    hallIds: [hallSkylight1.id, hallSkylight2.id],
    pkg: pkgSkylightRoyal,
    startTime: getRelativeDate(2, 11, 0),
    endTime: getRelativeDate(2, 18, 0),
    guestCount: 650,
    notes: "Grand Wedding Banquet & Reception across both ballroom and sky pavilion",
    confirmWithManagerId: mgrAbebe.id,
    amountPaidEtb: 144000,
  });

  const bHarmony = await ensureBooking({
    venue: venueHarmony,
    customerId: custSara.id,
    hallIds: [hallHarmony1.id],
    pkg: pkgHarmonyForum,
    startTime: getRelativeDate(1, 9, 0),
    endTime: getRelativeDate(1, 17, 0),
    guestCount: 350,
    notes: "East Africa FinTech Forum 2026",
    confirmWithManagerId: mgrDawitMgr.id,
    amountPaidEtb: 166250,
  });

  const bBellevue = await ensureBooking({
    venue: venueBellevue,
    customerId: custBetty.id,
    hallIds: [hallBellevue1.id],
    pkg: pkgBellevueBanquet,
    startTime: getRelativeDate(0, 12, 0),
    endTime: getRelativeDate(0, 16, 0),
    guestCount: 180,
    notes: "Corporate anniversary luncheon & awards ceremony",
    confirmWithManagerId: mgrKebede.id,
    amountPaidEtb: 74250,
  });

  const bGolfDirect = await ensureBooking({
    venue: venueGolf,
    customerId: custYared.id,
    hallIds: [hallGolf2.id],
    pkg: pkgGolfClubhouse,
    startTime: getRelativeDate(3, 14, 0),
    endTime: getRelativeDate(3, 20, 0),
    guestCount: 300,
    notes: "Family Golden Jubilee Celebration — awaiting manager slot confirmation",
  });

  await ensureBooking({
    venue: venueGolf,
    customerId: custElias.id,
    hallIds: [hallGolf1.id],
    pkg: pkgGolfGala,
    startTime: getRelativeDate(7, 15, 0),
    endTime: getRelativeDate(7, 22, 0),
    guestCount: 1500,
    notes: "Annual Charity Concert & Gala Dinner",
  });

  await ensureBooking({
    venue: venueSkylight,
    customerId: custDawit.id,
    hallIds: [hallSkylight3.id],
    pkg: pkgSkylightForum,
    startTime: getRelativeDate(4, 9, 0),
    endTime: getRelativeDate(4, 13, 0),
    guestCount: 40,
    notes: "Executive quarterly review meeting",
    cancelWithReason: "Board meeting rescheduled to next month; slot freed",
  });

  const bElilly = await ensureBooking({
    venue: venueElilly,
    customerId: custMeron.id,
    hallIds: [hallElilly1.id],
    pkg: pkgElillyPlatinum,
    startTime: getRelativeDate(10, 13, 0),
    endTime: getRelativeDate(10, 22, 0),
    guestCount: 520,
    notes: "Meron & Solomon Autumn Wedding Reception",
    confirmWithManagerId: mgrElilly.id,
    amountPaidEtb: 413400,
  });

  const bGetfam = await ensureBooking({
    venue: venueGetfam,
    customerId: custNahom.id,
    hallIds: [hallGetfam1.id],
    pkg: pkgGetfamImperial,
    startTime: getRelativeDate(12, 12, 0),
    endTime: getRelativeDate(12, 21, 0),
    guestCount: 460,
    notes: "Bekele & Hanna Traditional Wedding Dinner",
    amountPaidEtb: 281750,
  });

  const bDeLeopol = await ensureBooking({
    venue: venueDeLeopol,
    customerId: custLiya.id,
    hallIds: [hallDeLeopol1.id],
    pkg: pkgDeLeopolRoyal,
    startTime: getRelativeDate(14, 14, 0),
    endTime: getRelativeDate(14, 21, 0),
    guestCount: 600,
    notes: "Mekonnen Family Melse & Dinner Celebration",
    confirmWithManagerId: mgrDeLeopol.id,
    amountPaidEtb: 90000,
  });

  await ensureBooking({
    venue: venueSapphire,
    customerId: custSara.id,
    hallIds: [hallSapphire1.id],
    pkg: pkgSapphireCrystal,
    startTime: getRelativeDate(16, 16, 0),
    endTime: getRelativeDate(16, 22, 0),
    guestCount: 220,
    notes: "Annual Healthcare Leadership Gala Dinner",
  });

  await ensureBooking({
    venue: venueRasAmba,
    customerId: custBetty.id,
    hallIds: [hallRasAmba1.id],
    pkg: pkgRasAmbaCelebration,
    startTime: getRelativeDate(18, 12, 0),
    endTime: getRelativeDate(18, 19, 0),
    guestCount: 260,
    notes: "AAU Alumni Reunion & Dinner",
    confirmWithManagerId: mgrRasAmba.id,
    amountPaidEtb: 41250,
  });

  await ensureBooking({
    venue: venueKaleb,
    customerId: custDawit.id,
    hallIds: [hallKaleb1.id],
    pkg: pkgKalebBanquet,
    startTime: getRelativeDate(15, 13, 0),
    endTime: getRelativeDate(15, 20, 0),
    guestCount: 160,
    notes: "Engagement dinner & live acoustic evening",
  });

  await ensureBooking({
    venue: venueStayEasy,
    customerId: custElias.id,
    hallIds: [hallStayEasy1.id],
    pkg: pkgStayEasyGrand,
    startTime: getRelativeDate(20, 12, 0),
    endTime: getRelativeDate(20, 21, 0),
    guestCount: 700,
    notes: "Community Anniversary Banquet",
  });
  console.log("✓ Bookings verified with real package pricing");

  // 7. Off-platform Slot Blocks
  console.log("\n🔒 Ensuring Off-Platform SlotBlocks...");
  await ensureSlotBlock({
    hallId: hallSkylight1.id,
    startTime: getRelativeDate(0, 18, 0),
    endTime: getRelativeDate(0, 23, 0),
    reason: "Off-platform booking: Ministry State Dinner",
    managerId: mgrAbebe.id,
  });
  await ensureSlotBlock({
    hallId: hallHarmony1.id,
    startTime: getRelativeDate(3, 8, 0),
    endTime: getRelativeDate(3, 12, 0),
    reason: "Scheduled Acoustic Calibration & Rigging Maintenance",
    managerId: mgrDawitMgr.id,
  });
  await ensureSlotBlock({
    hallId: hallGolf1.id,
    startTime: getRelativeDate(1, 6, 0),
    endTime: getRelativeDate(1, 11, 0),
    reason: "Quarterly Fairway Turf Care & Sprinkler Overhaul",
    managerId: mgrTigist.id,
  });
  await ensureSlotBlock({
    hallId: hallElilly1.id,
    startTime: getRelativeDate(11, 8, 0),
    endTime: getRelativeDate(11, 18, 0),
    reason: "Diplomatic Summit Plenary Rehearsal",
    managerId: mgrElilly.id,
  });
  await ensureSlotBlock({
    hallId: hallGetfam1.id,
    startTime: getRelativeDate(9, 10, 0),
    endTime: getRelativeDate(9, 17, 0),
    reason: "Chandelier Inspection & Ballroom Floor Polishing",
    managerId: mgrGetfam.id,
  });
  console.log("✓ 5 Slot blocks verified");

  // 8. Payments, Commission Ledger, Venue Payouts & Fee Statements
  console.log("\n💰 Ensuring Payments, Commission Ledger, Payouts & Fee Statements...");
  const fsGolfPaid = await ensureFeeStatement({
    partnerType: "venue",
    partnerId: venueGolf.id,
    totalAmountEtb: 19500,
    paidAmountEtb: 19500,
    status: "paid",
    notes: "Tor Hailoch Golf Club monthly direct-collection commission statement (settled)",
  });
  await ensureFeeStatement({
    partnerType: "venue",
    partnerId: venueDeLeopol.id,
    totalAmountEtb: 4500,
    paidAmountEtb: 0,
    status: "open",
    notes: "De Leopol Hotel current billing period commission (5% of 90,000 ETB deposit)",
  });
  await ensureFeeStatement({
    partnerType: "vendor",
    partnerId: vendorSelam.id,
    totalAmountEtb: 2500,
    paidAmountEtb: 2500,
    status: "paid",
    notes: "30-day Premium Showcase Boost fee statement",
  });
  await ensureFeeStatement({
    partnerType: "vendor",
    partnerId: vendorFinfinne.id,
    totalAmountEtb: 6000,
    paidAmountEtb: 0,
    status: "open",
    notes: "Finfinne Royal Catering annual platform partnership fee",
  });

  if (bSkylight) {
    await ensurePaymentAndSettlement({
      providerTxnId: "SEED-TXN-SKYLIGHT-001",
      referenceCode: "YBT-SKY-2026-001",
      payerAccountId: custDawit.id,
      bookingId: bSkylight.id,
      venueId: venueSkylight.id,
      partnerType: "venue",
      partnerId: venueSkylight.id,
      purpose: "booking_deposit",
      settlementMode: "direct_to_venue",
      collector: "venue",
      provider: "cbe",
      amountEtb: 144000,
      platformFeeEtb: 7200,
      netVenueAmountEtb: 136800,
      status: "succeeded",
      receiptNote: "30% wedding ballroom deposit verified via CBE",
      verifiedById: opsSelam.id,
      payoutAccountId: payoutSkylight.id,
      payoutStatus: "paid",
      transferProvider: "CBE",
      transferReference: "CBE-DISB-881204",
    });
  }

  if (bHarmony) {
    await ensurePaymentAndSettlement({
      providerTxnId: "SEED-TXN-HARMONY-002",
      referenceCode: "YBT-HAR-2026-002",
      payerAccountId: custSara.id,
      bookingId: bHarmony.id,
      venueId: venueHarmony.id,
      partnerType: "venue",
      partnerId: venueHarmony.id,
      purpose: "booking_deposit",
      settlementMode: "direct_to_venue",
      collector: "venue",
      provider: "telebirr",
      amountEtb: 166250,
      platformFeeEtb: 8313,
      netVenueAmountEtb: 157937,
      status: "succeeded",
      receiptNote: "25% corporate forum deposit via Telebirr",
      verifiedById: opsBiniam.id,
      payoutAccountId: payoutHarmony.id,
      payoutStatus: "pending_payout",
    });
  }

  if (bBellevue) {
    await ensurePaymentAndSettlement({
      providerTxnId: "SEED-TXN-BELLEVUE-003",
      referenceCode: "YBT-BEL-2026-003",
      payerAccountId: custBetty.id,
      bookingId: bBellevue.id,
      venueId: venueBellevue.id,
      partnerType: "venue",
      partnerId: venueBellevue.id,
      purpose: "booking_deposit",
      settlementMode: "direct_to_venue",
      collector: "venue",
      provider: "telebirr",
      amountEtb: 74250,
      platformFeeEtb: 3713,
      netVenueAmountEtb: 70537,
      status: "succeeded",
      receiptNote: "Luncheon deposit verified",
      verifiedById: opsSelam.id,
      payoutAccountId: payoutBellevue.id,
      payoutStatus: "pending_payout",
    });
  }

  if (bElilly) {
    await ensurePaymentAndSettlement({
      providerTxnId: "SEED-TXN-ELILLY-004",
      referenceCode: "YBT-ELI-2026-004",
      payerAccountId: custMeron.id,
      bookingId: bElilly.id,
      venueId: venueElilly.id,
      partnerType: "venue",
      partnerId: venueElilly.id,
      purpose: "booking_deposit",
      settlementMode: "direct_to_venue",
      collector: "venue",
      provider: "cbe",
      amountEtb: 413400,
      platformFeeEtb: 20670,
      netVenueAmountEtb: 392730,
      status: "succeeded",
      receiptNote: "30% deposit for Queen Sheba Platinum Banquet",
      verifiedById: admin.id,
      payoutAccountId: payoutElilly.id,
      payoutStatus: "paid",
      transferProvider: "CBE",
      transferReference: "CBE-DISB-904511",
    });
  }

  // Pending verification payment for Ops queue testing
  if (bGetfam) {
    await ensurePaymentAndSettlement({
      providerTxnId: "SEED-TXN-GETFAM-005",
      referenceCode: "YBT-GET-2026-005",
      payerAccountId: custNahom.id,
      bookingId: bGetfam.id,
      venueId: venueGetfam.id,
      partnerType: "venue",
      partnerId: venueGetfam.id,
      purpose: "booking_deposit",
      settlementMode: "direct_to_venue",
      collector: "venue",
      provider: "cbe",
      amountEtb: 281750,
      platformFeeEtb: 14088,
      netVenueAmountEtb: 267662,
      status: "pending_verification",
      receiptNote: "CBE bank transfer slip submitted by customer — awaiting Confirm Paid",
      payoutAccountId: payoutGetfam.id,
    });
  }

  // Direct-to-venue booking deposit
  if (bGolfDirect) {
    await ensurePaymentAndSettlement({
      providerTxnId: "SEED-TXN-GOLF-006",
      referenceCode: "YBT-GLF-2026-006",
      payerAccountId: custYared.id,
      bookingId: bGolfDirect.id,
      venueId: venueGolf.id,
      partnerType: "venue",
      partnerId: venueGolf.id,
      purpose: "booking_deposit",
      settlementMode: "direct_to_venue",
      collector: "venue",
      provider: "bank_transfer",
      amountEtb: 52500,
      platformFeeEtb: 2625,
      netVenueAmountEtb: 49875,
      status: "succeeded",
      receiptNote: "Paid directly to Tor Hailoch Golf Club",
      verifiedById: opsSelam.id,
      commissionCollectionMethod: "invoiced_to_venue",
      commissionStatus: "settled",
      statementId: fsGolfPaid.id,
    });
  }

  // Subscription & boost payments
  await ensurePaymentAndSettlement({
    providerTxnId: "SEED-TXN-SUB-SKYLIGHT",
    referenceCode: "YBT-SUB-SKY-2026",
    payerAccountId: mgrAbebe.id,
    venueId: venueSkylight.id,
    partnerType: "venue",
    partnerId: venueSkylight.id,
    purpose: "annual_subscription",
    settlementMode: "platform_collected",
    collector: "platform",
    provider: "cbe",
    amountEtb: 12000,
    platformFeeEtb: 12000,
    netVenueAmountEtb: 0,
    status: "succeeded",
    receiptNote: "Annual venue platform subscription",
    verifiedById: admin.id,
  });
  await ensurePaymentAndSettlement({
    providerTxnId: "SEED-TXN-BOOST-SELAM",
    referenceCode: "YBT-BST-SLM-2026",
    payerAccountId: accSelam.id,
    partnerType: "vendor",
    partnerId: vendorSelam.id,
    purpose: "premium_boost",
    settlementMode: "platform_collected",
    collector: "platform",
    provider: "telebirr",
    amountEtb: 2500,
    platformFeeEtb: 2500,
    netVenueAmountEtb: 0,
    status: "succeeded",
    receiptNote: "30-day featured vendor placement",
    verifiedById: admin.id,
  });
  console.log("✓ Payments, commission ledger, venue payouts & fee statements ensured");

  // 9. Venue Pre-booking Inquiries (6 multi-message threads)
  console.log("\n💬 Ensuring Venue Inquiry Conversations...");
  await ensureInquiry({
    venueId: venueSkylight.id,
    customerId: custSara.id,
    subject: "Traditional Coffee Ceremony & Live Band Setup",
    initialMessage:
      "Greetings Abebe, does the Imperial Ballroom package allow setting up a dedicated traditional Ethiopian coffee ceremony in the pre-function area, and can our live band soundcheck at 14:00?",
    followUps: [
      {
        senderId: mgrAbebe.id,
        content:
          "Selam Sara! Yes, we have a dedicated granite-floored foyer specifically configured for traditional coffee setups with adequate ventilation. Band soundchecks are welcome from 13:30 onwards.",
      },
      {
        senderId: custSara.id,
        content:
          "Wonderful! We will finalize our guest list and submit a booking request for the weekend.",
      },
    ],
  });
  await ensureInquiry({
    venueId: venueBellevue.id,
    customerId: custYared.id,
    subject: "Guest Parking & Bridal Suite Access",
    initialMessage:
      "Hello Kebede, we are anticipating around 70 vehicles for our evening reception. Is there overflow parking with security guards?",
    followUps: [
      {
        senderId: mgrKebede.id,
        content:
          "Good afternoon Yared. We have 60 secured spots in our lower gated lot, plus a partnership with the neighboring commercial lot for 40 additional spaces guarded by our security team.",
      },
    ],
  });
  await ensureInquiry({
    venueId: venueGolf.id,
    customerId: custElias.id,
    subject: "High-Peak Marquee Setup on Fairway Lawn",
    initialMessage:
      "Hello Tigist, if we rent the Fairway Grand Lawn for a charity event, does your team provide ground anchoring for heavy hexagonal marquees?",
  });
  await ensureInquiry({
    venueId: venueElilly.id,
    customerId: custMeron.id,
    subject: "Fasting & Orthodox Wedding Menu Options",
    initialMessage:
      "Selam Rahel, about a third of our guests prefer traditional fasting dishes. Can the Platinum Wedding package split buffet stations cleanly?",
    followUps: [
      {
        senderId: mgrElilly.id,
        content:
          "Congratulations Meron! Yes, our culinary team prepares completely separate fasting and non-fasting buffet islands with dedicated serving utensils.",
      },
    ],
  });
  await ensureInquiry({
    venueId: venueGetfam.id,
    customerId: custNahom.id,
    subject: "Overnight Suite Check-in for Bridal Party",
    initialMessage:
      "Hi Kidist, since our reception has 460 guests, does the complimentary suite unlock in the morning for hair and makeup?",
    followUps: [
      {
        senderId: mgrGetfam.id,
        content:
          "Yes Nahom, early 08:00 check-in is included for your bridal prep team once the deposit is verified.",
      },
    ],
  });
  await ensureInquiry({
    venueId: venueSapphire.id,
    customerId: custLiya.id,
    subject: "Acoustic Timing & Stage Backdrop",
    initialMessage:
      "Hi Hiwot, can our stage decorator install a 6-meter floral backdrop inside Sapphire Crystal Hall the night before?",
  });
  console.log("✓ 6 Venue inquiry threads verified");

  // 10. Vendor Inquiries (Customer -> Vendor across all statuses)
  console.log("\n🤝 Ensuring Vendor Inquiries...");
  const vInqSeeds = [
    {
      vendorId: vendorSelam.id,
      customerId: custMeron.id,
      eventDate: getRelativeDate(10, 13, 0).toISOString().slice(0, 10),
      detail: "Looking for 2 photographers + 1 cinema operator for full wedding & evening reception at Elilly Hotel.",
      status: "confirmed" as VendorInquiryStatus,
      response: "Confirmed! Your date is locked in for our 3-person fine art photo & cinema team.",
    },
    {
      vendorId: vendorSelam.id,
      customerId: custDawit.id,
      eventDate: getRelativeDate(2, 11, 0).toISOString().slice(0, 10),
      detail: "Need candid reception and family portrait coverage at Skylight Imperial Ballroom.",
      status: "responded" as VendorInquiryStatus,
      response: "We are available and can include a 60-page leather album for ETB 62,000.",
    },
    {
      vendorId: vendorSelam.id,
      customerId: custNahom.id,
      eventDate: getRelativeDate(12, 12, 0).toISOString().slice(0, 10),
      detail: "Traditional melse & Getfam evening wedding coverage.",
      status: "new" as VendorInquiryStatus,
      response: null,
    },
    {
      vendorId: vendorFinfinne.id,
      customerId: custSara.id,
      eventDate: getRelativeDate(1, 9, 0).toISOString().slice(0, 10),
      detail: "Coffee & lunch catering inquiry for 350 FinTech summit guests in Bole.",
      status: "confirmed" as VendorInquiryStatus,
      response: "Menu & staffing schedule approved for 350 delegates.",
    },
    {
      vendorId: vendorFinfinne.id,
      customerId: custYared.id,
      eventDate: getRelativeDate(3, 14, 0).toISOString().slice(0, 10),
      detail: "Family Jubilee outdoor buffet with kitfo, lamb tibs, and live jebena station for 300 guests.",
      status: "responded" as VendorInquiryStatus,
      response: "We work regularly at Tor Hailoch Golf Club and quoted ETB 620/plate including service.",
    },
    {
      vendorId: vendorEnat.id,
      customerId: custMeron.id,
      eventDate: getRelativeDate(10, 13, 0).toISOString().slice(0, 10),
      detail: "Champagne gold floral stage arch + 50 table centerpieces for Queen Sheba Ballroom.",
      status: "confirmed" as VendorInquiryStatus,
      response: "Design moodboard approved and floral stems reserved.",
    },
    {
      vendorId: vendorEnat.id,
      customerId: custLiya.id,
      eventDate: getRelativeDate(14, 14, 0).toISOString().slice(0, 10),
      detail: "Traditional green & gold entrance drapery and candle aisle at De Leopol.",
      status: "new" as VendorInquiryStatus,
      response: null,
    },
    {
      vendorId: vendorZemen.id,
      customerId: custLiya.id,
      eventDate: getRelativeDate(14, 14, 0).toISOString().slice(0, 10),
      detail: "Custom Shewa bridal habesha kemis + matching groom kaba with gold tibeb.",
      status: "responded" as VendorInquiryStatus,
      response: "Please visit our Old Airport atelier this Friday for measurements and embroidery selection.",
    },
    {
      vendorId: vendorSheger.id,
      customerId: custElias.id,
      eventDate: getRelativeDate(7, 15, 0).toISOString().slice(0, 10),
      detail: "Outdoor festival line-array PA + stage moving beams for 1,500-guest charity concert.",
      status: "new" as VendorInquiryStatus,
      response: null,
    },
    {
      vendorId: vendorEntoto.id,
      customerId: custBetty.id,
      eventDate: getRelativeDate(0, 12, 0).toISOString().slice(0, 10),
      detail: "3-tier corporate anniversary cake + 200 mini macaron favor boxes.",
      status: "confirmed" as VendorInquiryStatus,
      response: "Delivered and staged on dessert table at Bellevue.",
    },
    {
      vendorId: vendorSaba.id,
      customerId: custMeron.id,
      eventDate: getRelativeDate(10, 8, 0).toISOString().slice(0, 10),
      detail: "Early-morning bridal glam + traditional braiding for bride and 4 bridesmaids.",
      status: "confirmed" as VendorInquiryStatus,
      response: "Morning slot at 06:30 reserved.",
    },
    {
      vendorId: vendorAbyssinia.id,
      customerId: custDawit.id,
      eventDate: getRelativeDate(2, 11, 0).toISOString().slice(0, 10),
      detail: "Short notice request for 3 drone operators + same-day edit.",
      status: "declined" as VendorInquiryStatus,
      response: "Apologies — our drone crew is already committed to another Bole shoot that day.",
    },
  ];
  const dbForVendorMsgs = getDb();
  const vendorOwnerById = new Map(
    [
      vendorSelam,
      vendorFinfinne,
      vendorEnat,
      vendorZemen,
      vendorSheger,
      vendorEntoto,
      vendorSaba,
      vendorAbyssinia,
    ].map((vd) => [vd.id, vd.ownerId])
  );
  for (const vi of vInqSeeds) {
    const row = await ensureVendorInquiry(vi);
    const existingMsgs = await dbForVendorMsgs
      .select({ id: vendorInquiryMessages.id })
      .from(vendorInquiryMessages)
      .where(eq(vendorInquiryMessages.inquiryId, row.id))
      .limit(1);
    if (existingMsgs.length === 0) {
      await dbForVendorMsgs.insert(vendorInquiryMessages).values({
        inquiryId: row.id,
        senderId: row.customerId,
        content: row.detail,
        createdAt: row.createdAt,
      });
      const ownerId = vendorOwnerById.get(row.vendorId);
      if (row.response && ownerId) {
        await dbForVendorMsgs.insert(vendorInquiryMessages).values({
          inquiryId: row.id,
          senderId: ownerId,
          content: row.response,
          quotedTotalEtb: row.vendorId === vendorSelam.id ? 62000 : null,
          quotedDepositEtb: row.vendorId === vendorSelam.id ? 18600 : null,
          createdAt: row.updatedAt,
        });
      }
    }
  }
  console.log(`✓ ${vInqSeeds.length} Vendor inquiries & chat threads verified`);

  // Moderation Rules + Sample Flagged Message
  await ensureModerationRule({
    name: "WhatsApp Invite Phrase",
    ruleType: "keyword",
    pattern: "whatsapp me",
    action: "warn_and_flag",
    description: "Flags off-platform WhatsApp coordination before payment confirmation",
    createdById: admin.id,
  });
  await ensureModerationRule({
    name: "Telebirr Handle Bypass",
    ruleType: "keyword",
    pattern: "telebirr me at",
    action: "warn_and_flag",
    description: "Flags attempts to bypass Checkout reporting via chat",
    createdById: admin.id,
  });
  await ensureModerationRule({
    name: "Hall 200 Guests False Positive Guard",
    ruleType: "allowlist",
    pattern: "Hall 200",
    action: "warn_and_flag",
    description: "Safe venue hall capacity phrase",
    createdById: admin.id,
  });
  await ensureInquiry({
    venueId: venueGetfam.id,
    customerId: custDawit.id,
    subject: "Direct Coordinator Question (Sample Flag)",
    initialMessage: "Can we coordinate timing on zero nine one one 556677 before booking?",
  });
  console.log("✓ Anti-leakage moderation rules & sample flagged thread verified");

  // 11. Saved Favorites (Saved Venues & Saved Vendors)
  console.log("\n❤️ Ensuring Saved Favorites...");
  await ensureSavedVenue(custDawit.id, venueSkylight.id);
  await ensureSavedVenue(custDawit.id, venueKaleb.id);
  await ensureSavedVenue(custSara.id, venueHarmony.id);
  await ensureSavedVenue(custSara.id, venueSapphire.id);
  await ensureSavedVenue(custMeron.id, venueElilly.id);
  await ensureSavedVenue(custMeron.id, venueSkylight.id);
  await ensureSavedVenue(custNahom.id, venueGetfam.id);
  await ensureSavedVenue(custLiya.id, venueDeLeopol.id);

  await ensureSavedVendor(custDawit.id, vendorSelam.id);
  await ensureSavedVendor(custDawit.id, vendorEnat.id);
  await ensureSavedVendor(custMeron.id, vendorSelam.id);
  await ensureSavedVendor(custMeron.id, vendorEnat.id);
  await ensureSavedVendor(custMeron.id, vendorSaba.id);
  await ensureSavedVendor(custSara.id, vendorFinfinne.id);
  await ensureSavedVendor(custLiya.id, vendorZemen.id);
  await ensureSavedVendor(custElias.id, vendorSheger.id);
  console.log("✓ 16 Saved venue/vendor favorites ensured");

  // 12. Persisted Notifications Across Roles
  console.log("\n🔔 Ensuring Account Notifications...");
  const notifSeeds = [
    {
      accountId: admin.id,
      kind: "vendor_application",
      title: "New vendor application awaits review",
      body: "Lalibela Cultural Band & Eskista Troupe applied to join Sound & DJ.",
      href: "/admin?tab=vendors",
      read: false,
    },
    {
      accountId: admin.id,
      kind: "payment",
      title: "Deposit receipt pending verification",
      body: "Nahom Bekele submitted CBE deposit slip YBT-GET-2026-005 (ETB 281,750) for Getfam Hotel.",
      href: "/admin?tab=settlements",
      read: false,
    },
    {
      accountId: mgrAbebe.id,
      kind: "payout",
      title: "Net payout disbursed to CBE",
      body: "ETB 136,800 (CBE-DISB-881204) settled for Dawit Customer's wedding booking.",
      href: "/manager/venue?tab=settlements",
      read: true,
    },
    {
      accountId: mgrGetfam.id,
      kind: "booking",
      title: "New booking request from Nahom Bekele",
      body: "Bekele & Hanna Traditional Wedding Dinner (460 guests) requested Getfam Imperial Hall.",
      href: "/manager/venue?tab=calendar",
      read: false,
    },
    {
      accountId: accSelam.id,
      kind: "inquiry",
      title: "New photography inquiry from Nahom Bekele",
      body: "Requested melse & evening wedding coverage at Getfam Hotel.",
      href: "/vendor/inquiries",
      read: false,
    },
    {
      accountId: accSelam.id,
      kind: "boost",
      title: "Featured placement active",
      body: "Selamawit Fine Art Photography is boosted in directory search results for 30 days.",
      href: "/vendor/fee-statements",
      read: true,
    },
    {
      accountId: accHabeshaTents.id,
      kind: "vendor_review",
      title: "Vendor application needs changes",
      body: "Upload clear photos of past tent installations and confirm CMC warehouse address.",
      href: "/vendor/application",
      read: false,
    },
    {
      accountId: custDawit.id,
      kind: "booking",
      title: "Skylight Grand Hotel booking confirmed",
      body: "Your 30% deposit is verified and Imperial Ballroom + Sky Deck Pavilion are reserved.",
      href: "/my-bookings",
      read: true,
    },
    {
      accountId: custMeron.id,
      kind: "vendor_inquiry",
      title: "Selamawit Fine Art Photography confirmed your date",
      body: "Your 3-person wedding photography & cinema team is reserved.",
      href: "/my-inquiries",
      read: false,
    },
    {
      accountId: custNahom.id,
      kind: "payment",
      title: "Payment receipt received",
      body: "Yabota operations is verifying your CBE transfer slip for Getfam Hotel.",
      href: "/my-payments",
      read: false,
    },
  ];
  for (const n of notifSeeds) {
    await ensureNotification(n);
  }
  console.log(`✓ ${notifSeeds.length} Role notifications ensured`);

  // 13. Support Tickets
  console.log("\n🎫 Ensuring Support Tickets...");
  await ensureTicket({
    authorId: custSara.id,
    category: "booking_dispute",
    subject: "Deposit reconciliation for Skylight Ballroom",
    message:
      "I sent the 30% advance via CBE Birr on Tuesday, but the venue status hasn't transitioned to confirmed yet.",
  });
  await ensureTicket({
    authorId: mgrAbebe.id,
    category: "venue_verification",
    subject: "Commercial business license renewal",
    message:
      "Uploaded renewed Addis Ababa Trade Bureau license for Skylight Hotel. Please verify for our badge.",
    statusUpdate: {
      callerId: admin.id,
      status: "in_progress",
      adminNotes: "Document checked against ministry database, awaiting final tax clearance.",
    },
  });
  await ensureTicket({
    authorId: custYared.id,
    category: "billing",
    subject: "VAT receipt request for corporate summit",
    message: "Our finance team requires an electronic VAT invoice with TIN 0038491823.",
    statusUpdate: {
      callerId: admin.id,
      status: "resolved",
      adminNotes: "Official VAT receipt issued and dispatched to finance team.",
    },
  });
  await ensureTicket({
    authorId: mgrTigist.id,
    category: "technical",
    subject: "Fairway Lawn calendar sync",
    message:
      "Off-platform golf tournament block placed for next weekend seems to show on the public page correctly. Confirming if notification emails are sent.",
  });
  await ensureTicket({
    authorId: accLalibela.id,
    category: "venue_verification",
    subject: "Pending vendor listing document check",
    message:
      "Submitted band registration details for Lalibela Cultural Band — let us know if additional video clips are helpful.",
  });
  await ensureTicket({
    authorId: mgrGetfam.id,
    category: "billing",
    subject: "CBE payout account confirmation",
    message: "Confirmed Getfam Hotel corporate CBE IBAN ending in 4332 for weekly settlement batches.",
    statusUpdate: {
      callerId: admin.id,
      status: "resolved",
      adminNotes: "Verified corporate CBE payout account and marked primary.",
    },
  });
  console.log("✓ 6 Support tickets verified");

  // Multi-year rich dataset (2024 – 2026 + upcoming 2027)
  await seedMultiYearRichData();

  // Suppress unused import warnings while keeping type coverage
  void bookingHalls;
  void vendorPending;

  console.log("\n========================================================");
  console.log("🎉 FULL-SCHEMA IDEMPOTENT UPSERT SEEDING COMPLETED!");
  console.log("========================================================\n");

  process.exit(0);
}

main().catch((err) => {
  console.error("❌ Seeding failed with error:", err);
  process.exit(1);
});
