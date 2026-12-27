/**
 * Multi-Year Rich Marketplace Seed Extension (2024 – 2026 + Upcoming 2027)
 *
 * 100% Idempotent & Zero Deletions:
 * - Safe to run repeatedly on every `pnpm db:seed`.
 * - Never truncates or deletes existing data, never overwrites existing account passwords
 *   or admin-moderated venue/vendor statuses.
 * - Uses deterministic PRNG (`mulberry32(20261227)`) so every run produces identical rows.
 * - Respects Postgres GIST non-overlap constraint on `slot_claims` (`status = 'active'`).
 * - Uses only real local assets from `/public/images/`.
 */

import { and, eq, inArray, isNull, like, sql } from "drizzle-orm";
import { getDb } from "../lib/db/client";
import {
  accounts,
  auditLogs,
  bookingHalls,
  bookings,
  chatModerationFlags,
  commissionLedger,
  feeStatements,
  halls,
  inquiryConversations,
  inquiryMessages,
  notifications,
  partnerCreditLedger,
  partnerCreditWallets,
  partnerFaqs,
  partnerReceivingAccounts,
  paymentTransactions,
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
  type Hall,
  type HallSetting,
  type PackagePricingModel,
  type PartnerType,
  type PaymentCollector,
  type PaymentProvider,
  type PayoutAccountProvider,
  type SettlementMode,
  type SubscriptionStatus,
  type SupportTicketStatus,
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
  type VenuePayoutStatus,
} from "../lib/db/schema";
import { setPassword } from "../lib/services/account-service";

const DAY_MS = 24 * 3600 * 1000;
const HOUR_MS = 3600 * 1000;

const DEFAULT_NOTIFICATION_PREFS: Record<string, boolean> = {
  booking: true,
  inquiry: true,
  payment: true,
  vendor: true,
};

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function utcDateKey(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function daysFromBase(base: Date, daysOffset: number, hourUtc = 9, minuteUtc = 0): Date {
  return new Date(
    Date.UTC(
      base.getUTCFullYear(),
      base.getUTCMonth(),
      base.getUTCDate() + daysOffset,
      hourUtc,
      minuteUtc,
      0,
      0
    )
  );
}

function clampBeforeNow(dt: Date, now: Date, minHoursBefore = 1): Date {
  const maxMs = now.getTime() - minHoursBefore * HOUR_MS;
  return dt.getTime() > maxMs ? new Date(maxMs) : dt;
}

function markOccupiedRange(set: Set<string>, hallId: string, start: Date, end: Date) {
  const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
  const endDayMs = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  while (cursor.getTime() <= endDayMs) {
    set.add(`${hallId}:${utcDateKey(cursor)}`);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
}

export async function seedMultiYearRichData(): Promise<void> {
  const db = getDb();
  const rng = mulberry32(20261227);
  const now = new Date();
  const baseDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  console.log("\n📊 Starting Multi-Year Rich Data Seeding (2024 – 2026 + Upcoming)...");

  // -------------------------------------------------------------------------
  // Local idempotent helpers (zero deletions, never overwrite live passwords)
  // -------------------------------------------------------------------------
  async function ensureAccount(input: {
    name: string;
    phone: string;
    email: string;
    role: AccountRole;
    telegramId?: string | null;
    createdAt: Date;
  }): Promise<Account> {
    const phone = input.phone.trim();
    const [existing] = await db
      .select()
      .from(accounts)
      .where(eq(accounts.phone, phone))
      .limit(1);
    if (existing) return existing;

    const [created] = await db
      .insert(accounts)
      .values({
        name: input.name,
        phone,
        email: input.email,
        role: input.role,
        telegramId: input.telegramId ?? null,
        notificationPreferences: DEFAULT_NOTIFICATION_PREFS,
        isActive: true,
        createdAt: input.createdAt,
        updatedAt: input.createdAt,
      })
      .returning();
    await setPassword(created.id, "password123");
    return created;
  }

  async function ensureVenue(input: {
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
    depositType: "percentage" | "fixed";
    depositValue: number;
    managementMode: VenueManagementMode;
    listingStatus: VenueListingStatus;
    settlementMode: SettlementMode;
    verified: boolean;
    boostStatus: VendorBoostStatus;
    boostScore: number;
    createdAt: Date;
  }): Promise<Venue> {
    const [existing] = await db
      .select()
      .from(venues)
      .where(eq(venues.name, input.name))
      .limit(1);
    if (existing) {
      await db
        .insert(venueMembers)
        .values({
          venueId: existing.id,
          accountId: existing.managerId ?? input.managerId,
          role: "owner",
          title: "Primary Owner",
          isActive: true,
        })
        .onConflictDoNothing();
      return existing;
    }

    const [created] = await db
      .insert(venues)
      .values({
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
        depositType: input.depositType,
        depositValue: input.depositValue,
        managementMode: input.managementMode,
        listingStatus: input.listingStatus,
        settlementMode: input.settlementMode,
        verified: input.verified,
        boostStatus: input.boostStatus,
        boostScore: input.boostScore,
        boostExpiresAt: input.boostStatus === "boosted" ? daysFromBase(baseDay, 45, 20, 59) : null,
        createdAt: input.createdAt,
        updatedAt: input.createdAt,
      })
      .returning();

    await db
      .insert(venueMembers)
      .values({
        venueId: created.id,
        accountId: input.managerId,
        role: "owner",
        title: "Primary Owner",
        isActive: true,
        createdAt: input.createdAt,
        updatedAt: input.createdAt,
      })
      .onConflictDoNothing();

    return created;
  }

  async function ensureHall(input: {
    venueId: string;
    name: string;
    capacity: number;
    setting: HallSetting;
    notes: string;
    pricePerDayEtb: number;
    morningPriceEtb: number | null;
    eveningPriceEtb: number | null;
    photos: string[];
    createdAt: Date;
  }): Promise<Hall> {
    const [existing] = await db
      .select()
      .from(halls)
      .where(and(eq(halls.venueId, input.venueId), eq(halls.name, input.name)))
      .limit(1);
    if (existing) return existing;

    const [created] = await db
      .insert(halls)
      .values({
        venueId: input.venueId,
        name: input.name,
        capacity: input.capacity,
        setting: input.setting,
        notes: input.notes,
        pricePerDayEtb: input.pricePerDayEtb,
        morningPriceEtb: input.morningPriceEtb,
        eveningPriceEtb: input.eveningPriceEtb,
        photos: input.photos,
        createdAt: input.createdAt,
        updatedAt: input.createdAt,
      })
      .returning();
    return created;
  }

  async function ensurePackage(input: {
    venueId: string;
    hallId?: string | null;
    name: string;
    description: string;
    pricingModel: PackagePricingModel;
    priceEtb: number;
    minGuests: number;
    maxGuests: number;
    sortOrder: number;
    createdAt: Date;
  }): Promise<VenuePackage> {
    const [existing] = await db
      .select()
      .from(venuePackages)
      .where(and(eq(venuePackages.venueId, input.venueId), eq(venuePackages.name, input.name)))
      .limit(1);
    if (existing) return existing;

    const [created] = await db
      .insert(venuePackages)
      .values({
        venueId: input.venueId,
        hallId: input.hallId ?? null,
        name: input.name,
        description: input.description,
        pricingModel: input.pricingModel,
        priceEtb: input.priceEtb,
        minGuests: input.minGuests,
        maxGuests: input.maxGuests,
        isActive: true,
        sortOrder: input.sortOrder,
        createdAt: input.createdAt,
        updatedAt: input.createdAt,
      })
      .returning();
    return created;
  }

  async function ensureVendor(input: {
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
    status: VendorStatus;
    applicationStatus: VendorApplicationStatus;
    reviewNote?: string | null;
    verified: boolean;
    boostStatus: VendorBoostStatus;
    boostScore: number;
    createdAt: Date;
  }): Promise<Vendor> {
    const [existing] = await db
      .select()
      .from(vendors)
      .where(eq(vendors.name, input.name))
      .limit(1);
    if (existing) return existing;

    const [created] = await db
      .insert(vendors)
      .values({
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
        videos: [],
        status: input.status,
        applicationStatus: input.applicationStatus,
        reviewNote: input.reviewNote ?? null,
        verified: input.verified,
        boostStatus: input.boostStatus,
        boostScore: input.boostScore,
        boostExpiresAt: input.boostStatus === "boosted" ? daysFromBase(baseDay, 45, 20, 59) : null,
        createdAt: input.createdAt,
        updatedAt: input.createdAt,
      })
      .returning();
    return created;
  }

  async function ensurePayoutAccountLocal(input: {
    venueId: string;
    provider: PayoutAccountProvider;
    accountHolderName: string;
    accountNumber: string;
    merchantCode?: string | null;
    verified: boolean;
    verifiedById?: string | null;
    createdAt: Date;
  }) {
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
    if (existing) return existing;

    const [created] = await db
      .insert(venuePayoutAccounts)
      .values({
        venueId: input.venueId,
        provider: input.provider,
        accountHolderName: input.accountHolderName,
        accountNumber: input.accountNumber,
        merchantCode: input.merchantCode ?? null,
        isPrimary: true,
        verified: input.verified,
        verifiedById: input.verified ? input.verifiedById ?? null : null,
        createdAt: input.createdAt,
        updatedAt: input.createdAt,
      })
      .returning();

    await db
      .insert(partnerReceivingAccounts)
      .values({
        id: created.id,
        partnerType: "venue",
        partnerId: input.venueId,
        provider: input.provider,
        accountHolderName: input.accountHolderName,
        accountNumber: input.accountNumber,
        isPrimary: true,
        isActive: true,
        createdAt: input.createdAt,
        updatedAt: input.createdAt,
      })
      .onConflictDoNothing();
    return created;
  }

  async function ensureReceivingAccountLocal(input: {
    partnerType: PartnerType;
    partnerId: string;
    provider: PayoutAccountProvider;
    accountHolderName: string;
    accountNumber: string;
    createdAt: Date;
  }) {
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
        accountHolderName: input.accountHolderName,
        accountNumber: input.accountNumber,
        isPrimary: true,
        isActive: true,
        createdAt: input.createdAt,
        updatedAt: input.createdAt,
      })
      .returning();
    return created;
  }

  async function ensureSubscriptionLocal(input: {
    partnerType: PartnerType;
    partnerId: string;
    status: SubscriptionStatus;
    annualFeeEtb: number;
    periodStart: Date;
    periodEnd: Date;
    notes: string;
  }) {
    await db
      .insert(subscriptions)
      .values({
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        status: input.status,
        annualFeeEtb: input.annualFeeEtb,
        currentPeriodStart: input.periodStart,
        currentPeriodEnd: input.periodEnd,
        notes: input.notes,
        createdAt: input.periodStart,
        updatedAt: input.periodStart,
      })
      .onConflictDoNothing();
  }

  async function ensureCreditWalletLocal(input: {
    partnerType: PartnerType;
    partnerId: string;
    balanceEtb: number;
    promoGrantedEtb: number;
    totalTopupEtb?: number;
    totalCommissionDeductedEtb?: number;
    isCreditListed: boolean;
    lowCreditAlertedAt?: Date | null;
    note: string;
    createdAt: Date;
  }) {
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

    const totalTopup = input.totalTopupEtb ?? 0;
    const deducted =
      input.totalCommissionDeductedEtb ??
      Math.max(0, input.promoGrantedEtb + totalTopup - input.balanceEtb);

    const [wallet] = await db
      .insert(partnerCreditWallets)
      .values({
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        balanceEtb: input.balanceEtb,
        promoGrantedEtb: input.promoGrantedEtb,
        totalTopupEtb: totalTopup,
        totalCommissionDeductedEtb: deducted,
        isCreditListed: input.isCreditListed,
        lowCreditAlertedAt: input.lowCreditAlertedAt ?? null,
        createdAt: input.createdAt,
        updatedAt: input.createdAt,
      })
      .returning();

    await db
      .insert(partnerCreditLedger)
      .values({
        walletId: wallet.id,
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        entryType: "initial_grant",
        amountEtb: input.promoGrantedEtb,
        balanceAfterEtb: input.promoGrantedEtb,
        idempotencyKey: `initial_grant:${input.partnerType}:${input.partnerId}`,
        note: input.note,
        createdAt: input.createdAt,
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
          idempotencyKey: `my_initial_deduct:${input.partnerType}:${input.partnerId}`,
          note: "Seeded commission deductions reducing wallet balance",
          createdAt: clampBeforeNow(new Date(input.createdAt.getTime() + 14 * DAY_MS), now),
        })
        .onConflictDoNothing();
    }

    return wallet;
  }

  // Load baseline admin accounts deterministically
  const adminAccounts = (await db.select().from(accounts)).sort((a, b) =>
    a.phone.localeCompare(b.phone)
  );
  const superAdmin = adminAccounts.find((a) => a.role === "super_admin");
  const existingOps = adminAccounts.filter((a) => a.role === "ops_admin");
  if (!superAdmin) {
    console.warn("⚠️ No super_admin account found — skipping multi-year seed.");
    return;
  }

  // =========================================================================
  // 1. Accounts Expansion (+2 ops, +4 venue managers, +8 staff, +6 vendors, +22 customers)
  // =========================================================================
  const opsHanna = await ensureAccount({
    name: "Hanna Girma",
    phone: "+251911000103",
    email: "hanna.ops@addisgathering.com",
    role: "ops_admin",
    telegramId: "tg_ops_hanna",
    createdAt: daysFromBase(baseDay, -860, 8, 15),
  });
  const opsYonas = await ensureAccount({
    name: "Yonas Bekele",
    phone: "+251911000104",
    email: "yonas.ops@addisgathering.com",
    role: "ops_admin",
    telegramId: "tg_ops_yonas",
    createdAt: daysFromBase(baseDay, -610, 9, 30),
  });
  const allOpsAccounts = [superAdmin, ...existingOps, opsHanna, opsYonas];

  const newVenueManagerDefs = [
    {
      name: "Mulugeta Assefa",
      phone: "+251911880001",
      email: "events@entotopanorama.et",
      telegramId: "tg_mgr_entoto",
      createdAt: daysFromBase(baseDay, -980, 9, 0),
    },
    {
      name: "Frehiwot Alemu",
      phone: "+251911880002",
      email: "bookings@boleconference.et",
      telegramId: "tg_mgr_bole_icc",
      createdAt: daysFromBase(baseDay, -920, 10, 0),
    },
    {
      name: "Girma Wolde",
      phone: "+251911880003",
      email: "events@kuriftulakeside.et",
      telegramId: "tg_mgr_kuriftu",
      createdAt: daysFromBase(baseDay, -830, 8, 30),
    },
    {
      name: "Eden Tesfaye",
      phone: "+251911880004",
      email: "hello@kazanchisheritage.et",
      telegramId: "tg_mgr_heritage",
      createdAt: daysFromBase(baseDay, -120, 11, 0),
    },
  ];
  const [mgrEntoto, mgrBoleIcc, mgrKuriftu, mgrHeritage] = await Promise.all(
    newVenueManagerDefs.map((d) => ensureAccount({ ...d, role: "venue_manager" }))
  );

  // =========================================================================
  // 2. Venues Expansion (+4 venues, 7 halls, 7 packages) + Hall Photo Backfill
  // =========================================================================
  const vEntoto = await ensureVenue({
    managerId: mgrEntoto.id,
    name: "Entoto Panorama Garden & Lodge",
    area: "Gulele",
    type: "Garden venue",
    description:
      "Elevated eucalyptus-framed garden venue overlooking Addis Ababa with sweeping sunset terraces, pine-lined ceremony lawns, and glass conservatory pavilion.",
    contactPhone: "+251911880001",
    contactEmail: "events@entotopanorama.et",
    amenities: [
      "Mountain View Terrace",
      "Valet Parking (220 cars)",
      "Bridal Preparation Villa",
      "Outdoor String Lighting",
      "Backup Generator",
    ],
    policies: "Outdoor sound amplified until 22:30. Marquee anchors included on main pine terrace.",
    photos: ["/images/venue-garden.svg", "/images/landingtwo.jpg"],
    startingPriceEtb: 190000,
    depositType: "percentage",
    depositValue: 25,
    managementMode: "concierge_managed",
    listingStatus: "published",
    settlementMode: "direct_to_venue",
    verified: true,
    boostStatus: "boosted",
    boostScore: 85,
    createdAt: daysFromBase(baseDay, -975, 10, 0),
  });
  const hallEntoto1 = await ensureHall({
    venueId: vEntoto.id,
    name: "Entoto Pine Terrace",
    capacity: 450,
    setting: "uncovered-outdoor",
    notes: "Stepped stone terrace overlooking the valley with integrated stage deck.",
    pricePerDayEtb: 220000,
    morningPriceEtb: 120000,
    eveningPriceEtb: 165000,
    photos: ["/images/venue-garden.svg"],
    createdAt: daysFromBase(baseDay, -974, 10, 0),
  });
  const hallEntoto2 = await ensureHall({
    venueId: vEntoto.id,
    name: "Summit Glass Pavilion",
    capacity: 220,
    setting: "covered-outdoor",
    notes: "Weatherproof timber-and-glass hall for evening receptions and retreats.",
    pricePerDayEtb: 190000,
    morningPriceEtb: 105000,
    eveningPriceEtb: 145000,
    photos: ["/images/landingtwo.jpg"],
    createdAt: daysFromBase(baseDay, -974, 11, 0),
  });
  await ensurePackage({
    venueId: vEntoto.id,
    hallId: hallEntoto1.id,
    name: "Highland Garden Wedding Package",
    description: "Full-day terrace rental with traditional jebena corner, wooden seating, and generator backup.",
    pricingModel: "flat",
    priceEtb: 265000,
    minGuests: 150,
    maxGuests: 450,
    sortOrder: 1,
    createdAt: daysFromBase(baseDay, -970, 9, 0),
  });
  await ensurePackage({
    venueId: vEntoto.id,
    hallId: hallEntoto2.id,
    name: "Executive Nature Retreat",
    description: "Per-guest highland retreat dining, coffee breaks, and AV projector kit.",
    pricingModel: "per_guest",
    priceEtb: 1850,
    minGuests: 50,
    maxGuests: 220,
    sortOrder: 2,
    createdAt: daysFromBase(baseDay, -970, 9, 30),
  });

  const vBoleIcc = await ensureVenue({
    managerId: mgrBoleIcc.id,
    name: "Bole International Conference Center",
    area: "Bole",
    type: "Conference hall",
    description:
      "Purpose-built diplomatic and corporate convention facility featuring simultaneous translation booths, tiered plenary seating, and spacious exhibition foyers.",
    contactPhone: "+251911880002",
    contactEmail: "bookings@boleconference.et",
    amenities: [
      "Simultaneous Translation Booths",
      "Fiber Gigabit Wi-Fi",
      "Underground Parking (400 cars)",
      "Press & Media Briefing Room",
      "Full Catering Kitchen",
    ],
    policies: "Security accreditation required 72 hours prior for diplomatic events.",
    photos: ["/images/venue-conference.svg", "/images/landing.jpg"],
    startingPriceEtb: 240000,
    depositType: "percentage",
    depositValue: 30,
    managementMode: "co_managed",
    listingStatus: "published",
    settlementMode: "gateway_split",
    verified: true,
    boostStatus: "boosted",
    boostScore: 92,
    createdAt: daysFromBase(baseDay, -915, 10, 0),
  });
  const hallBoleIcc1 = await ensureHall({
    venueId: vBoleIcc.id,
    name: "Addis Plenary Auditorium",
    capacity: 900,
    setting: "indoor",
    notes: "Acoustic wood paneling, dual 4K LED walls, and 6 translation booths.",
    pricePerDayEtb: 420000,
    morningPriceEtb: 240000,
    eveningPriceEtb: 290000,
    photos: ["/images/venue-conference.svg"],
    createdAt: daysFromBase(baseDay, -914, 10, 0),
  });
  const hallBoleIcc2 = await ensureHall({
    venueId: vBoleIcc.id,
    name: "African Union Wing",
    capacity: 300,
    setting: "indoor",
    notes: "Flexible banquet/classroom wing opening to a sunlit coffee atrium.",
    pricePerDayEtb: 240000,
    morningPriceEtb: 140000,
    eveningPriceEtb: 175000,
    photos: ["/images/landing.jpg"],
    createdAt: daysFromBase(baseDay, -914, 11, 0),
  });
  await ensurePackage({
    venueId: vBoleIcc.id,
    hallId: hallBoleIcc1.id,
    name: "Continental Summit Full-Day",
    description: "Per-delegate conference pass including plenary AV, fasting/non-fasting buffet, and two tea breaks.",
    pricingModel: "per_guest",
    priceEtb: 2600,
    minGuests: 150,
    maxGuests: 900,
    sortOrder: 1,
    createdAt: daysFromBase(baseDay, -910, 9, 0),
  });
  await ensurePackage({
    venueId: vBoleIcc.id,
    hallId: hallBoleIcc2.id,
    name: "Diplomatic Gala Banquet",
    description: "Evening banquet hall buyout with stage lighting, sound engineer, and podiums.",
    pricingModel: "flat",
    priceEtb: 310000,
    minGuests: 100,
    maxGuests: 300,
    sortOrder: 2,
    createdAt: daysFromBase(baseDay, -910, 9, 30),
  });

  const vKuriftu = await ensureVenue({
    managerId: mgrKuriftu.id,
    name: "Kuriftu Lakeside Pavilion",
    area: "Bishoftu",
    type: "Garden venue",
    description:
      "Destination crater-lake wedding and retreat resort 45 minutes from Addis Ababa featuring waterfront lawns, sunset decks, and lakeside banquet pavilion.",
    contactPhone: "+251911880003",
    contactEmail: "events@kuriftulakeside.et",
    amenities: [
      "Waterfront Ceremony Deck",
      "Guest Resort Suites",
      "Private Boat Dock",
      "Parking (180 cars)",
      "Backup Power",
    ],
    policies: "Weekend buyouts include noise curfew at 23:30 near guest bungalows.",
    photos: ["/images/Golf.jpg", "/images/venue-garden.svg"],
    startingPriceEtb: 210000,
    depositType: "percentage",
    depositValue: 30,
    managementMode: "self_managed",
    listingStatus: "published",
    settlementMode: "platform_collected",
    verified: true,
    boostStatus: "standard",
    boostScore: 0,
    createdAt: daysFromBase(baseDay, -825, 9, 0),
  });
  const hallKuriftu1 = await ensureHall({
    venueId: vKuriftu.id,
    name: "Lakeside Sunset Lawn",
    capacity: 650,
    setting: "uncovered-outdoor",
    notes: "Panoramic crater lake lawn ideal for golden-hour ceremonies and marquee receptions.",
    pricePerDayEtb: 330000,
    morningPriceEtb: 185000,
    eveningPriceEtb: 250000,
    photos: ["/images/Golf.jpg"],
    createdAt: daysFromBase(baseDay, -824, 9, 0),
  });
  const hallKuriftu2 = await ensureHall({
    venueId: vKuriftu.id,
    name: "Crater View Banquet Hall",
    capacity: 280,
    setting: "indoor",
    notes: "Air-conditioned stone-and-thatch banquet room with lakeside veranda.",
    pricePerDayEtb: 210000,
    morningPriceEtb: 120000,
    eveningPriceEtb: 160000,
    photos: ["/images/venue-wedding-hall.svg"],
    createdAt: daysFromBase(baseDay, -824, 10, 0),
  });
  await ensurePackage({
    venueId: vKuriftu.id,
    hallId: hallKuriftu1.id,
    name: "Destination Lakeside Wedding",
    description: "Full waterfront lawn exclusivity, bridal cottage, ceremony arch base, and evening lighting.",
    pricingModel: "flat",
    priceEtb: 390000,
    minGuests: 200,
    maxGuests: 650,
    sortOrder: 1,
    createdAt: daysFromBase(baseDay, -820, 9, 0),
  });
  await ensurePackage({
    venueId: vKuriftu.id,
    hallId: hallKuriftu2.id,
    name: "Resort Offsite All-Inclusive",
    description: "Per-guest lakeside conference lunch, coffee stations, and team-building lawn access.",
    pricingModel: "per_guest",
    priceEtb: 2150,
    minGuests: 40,
    maxGuests: 280,
    sortOrder: 2,
    createdAt: daysFromBase(baseDay, -820, 9, 30),
  });

  // Intentionally draft + missing hall photos for Admin Draft filter & Concierge Readiness metrics
  const vHeritage = await ensureVenue({
    managerId: mgrHeritage.id,
    name: "Kazanchis Heritage Courtyard",
    area: "Kazanchis",
    type: "Hotel ballroom",
    description:
      "Boutique restored courtyard salon near Kazanchis diplomatic district suited for intimate engagements and executive dinners.",
    contactPhone: "+251911880004",
    contactEmail: "hello@kazanchisheritage.et",
    amenities: ["Courtyard Fountain", "Private Dining Room", "On-site Parking (40 cars)"],
    policies: "Draft listing awaiting final photography inspection.",
    photos: ["/images/mon.jpg"],
    startingPriceEtb: 120000,
    depositType: "percentage",
    depositValue: 25,
    managementMode: "concierge_managed",
    listingStatus: "draft",
    settlementMode: "direct_to_venue",
    verified: false,
    boostStatus: "standard",
    boostScore: 0,
    createdAt: daysFromBase(baseDay, -95, 11, 0),
  });
  const hallHeritage1 = await ensureHall({
    venueId: vHeritage.id,
    name: "Heritage Courtyard Salon",
    capacity: 180,
    setting: "indoor",
    notes: "Intimate timber-beamed courtyard hall (photos pending concierge upload).",
    pricePerDayEtb: 120000,
    morningPriceEtb: 70000,
    eveningPriceEtb: 90000,
    photos: [],
    createdAt: daysFromBase(baseDay, -94, 11, 0),
  });
  await ensurePackage({
    venueId: vHeritage.id,
    hallId: hallHeritage1.id,
    name: "Intimate Courtyard Celebration",
    description: "Hall rental with foyer cocktail tables and ambient lanterns.",
    pricingModel: "flat",
    priceEtb: 145000,
    minGuests: 50,
    maxGuests: 180,
    sortOrder: 1,
    createdAt: daysFromBase(baseDay, -92, 11, 0),
  });

  // Backfill local photos onto existing halls that have empty photos[] (leave 1 existing + Heritage empty)
  const venuePhotoPool: Record<string, string[]> = {
    "Skylight Grand Hotel": ["/images/landing.jpg", "/images/landingtwo.jpg"],
    "Bellevue Hotel": ["/images/bellevue.jpg", "/images/venue-ballroom.svg"],
    "Tor Hailoch Golf Club": ["/images/Golf.jpg", "/images/venue-garden.svg"],
    "Harmony Hotel & Suites": ["/images/landingtwo.jpg", "/images/venue-conference.svg"],
    "Vibes Hotel and Spa": ["/images/vibeshotel.jpg", "/images/venue-ballroom.svg"],
    "Kaleb Hotel": ["/images/kaleb.jpg", "/images/venue-wedding-hall.svg"],
    "Stay Easy Hotel": ["/images/stayeasy.jpg", "/images/venue-ballroom.svg"],
    "Sapphire Addis": ["/images/sap.jpg", "/images/venue-wedding-hall.svg"],
    "De Leopol Hotel": ["/images/deo.jpg", "/images/venue-ballroom.svg"],
    "Golden Tulip Addis Ababa Hotel": ["/images/gold.jpg", "/images/venue-conference.svg"],
    "Elilly International Hotel": ["/images/eli.jpg", "/images/venue-ballroom.svg"],
    "Magnolia Hotel": ["/images/mon.jpg", "/images/venue-wedding-hall.svg"],
    "Getfam Hotel": ["/images/get.jpg", "/images/venue-ballroom.svg"],
    "Ras Amba Hotel": ["/images/ras.jpg", "/images/venue-garden.svg"],
  };

  const allVenuesNow = await db.select().from(venues);
  const allHallsNow = await db.select().from(halls);
  const venueById = new Map(allVenuesNow.map((v) => [v.id, v]));
  const venueByName = new Map(allVenuesNow.map((v) => [v.name, v]));

  let leftEmptyCount = 0;
  for (const h of allHallsNow) {
    if (Array.isArray(h.photos) && h.photos.length > 0) continue;
    const v = venueById.get(h.venueId);
    if (!v) continue;
    // Leave Heritage Courtyard Salon + 1 other concierge hall without photos for readiness diversity
    if (h.name === "Heritage Courtyard Salon") continue;
    if (v.name === "Magnolia Hotel" && leftEmptyCount < 1) {
      leftEmptyCount += 1;
      continue;
    }
    const pool = venuePhotoPool[v.name] ?? ["/images/venue-ballroom.svg"];
    await db
      .update(halls)
      .set({ photos: pool, updatedAt: new Date() })
      .where(eq(halls.id, h.id));
  }

  // Add +8 Venue Team Staff across new and existing venues
  const teamStaffDefs: Array<{
    name: string;
    phone: string;
    email: string;
    venueName: string;
    role: VenueMemberRole;
    title: string;
    createdAt: Date;
  }> = [
    {
      name: "Tigist Worku",
      phone: "+251912100007",
      email: "tigist@entotopanorama.et",
      venueName: "Entoto Panorama Garden & Lodge",
      role: "manager",
      title: "Garden Events Coordinator",
      createdAt: daysFromBase(baseDay, -900, 9, 0),
    },
    {
      name: "Samuel Haile",
      phone: "+251912100008",
      email: "desk@entotopanorama.et",
      venueName: "Entoto Panorama Garden & Lodge",
      role: "receptionist",
      title: "Venue Concierge Desk",
      createdAt: daysFromBase(baseDay, -780, 9, 0),
    },
    {
      name: "Marta Desta",
      phone: "+251912100009",
      email: "marta@boleconference.et",
      venueName: "Bole International Conference Center",
      role: "manager",
      title: "Diplomatic Accounts Lead",
      createdAt: daysFromBase(baseDay, -860, 9, 0),
    },
    {
      name: "Biniam Teshome",
      phone: "+251912100010",
      email: "ops@boleconference.et",
      venueName: "Bole International Conference Center",
      role: "receptionist",
      title: "AV & Hall Scheduling Clerk",
      createdAt: daysFromBase(baseDay, -720, 9, 0),
    },
    {
      name: "Helina Dawit",
      phone: "+251912100011",
      email: "helina@kuriftulakeside.et",
      venueName: "Kuriftu Lakeside Pavilion",
      role: "manager",
      title: "Destination Wedding Specialist",
      createdAt: daysFromBase(baseDay, -760, 9, 0),
    },
    {
      name: "Amanuel Girma",
      phone: "+251912100012",
      email: "desk@harmonyhotel.et",
      venueName: "Harmony Hotel & Suites",
      role: "receptionist",
      title: "Banquet Reservation Desk",
      createdAt: daysFromBase(baseDay, -640, 9, 0),
    },
    {
      name: "Sena Abebe",
      phone: "+251912100013",
      email: "sena@sapphireaddis.et",
      venueName: "Sapphire Addis",
      role: "manager",
      title: "Events Sales Supervisor",
      createdAt: daysFromBase(baseDay, -520, 9, 0),
    },
    {
      name: "Dawit Mulu",
      phone: "+251912100014",
      email: "dawit@deleopol.et",
      venueName: "De Leopol Hotel",
      role: "receptionist",
      title: "Floor Coordinator",
      createdAt: daysFromBase(baseDay, -410, 9, 0),
    },
  ];
  for (const s of teamStaffDefs) {
    const v = venueByName.get(s.venueName);
    if (!v) continue;
    const acc = await ensureAccount({
      name: s.name,
      phone: s.phone,
      email: s.email,
      role: "venue_manager",
      createdAt: s.createdAt,
    });
    await db
      .insert(venueMembers)
      .values({
        venueId: v.id,
        accountId: acc.id,
        role: s.role,
        title: s.title,
        isActive: true,
        createdAt: s.createdAt,
        updatedAt: s.createdAt,
      })
      .onConflictDoNothing();
  }

  // Payout accounts (including 2 intentionally unverified for Admin Ops queues)
  await ensurePayoutAccountLocal({
    venueId: vEntoto.id,
    provider: "cbe",
    accountHolderName: "Entoto Panorama Hospitality PLC",
    accountNumber: "1000881122334",
    verified: true,
    verifiedById: superAdmin.id,
    createdAt: daysFromBase(baseDay, -970, 12, 0),
  });
  await ensurePayoutAccountLocal({
    venueId: vBoleIcc.id,
    provider: "awash",
    accountHolderName: "Bole International Conference Center PLC",
    accountNumber: "0132088445510",
    verified: true,
    verifiedById: superAdmin.id,
    createdAt: daysFromBase(baseDay, -910, 12, 0),
  });
  await ensurePayoutAccountLocal({
    venueId: vKuriftu.id,
    provider: "dashen",
    accountHolderName: "Kuriftu Lakeside Resort PLC",
    accountNumber: "0049123456789",
    verified: false, // Unverified payout account #1
    createdAt: daysFromBase(baseDay, -45, 12, 0),
  });
  await ensurePayoutAccountLocal({
    venueId: vHeritage.id,
    provider: "telebirr",
    accountHolderName: "Kazanchis Heritage Courtyard",
    accountNumber: "+251911880004",
    merchantCode: "HERITAGE-TB",
    verified: false, // Unverified payout account #2
    createdAt: daysFromBase(baseDay, -30, 12, 0),
  });

  // Receiving accounts, subscriptions & wallets for the 4 new venues
  for (const cfg of [
    {
      v: vEntoto,
      provider: "cbe" as PayoutAccountProvider,
      acct: "1000881122334",
      subStatus: "active" as SubscriptionStatus,
      periodStart: daysFromBase(baseDay, -180, 0, 0),
      periodEnd: daysFromBase(baseDay, 185, 23, 59),
      balance: 14500,
      topup: 10000,
      deducted: 5500,
    },
    {
      v: vBoleIcc,
      provider: "awash" as PayoutAccountProvider,
      acct: "0132088445510",
      subStatus: "active" as SubscriptionStatus,
      periodStart: daysFromBase(baseDay, -120, 0, 0),
      periodEnd: daysFromBase(baseDay, 245, 23, 59),
      balance: 21000,
      topup: 20000,
      deducted: 9000,
    },
    {
      v: vKuriftu,
      provider: "dashen" as PayoutAccountProvider,
      acct: "0049123456789",
      subStatus: "past_due" as SubscriptionStatus, // Ensures pastDueOrSuspendedSubsCount > 0
      periodStart: daysFromBase(baseDay, -380, 0, 0),
      periodEnd: daysFromBase(baseDay, -15, 23, 59),
      balance: 6200,
      topup: 0,
      deducted: 3800,
    },
    {
      v: vHeritage,
      provider: "telebirr" as PayoutAccountProvider,
      acct: "+251911880004",
      subStatus: "onboarding_grace" as SubscriptionStatus,
      periodStart: daysFromBase(baseDay, -90, 0, 0),
      periodEnd: daysFromBase(baseDay, 30, 23, 59),
      balance: 10000,
      topup: 0,
      deducted: 0,
    },
  ]) {
    await ensureReceivingAccountLocal({
      partnerType: "venue",
      partnerId: cfg.v.id,
      provider: cfg.provider,
      accountHolderName: `${cfg.v.name} PLC`,
      accountNumber: cfg.acct,
      createdAt: cfg.v.createdAt,
    });
    await ensureSubscriptionLocal({
      partnerType: "venue",
      partnerId: cfg.v.id,
      status: cfg.subStatus,
      annualFeeEtb: 12000,
      periodStart: cfg.periodStart,
      periodEnd: cfg.periodEnd,
      notes: `${cfg.v.name} annual marketplace plan (${cfg.subStatus})`,
    });
    await ensureCreditWalletLocal({
      partnerType: "venue",
      partnerId: cfg.v.id,
      balanceEtb: cfg.balance,
      promoGrantedEtb: 10000,
      totalTopupEtb: cfg.topup,
      totalCommissionDeductedEtb: cfg.deducted,
      isCreditListed: true,
      note: "Starter promotional commission credit grant",
      createdAt: cfg.v.createdAt,
    });
  }

  // =========================================================================
  // 3. Vendors Expansion (+6 → 16 total)
  // =========================================================================
  const newVendorDefs = [
    {
      ownerName: "Awash Limousine Fleet",
      phone: "+251911440011",
      email: "bookings@awashlimo.et",
      name: "Awash Limousine & Bridal Cars",
      category: "Transport",
      description:
        "Executive Mercedes S-Class, vintage bridal convertibles, and coordinated guest shuttle vans across Addis Ababa.",
      priceRange: "ETB 18,000 - 65,000",
      startingPriceEtb: 18000,
      area: "Bole",
      services: ["Decorated bridal Mercedes", "Vintage convertible escort", "VIP airport transfers", "Guest shuttle coasters"],
      media: ["/images/vendor-generic-1.svg", "/images/vendor-generic-2.svg"],
      status: "active" as VendorStatus,
      applicationStatus: "approved" as VendorApplicationStatus,
      verified: true,
      boostStatus: "boosted" as VendorBoostStatus,
      boostScore: 88,
      subStatus: "active" as SubscriptionStatus,
      balance: 12500,
      lowCredit: false,
      createdAt: daysFromBase(baseDay, -890, 9, 0),
    },
    {
      ownerName: "Zema Jazz Collective",
      phone: "+251911440012",
      email: "hello@zemajazz.et",
      name: "Zema Live Jazz & Saxophone Ensemble",
      category: "Sound & DJ",
      description:
        "Ethio-jazz quartet, solo saxophone cocktail hour, and acoustic dinner grooves crafted for upscale receptions and embassies.",
      priceRange: "ETB 25,000 - 70,000",
      startingPriceEtb: 25000,
      area: "Kazanchis",
      services: ["Ethio-jazz quartet", "Cocktail hour saxophone", "Dinner acoustic trio", "Wireless ceremony mic pack"],
      media: ["/images/vendor-music-sound-1.svg", "/images/vendor-music-sound-3.svg"],
      status: "active" as VendorStatus,
      applicationStatus: "approved" as VendorApplicationStatus,
      verified: true,
      boostStatus: "standard" as VendorBoostStatus,
      boostScore: 0,
      subStatus: "active" as SubscriptionStatus,
      balance: 8400,
      lowCredit: false,
      createdAt: daysFromBase(baseDay, -780, 10, 0),
    },
    {
      ownerName: "Yegna Event Planners",
      phone: "+251911440013",
      email: "plan@yegnaevents.et",
      name: "Yegna Event Planners & Protocol",
      category: "Event Planning",
      description:
        "Full-service wedding production, diplomatic protocol coordination, timeline management, and vendor logistics across Addis Ababa.",
      priceRange: "ETB 55,000 - 180,000",
      startingPriceEtb: 55000,
      area: "Old Airport",
      services: ["Full wedding planning", "On-the-day coordination", "Guest RSVP & seating charts", "Diplomatic protocol team"],
      media: ["/images/vendor-generic-2.svg", "/images/vendor-generic-3.svg"],
      status: "active" as VendorStatus,
      applicationStatus: "approved" as VendorApplicationStatus,
      verified: true,
      boostStatus: "boosted" as VendorBoostStatus,
      boostScore: 95,
      subStatus: "active" as SubscriptionStatus,
      balance: 15800,
      lowCredit: false,
      createdAt: daysFromBase(baseDay, -840, 10, 0),
    },
    {
      ownerName: "Addis Floral Studio",
      phone: "+251911440014",
      email: "studio@addisfloral.et",
      name: "Addis Floral & Mesob Styling",
      category: "Decor & Stage",
      description:
        "Locally sourced highland roses, minimalist mesob dining runners, and candlelit reception tablescapes.",
      priceRange: "ETB 32,000 - 120,000",
      startingPriceEtb: 32000,
      area: "Sarbet",
      services: ["Highland rose arches", "Traditional mesob styling", "Bridal bouquet suites", "Tabletop candle design"],
      media: ["/images/vendor-decor-1.svg", "/images/vendor-decor-2.svg"],
      status: "active" as VendorStatus,
      applicationStatus: "approved" as VendorApplicationStatus,
      verified: true,
      boostStatus: "standard" as VendorBoostStatus,
      boostScore: 0,
      subStatus: "suspended" as SubscriptionStatus, // Ensures pastDueOrSuspendedSubsCount > 0
      balance: 1650, // Low-credit vendor showcase
      lowCredit: true,
      createdAt: daysFromBase(baseDay, -690, 9, 0),
    },
    {
      ownerName: "Gondar Royal Coffee",
      phone: "+251911440015",
      email: "bar@gondarcoffee.et",
      name: "Gondar Royal Coffee & Tej Bar",
      category: "Catering",
      description:
        "Live artisanal Ethiopian coffee ceremonies, honey-wine tasting bars, and roasted kollo stations for receptions.",
      priceRange: "ETB 15,000 - 48,000",
      startingPriceEtb: 15000,
      area: "Piassa",
      services: ["Live jebena coffee bar", "Aged honey tej service", "Traditional snack platters"],
      media: ["/images/vendor-catering-1.svg", "/images/vendor-catering-2.svg"],
      status: "pending" as VendorStatus,
      applicationStatus: "pending" as VendorApplicationStatus,
      verified: false,
      boostStatus: "standard" as VendorBoostStatus,
      boostScore: 0,
      subStatus: "onboarding_grace" as SubscriptionStatus,
      balance: 10000,
      lowCredit: false,
      createdAt: daysFromBase(baseDay, -18, 10, 0),
    },
    {
      ownerName: "Mekelle Heritage Video",
      phone: "+251911440016",
      email: "hello@mekelleheritage.et",
      name: "Mekelle Heritage Video Studio",
      category: "Photography",
      description: "Traditional wedding filmmaking and documentary highlights across northern and central Ethiopia.",
      priceRange: "ETB 28,000 - 75,000",
      startingPriceEtb: 28000,
      area: "Megenagna",
      services: ["Wedding documentary film", "Highlight trailer edit"],
      media: ["/images/vendor-photography-3.svg"],
      status: "suspended" as VendorStatus,
      applicationStatus: "rejected" as VendorApplicationStatus,
      reviewNote: "Business license expired; resubmit updated trade registration.",
      verified: false,
      boostStatus: "standard" as VendorBoostStatus,
      boostScore: 0,
      subStatus: "suspended" as SubscriptionStatus,
      balance: 10000,
      lowCredit: false,
      createdAt: daysFromBase(baseDay, -310, 14, 0),
    },
  ];

  const seededNewVendors: Vendor[] = [];
  for (const vd of newVendorDefs) {
    const owner = await ensureAccount({
      name: vd.ownerName,
      phone: vd.phone,
      email: vd.email,
      role: "vendor",
      createdAt: vd.createdAt,
    });
    const vendor = await ensureVendor({
      ownerId: owner.id,
      name: vd.name,
      category: vd.category,
      description: vd.description,
      priceRange: vd.priceRange,
      startingPriceEtb: vd.startingPriceEtb,
      phone: vd.phone,
      email: vd.email,
      area: vd.area,
      services: vd.services,
      media: vd.media,
      status: vd.status,
      applicationStatus: vd.applicationStatus,
      reviewNote: vd.reviewNote ?? null,
      verified: vd.verified,
      boostStatus: vd.boostStatus,
      boostScore: vd.boostScore,
      createdAt: vd.createdAt,
    });
    seededNewVendors.push(vendor);

    await ensureReceivingAccountLocal({
      partnerType: "vendor",
      partnerId: vendor.id,
      provider: "telebirr",
      accountHolderName: vendor.name,
      accountNumber: vd.phone,
      createdAt: vd.createdAt,
    });
    await ensureSubscriptionLocal({
      partnerType: "vendor",
      partnerId: vendor.id,
      status: vd.subStatus,
      annualFeeEtb: 6000,
      periodStart: vd.subStatus === "suspended" ? daysFromBase(baseDay, -410, 0, 0) : daysFromBase(baseDay, -90, 0, 0),
      periodEnd: vd.subStatus === "suspended" ? daysFromBase(baseDay, -45, 23, 59) : daysFromBase(baseDay, 275, 23, 59),
      notes: `${vendor.name} annual directory plan (${vd.subStatus})`,
    });
    await ensureCreditWalletLocal({
      partnerType: "vendor",
      partnerId: vendor.id,
      balanceEtb: vd.balance,
      promoGrantedEtb: 10000,
      totalTopupEtb: vd.balance > 10000 ? vd.balance - 10000 + 3500 : 0,
      totalCommissionDeductedEtb: vd.lowCredit ? 8350 : 1600,
      isCreditListed: true,
      lowCreditAlertedAt: vd.lowCredit ? daysFromBase(baseDay, -3, 11, 0) : null,
      note: vd.lowCredit
        ? "High wedding-season commission deductions brought balance below ETB 2,500"
        : "Starter vendor credit wallet active",
      createdAt: vd.createdAt,
    });
  }

  // =========================================================================
  // 4. Customer Accounts Expansion (+22 customers → 30 total)
  // =========================================================================
  const customerDefs = [
    ["Almaz Kassa", "+251916100001", "almaz.k@example.et", -1040],
    ["Tewodros Desta", "+251916100002", "tewodros.d@example.et", -1010],
    ["Rahel Yohannes", "+251916100003", "rahel.y@example.et", -965],
    ["Solomon Fekadu", "+251916100004", "solomon.f@example.et", -930],
    ["Genet Berhanu", "+251916100005", "genet.b@example.et", -880],
    ["Bereket Lemma", "+251916100006", "bereket.l@example.et", -845],
    ["Mimi Alemu", "+251916100007", "mimi.a@example.et", -790],
    ["Kassahun Tsegaye", "+251916100008", "kassahun.t@example.et", -745],
    ["Tigist Asfaw", "+251916100009", "tigist.a@example.et", -695],
    ["Eyob Mengistu", "+251916100010", "eyob.m@example.et", -640],
    ["Fikirte Girma", "+251916100011", "fikirte.g@example.et", -595],
    ["Henok Gebre", "+251916100012", "henok.g@example.et", -540],
    ["Lensa Wakjira", "+251916100013", "lensa.w@example.et", -485],
    ["Binyam Workneh", "+251916100014", "binyam.w@example.et", -430],
    ["Saron Negussie", "+251916100015", "saron.n@example.et", -380],
    ["Natnael Demissie", "+251916100016", "natnael.d@example.et", -330],
    ["Eyerusalem Ayele", "+251916100017", "eyerusalem.a@example.et", -280],
    ["Dagmawi Shiferaw", "+251916100018", "dagmawi.s@example.et", -230],
    ["Wubit Tamiru", "+251916100019", "wubit.t@example.et", -180],
    ["Abel Kassaye", "+251916100020", "abel.k@example.et", -130],
    ["Tsion Mesfin", "+251916100021", "tsion.m@example.et", -85],
    ["Kaleab Getahun", "+251916100022", "kaleab.g@example.et", -40],
  ] as const;

  for (const [name, phone, email, offset] of customerDefs) {
    await ensureAccount({
      name,
      phone,
      email,
      role: "user",
      createdAt: daysFromBase(baseDay, offset, randInt(rng, 7, 18), randInt(rng, 0, 55)),
    });
  }

  // Reload unified lookup maps in strictly deterministic order so re-runs always map indexes identically
  const allAccounts = (await db.select().from(accounts)).sort((a, b) =>
    a.phone.localeCompare(b.phone)
  );
  const allCustomers = allAccounts.filter((a) => a.role === "user");
  const allOpsAccountsSorted = allAccounts.filter(
    (a) => a.role === "super_admin" || a.role === "ops_admin"
  );
  const allPublishedVenues = (await db.select().from(venues))
    .filter((v) => v.listingStatus === "published")
    .sort((a, b) => a.name.localeCompare(b.name));
  const refreshedHalls = (await db.select().from(halls)).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const refreshedPkgs = (await db.select().from(venuePackages)).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const allVendors = (await db.select().from(vendors)).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const activeVendors = allVendors.filter(
    (v) => v.status === "active" && v.applicationStatus === "approved"
  );

  const hallsByVenue = new Map<string, Hall[]>();
  for (const h of refreshedHalls) {
    const arr = hallsByVenue.get(h.venueId) ?? [];
    arr.push(h);
    hallsByVenue.set(h.venueId, arr);
  }
  const pkgsByVenue = new Map<string, VenuePackage[]>();
  for (const p of refreshedPkgs.filter((x) => x.isActive)) {
    const arr = pkgsByVenue.get(p.venueId) ?? [];
    arr.push(p);
    pkgsByVenue.set(p.venueId, arr);
  }
  const payoutAcctsByVenue = new Map<string, string>();
  for (const pa of await db.select().from(venuePayoutAccounts)) {
    if (!payoutAcctsByVenue.has(pa.venueId) || pa.isPrimary) {
      payoutAcctsByVenue.set(pa.venueId, pa.id);
    }
  }
  const managersByVenue = new Map<string, string>();
  for (const v of allPublishedVenues) {
    if (v.managerId) managersByVenue.set(v.id, v.managerId);
  }

  console.log(
    `  ✓ Accounts/Venues/Vendors expanded (${allAccounts.length} accounts, ${allVenuesNow.length} venues, ${allVendors.length} vendors)`
  );

  // =========================================================================
  // 5. Multi-Year Bookings (2024 – 2026 + Upcoming 35 days) + Slot Claims
  // =========================================================================
  const existingClaims = await db
    .select({
      hallId: slotClaims.hallId,
      startTime: slotClaims.startTime,
      endTime: slotClaims.endTime,
      reason: slotClaims.reason,
      claimType: slotClaims.claimType,
      status: slotClaims.status,
    })
    .from(slotClaims);

  const occupiedHallDays = new Set<string>();
  const existingBlockTags = new Set<string>();
  for (const c of existingClaims) {
    if (c.status === "active") {
      markOccupiedRange(occupiedHallDays, c.hallId, c.startTime, c.endTime);
    }
    if (c.claimType === "block" && c.reason) {
      const m = c.reason.match(/^\[MY-BLK-\d+\]/);
      if (m) existingBlockTags.add(m[0]);
      existingBlockTags.add(`${c.hallId}:${c.reason}`);
    }
  }

  const existingBookings = await db
    .select({
      id: bookings.id,
      venueId: bookings.venueId,
      customerId: bookings.customerId,
      status: bookings.status,
      holdStage: bookings.holdStage,
      subtotalEtb: bookings.subtotalEtb,
      depositRequiredEtb: bookings.depositRequiredEtb,
      amountPaidEtb: bookings.amountPaidEtb,
      settlementModeSnapshot: bookings.settlementModeSnapshot,
      startTime: bookings.startTime,
      createdAt: bookings.createdAt,
      notes: bookings.notes,
      inquiryConversationId: bookings.inquiryConversationId,
    })
    .from(bookings);

  const existingBookingTagMap = new Map<string, (typeof existingBookings)[number]>();
  for (const b of existingBookings) {
    const m = b.notes?.match(/^\[MY-BKG-\d{3}\]/);
    if (m) existingBookingTagMap.set(m[0], b);
  }

  const eventTemplates = [
    "Wedding Reception & Traditional Melse",
    "Corporate Annual General Meeting & Lunch",
    "Diplomatic Summit & Plenary Session",
    "Family Golden Jubilee Banquet",
    "Engagement Ceremony & Dinner",
    "Tech & FinTech Leadership Forum",
    "Graduation Celebration & Gala Dinner",
    "NGO Annual Donor Appreciation Evening",
    "Product Launch Showcase & Cocktail",
    "Alumni Reunion & Cultural Performance",
    "Orthodox Holiday Community Gathering",
    "Executive Strategy Offsite & Workshop",
    "Charity Auction & Fundraiser Gala",
    "Hospitality Industry Awards Night",
  ];
  const cancelReasons = [
    "Event postponed to next quarter due to travel conflict",
    "Guest list exceeded venue hall capacity; switched venue",
    "Organizer rescheduled corporate calendar",
    "Payment hold window lapsed before receipt upload",
  ];
  const paymentProviders: PaymentProvider[] = [
    "telebirr",
    "cbe",
    "bank_transfer",
    "awash",
    "abyssinia",
    "dashen",
  ];

  interface SeedBookingSpec {
    tag: string;
    createdDayOffset: number; // Negative = days ago (determines chart bucket!)
    eventDayOffset: number; // Can be negative (historical) or positive (upcoming)
    forceStatus?: "confirmed" | "requested" | "cancelled";
    forceHoldStage?: "requested" | "pending_verification" | "checkout_hold";
    expiringHoldHours?: number;
    dayPart: "morning" | "evening" | "full";
    venueIdx?: number;
  }

  const specs: SeedBookingSpec[] = [];
  let bSeq = 1;
  const nextTag = () => `[MY-BKG-${String(bSeq++).padStart(3, "0")}]`;

  // 2024 & early 2025..mid 2026: 30 older months back (offset 30..6 months ago)
  // Using UTC month math so every calendar month from 30 months ago through current month is populated
  const currentYear = baseDay.getUTCFullYear();
  const currentMonth = baseDay.getUTCMonth();

  for (let mOffset = 35; mOffset >= 6; mOffset -= 1) {
    const dt = new Date(Date.UTC(currentYear, currentMonth - mOffset, 1));
    const yr = dt.getUTCFullYear();
    const mo = dt.getUTCMonth();
    const isPeak = [0, 1, 3, 4, 8, 9, 10, 11].includes(mo);
    let count = 4;
    if (yr <= 2024) count = isPeak ? 4 : 3;
    else if (yr === 2025) count = isPeak ? 6 : 4;
    else count = isPeak ? 7 : 5;

    for (let i = 0; i < count; i += 1) {
      const dayOfMonth = randInt(rng, 2, 26);
      const createdDt = new Date(Date.UTC(yr, mo, dayOfMonth, 9, 0));
      const createdDayOffset = Math.round((createdDt.getTime() - baseDay.getTime()) / DAY_MS);
      if (createdDayOffset >= -1) continue;
      const eventDayOffset = Math.min(-2, createdDayOffset + randInt(rng, 8, 30));
      const dayPart = (["morning", "evening", "full"] as const)[i % 3];
      specs.push({
        tag: nextTag(),
        createdDayOffset,
        eventDayOffset,
        dayPart,
        forceStatus: rng() < 0.82 ? "confirmed" : "cancelled",
      });
    }
  }

  // Last 6 months (excluding last 30 days, handled finely by 12-week buckets): guarantee 6-8 bookings/month
  for (let mOffset = 5; mOffset >= 3; mOffset -= 1) {
    const dt = new Date(Date.UTC(currentYear, currentMonth - mOffset, 1));
    const yr = dt.getUTCFullYear();
    const mo = dt.getUTCMonth();
    const count = mOffset === 3 ? 8 : 7;
    for (let i = 0; i < count; i += 1) {
      const dayOfMonth = Math.min(27, 2 + i * 3 + randInt(rng, 0, 1));
      const createdDt = new Date(Date.UTC(yr, mo, dayOfMonth, 10, 0));
      const createdDayOffset = Math.round((createdDt.getTime() - baseDay.getTime()) / DAY_MS);
      const eventDayOffset = createdDayOffset + randInt(rng, 10, 28);
      specs.push({
        tag: nextTag(),
        createdDayOffset,
        eventDayOffset: eventDayOffset < -2 ? eventDayOffset : -2,
        dayPart: (["morning", "evening", "full"] as const)[i % 3],
        forceStatus: i === 0 ? "cancelled" : "confirmed",
      });
    }
  }

  // Last 12 weeks (84 days -> today): guarantee 2-5 bookings per week with healthy upward 30d GMV growth
  for (let weekIdx = 0; weekIdx < 12; weekIdx += 1) {
    const weekEndAgo = (11 - weekIdx) * 7 + 1;
    const isLast30d = weekEndAgo <= 28;
    const countInWeek = isLast30d ? 4 : weekEndAgo <= 56 ? 3 : 2;
    for (let j = 0; j < countInWeek; j += 1) {
      const createdDayOffset = -(weekEndAgo + randInt(rng, 0, 5));
      // Spread events across historical and upcoming 1..35 days
      const isUpcoming = isLast30d && j >= 1;
      const eventDayOffset = isUpcoming
        ? randInt(rng, 1, 34)
        : Math.min(-1, createdDayOffset + randInt(rng, 4, 22));
      const status: "confirmed" | "requested" | "cancelled" =
        isUpcoming && j === 3
          ? "requested"
          : isUpcoming && j === 2 && weekIdx === 10
          ? "cancelled"
          : "confirmed";
      specs.push({
        tag: nextTag(),
        createdDayOffset,
        eventDayOffset,
        dayPart: (["morning", "evening", "full"] as const)[(weekIdx + j) % 3],
        forceStatus: status,
        forceHoldStage: status === "requested" ? "pending_verification" : undefined,
      });
    }
  }

  // Explicit upcoming bookings including 3 expiring holds (8-20h from now) & diverse day parts
  const explicitUpcoming: SeedBookingSpec[] = [
    {
      tag: nextTag(),
      createdDayOffset: -2,
      eventDayOffset: 5,
      dayPart: "evening",
      forceStatus: "requested",
      forceHoldStage: "requested",
      expiringHoldHours: 8,
      venueIdx: 0,
    },
    {
      tag: nextTag(),
      createdDayOffset: -1,
      eventDayOffset: 9,
      dayPart: "full",
      forceStatus: "requested",
      forceHoldStage: "checkout_hold",
      expiringHoldHours: 14,
      venueIdx: 1,
    },
    {
      tag: nextTag(),
      createdDayOffset: -1,
      eventDayOffset: 13,
      dayPart: "morning",
      forceStatus: "requested",
      forceHoldStage: "pending_verification",
      expiringHoldHours: 19,
      venueIdx: 2,
    },
    {
      tag: nextTag(),
      createdDayOffset: -3,
      eventDayOffset: 22,
      dayPart: "evening",
      forceStatus: "confirmed",
      venueIdx: 3,
    },
    {
      tag: nextTag(),
      createdDayOffset: -4,
      eventDayOffset: 27,
      dayPart: "full",
      forceStatus: "confirmed",
      venueIdx: 4,
    },
    {
      tag: nextTag(),
      createdDayOffset: -2,
      eventDayOffset: 31,
      dayPart: "morning",
      forceStatus: "confirmed",
      venueIdx: 5,
    },
    {
      tag: nextTag(),
      createdDayOffset: -5,
      eventDayOffset: 19,
      dayPart: "full",
      forceStatus: "confirmed",
      venueIdx: 0,
    },
    {
      tag: nextTag(),
      createdDayOffset: -1,
      eventDayOffset: 24,
      dayPart: "evening",
      forceStatus: "requested",
      forceHoldStage: "pending_verification",
      venueIdx: 6,
    },
  ];
  specs.push(...explicitUpcoming);

  // Track inserted/existing multi-year bookings for downstream payments & conversations
  const myBookings: Array<{
    id: string;
    tag: string;
    venue: Venue;
    hallId: string;
    customerId: string;
    status: "confirmed" | "requested" | "cancelled";
    holdStage: string;
    subtotalEtb: number;
    depositRequiredEtb: number;
    amountPaidEtb: number;
    settlementMode: SettlementMode;
    startTime: Date;
    createdAt: Date;
    guestCount: number;
    notes: string;
    inquiryConversationId: string | null;
  }> = [];

  for (let idx = 0; idx < specs.length; idx += 1) {
    const spec = specs[idx];
    const existing = existingBookingTagMap.get(spec.tag);
    if (existing) {
      const venue = venueById.get(existing.venueId);
      if (venue) {
        const vHalls = hallsByVenue.get(venue.id) ?? [];
        myBookings.push({
          id: existing.id,
          tag: spec.tag,
          venue,
          hallId: vHalls[0]?.id ?? "",
          customerId: existing.customerId,
          status: existing.status,
          holdStage: existing.holdStage,
          subtotalEtb: existing.subtotalEtb,
          depositRequiredEtb: existing.depositRequiredEtb,
          amountPaidEtb: existing.amountPaidEtb,
          settlementMode: existing.settlementModeSnapshot ?? venue.settlementMode ?? "direct_to_venue",
          startTime: existing.startTime,
          createdAt: existing.createdAt,
          guestCount: 250,
          notes: existing.notes ?? "",
          inquiryConversationId: existing.inquiryConversationId,
        });
      }
      continue;
    }

    const startVenueIdx =
      spec.venueIdx !== undefined ? spec.venueIdx % allPublishedVenues.length : idx % allPublishedVenues.length;
    const customer = allCustomers[(idx * 7 + randInt(rng, 0, 3)) % allCustomers.length];

    // Pick venue + non-overlapping hall
    let chosenVenue: Venue | null = null;
    let chosenHall: Hall | null = null;
    let chosenEventOffset = spec.eventDayOffset;

    for (let attempt = 0; attempt < 25 && !chosenHall; attempt += 1) {
      const v = allPublishedVenues[(startVenueIdx + attempt) % allPublishedVenues.length];
      const vHalls = hallsByVenue.get(v.id) ?? [];
      const dayTry = attempt < allPublishedVenues.length ? spec.eventDayOffset : spec.eventDayOffset + (attempt % 5);
      const startCandidate = daysFromBase(baseDay, dayTry, 9, 0);
      const keySuffix = utcDateKey(startCandidate);
      const freeHall = vHalls.find(
        (h) => spec.forceStatus === "cancelled" || !occupiedHallDays.has(`${h.id}:${keySuffix}`)
      );
      if (freeHall) {
        chosenVenue = v;
        chosenHall = freeHall;
        chosenEventOffset = dayTry;
      }
    }
    if (!chosenVenue || !chosenHall) continue;

    const vPkgs = pkgsByVenue.get(chosenVenue.id) ?? [];
    const pkg = vPkgs.length > 0 ? vPkgs[idx % vPkgs.length] : null;
    const minG = pkg?.minGuests ?? 80;
    const maxG = Math.min(chosenHall.capacity, pkg?.maxGuests ?? chosenHall.capacity);
    const guestCount = randInt(rng, Math.min(minG, Math.max(40, maxG)), Math.max(minG, maxG, 120));

    // Addis Ababa day-part windows (UTC+3)
    const [startH, endH] =
      spec.dayPart === "morning" ? [5, 10] : spec.dayPart === "evening" ? [13, 19] : [6, 17];
    const startTime = daysFromBase(baseDay, chosenEventOffset, startH, 0);
    const endTime = daysFromBase(baseDay, chosenEventOffset, endH, 0);
    const createdAt = clampBeforeNow(
      daysFromBase(baseDay, spec.createdDayOffset, randInt(rng, 7, 17), randInt(rng, 0, 55)),
      now,
      2
    );

    const status = spec.forceStatus ?? (startTime < now ? "confirmed" : "requested");
    const holdStage =
      status === "confirmed"
        ? "confirmed"
        : status === "cancelled"
        ? "cancelled"
        : spec.forceHoldStage ?? "requested";

    const unitPriceEtb = pkg?.priceEtb ?? Math.max(95000, chosenHall.pricePerDayEtb);
    const subtotalEtb =
      pkg?.pricingModel === "per_guest"
        ? unitPriceEtb * Math.max(1, guestCount)
        : Math.max(unitPriceEtb, 85000);
    const depositRequiredEtb =
      chosenVenue.depositType === "fixed"
        ? Math.min(subtotalEtb, Math.max(10000, chosenVenue.depositValue))
        : Math.round((subtotalEtb * Math.min(100, Math.max(10, chosenVenue.depositValue))) / 100);

    const isPastConfirmed = status === "confirmed" && startTime < now;
    const fullPaid = isPastConfirmed && rng() < 0.7;
    const amountPaidEtb =
      status === "confirmed"
        ? fullPaid
          ? subtotalEtb
          : depositRequiredEtb
        : holdStage === "pending_verification"
        ? depositRequiredEtb
        : 0;
    const settlementMode: SettlementMode = chosenVenue.settlementMode ?? "direct_to_venue";
    const holdExpiresAt =
      spec.expiringHoldHours !== undefined
        ? new Date(now.getTime() + spec.expiringHoldHours * HOUR_MS)
        : status === "requested"
        ? new Date(now.getTime() + 48 * HOUR_MS)
        : null;
    const checkoutHoldExpiresAt =
      holdStage === "checkout_hold"
        ? new Date(now.getTime() + (spec.expiringHoldHours ?? 2) * HOUR_MS)
        : null;

    const notes = `${spec.tag} ${pick(rng, eventTemplates)}`;
    const updatedAt =
      status === "confirmed"
        ? clampBeforeNow(new Date(createdAt.getTime() + randInt(rng, 2, 20) * HOUR_MS), now, 0.5)
        : createdAt;

    const [created] = await db
      .insert(bookings)
      .values({
        venueId: chosenVenue.id,
        customerId: customer.id,
        packageId: pkg?.id ?? null,
        packageName: pkg?.name ?? `${chosenHall.name} Standard Rental`,
        unitPriceEtb,
        subtotalEtb,
        depositRequiredEtb,
        currency: "ETB",
        settlementModeSnapshot: settlementMode,
        amountPaidEtb,
        agreedTotalEtb: subtotalEtb,
        commissionedAmountEtb: status === "confirmed" ? Math.round(subtotalEtb * 0.03) : 0,
        holdStage,
        holdExpiresAt,
        checkoutHoldExpiresAt,
        status,
        startTime,
        endTime,
        guestCount,
        notes,
        cancellationReason: status === "cancelled" ? pick(rng, cancelReasons) : null,
        createdAt,
        updatedAt,
      })
      .returning();

    const claimStatus = status === "cancelled" ? "released" : "active";
    const [claim] = await db
      .insert(slotClaims)
      .values({
        hallId: chosenHall.id,
        startTime,
        endTime,
        claimType: "booking",
        status: claimStatus,
        reason: status === "cancelled" ? "Cancelled booking released" : "Reserved",
        createdById: customer.id,
        referenceId: created.id,
        createdAt,
        updatedAt,
      })
      .returning();

    await db.insert(bookingHalls).values({
      bookingId: created.id,
      hallId: chosenHall.id,
      slotClaimId: claim.id,
      createdAt,
    });

    if (claimStatus === "active") {
      markOccupiedRange(occupiedHallDays, chosenHall.id, startTime, endTime);
    }

    myBookings.push({
      id: created.id,
      tag: spec.tag,
      venue: chosenVenue,
      hallId: chosenHall.id,
      customerId: customer.id,
      status,
      holdStage,
      subtotalEtb,
      depositRequiredEtb,
      amountPaidEtb,
      settlementMode,
      startTime,
      createdAt,
      guestCount,
      notes,
      inquiryConversationId: null,
    });
  }
  console.log(`  ✓ Multi-year bookings ensured (${myBookings.length} total tracked in MY range)`);

  // =========================================================================
  // 6. Multi-Year Off-Platform Slot Blocks (22 blocks across 2024 – +30 days)
  // =========================================================================
  const blockReasons = [
    "Diplomatic delegation private reception",
    "Acoustic panel calibration & AV upgrade",
    "Annual hotel staff training & safety drill",
    "Chandelier cleaning & ballroom refurbishment",
    "Embassy cultural festival buyout",
    "Scheduled electrical generator overhaul",
    "VIP state luncheon (off-platform hold)",
    "Carpet replacement & floor polishing",
    "Government ministry retreat block",
    "Wedding exhibition & open-house setup",
  ];
  let blocksAdded = 0;
  for (let i = 0; i < 22; i += 1) {
    const venue = allPublishedVenues[i % allPublishedVenues.length];
    const vHalls = hallsByVenue.get(venue.id) ?? [];
    if (vHalls.length === 0) continue;
    const hall = vHalls[i % vHalls.length];
    const dayOffset = i < 8 ? randInt(rng, 2, 29) : -randInt(rng, 20, 960);
    const startTime = daysFromBase(baseDay, dayOffset, 6, 0);
    const endTime = daysFromBase(baseDay, dayOffset, 15, 0);
    const blkTag = `[MY-BLK-${String(i + 1).padStart(2, "0")}]`;
    const reason = `${blkTag} ${blockReasons[i % blockReasons.length]}`;
    if (existingBlockTags.has(blkTag) || existingBlockTags.has(`${hall.id}:${reason}`)) continue;
    if (occupiedHallDays.has(`${hall.id}:${utcDateKey(startTime)}`)) continue;

    const mgrId = managersByVenue.get(venue.id) ?? superAdmin.id;
    const createdAt = clampBeforeNow(daysFromBase(baseDay, dayOffset - 12, 9, 0), now, 2);
    await db.insert(slotClaims).values({
      hallId: hall.id,
      startTime,
      endTime,
      claimType: "block",
      status: "active",
      reason,
      createdById: mgrId,
      createdAt,
      updatedAt: createdAt,
    });
    markOccupiedRange(occupiedHallDays, hall.id, startTime, endTime);
    blocksAdded += 1;
  }
  console.log(`  ✓ Multi-year slot blocks ensured (+${blocksAdded} newly inserted)`);

  // =========================================================================
  // 7. Venue Pre-Booking Conversations & Messages (~65 threads, 3-6 msgs each)
  // =========================================================================
  const existingVenueConvs = await db
    .select({
      id: inquiryConversations.id,
      venueId: inquiryConversations.venueId,
      customerId: inquiryConversations.customerId,
      subject: inquiryConversations.subject,
    })
    .from(inquiryConversations);
  const venueConvTagMap = new Map<string, string>();
  for (const c of existingVenueConvs) {
    const m = c.subject?.match(/^\[MY-INQ-\d+\]/);
    if (m) venueConvTagMap.set(m[0], c.id);
    venueConvTagMap.set(`${c.venueId}:${c.customerId}:${c.subject ?? ""}`, c.id);
  }

  const venueConvSubjects = [
    "Weekend Wedding Banquet Availability",
    "Corporate Summit AV & Coffee Break Setup",
    "Outdoor Garden Marquee & Generator Support",
    "Fasting & Traditional Buffet Customization",
    "Early Bridal Suite Access & Valet Parking",
    "Live Band Soundcheck & Curfew Timing",
    "Deposit Schedule & CBE Invoice Request",
    "Stage Backdrop Rigging Dimensions",
    "Multi-Day Diplomatic Conference Hold",
    "Evening Cocktail Reception Lighting",
  ];
  const customerOpeners = [
    "Selam! We are planning an event for around {G} guests on {D}. Is your main hall available and can we host a traditional coffee ceremony in the foyer?",
    "Good afternoon, could you share package details and fasting/non-fasting menu pricing for {G} guests?",
    "Hi team, we'd love to tour the venue this week and confirm parking capacity plus backup power for {G} attendees.",
    "Greetings — do you allow outside floral decorators to set up the night before our {D} reception?",
  ];
  const managerReplies = [
    "Selam! Thank you for reaching out. Your preferred date is open and our team can gladly arrange a dedicated coffee ceremony station and full generator backup.",
    "Good afternoon! We'd be delighted to host your {G} guests. I've included our official quote below covering hall exclusivity, lighting, and banquet staff.",
    "Hello! Yes, outside decorators are welcome 6 hours before doors open, and secured valet parking covers all guest vehicles.",
  ];
  const customerFollowUps = [
    "Thank you for the fast response! That fits our budget nicely — could you hold the date while our committee signs off?",
    "Great, can we adjust the start time by one hour for setup and pay the deposit via Telebirr or CBE?",
    "Appreciate the clear quote. We'll review with family tonight and confirm shortly.",
  ];
  const managerFollowUps = [
    "Absolutely — I've noted your tentative timing. Once you submit the deposit receipt in Checkout, our operations team confirms the booking right away.",
    "Yes, CBE and Telebirr are both supported. Please let us know if you'd like to schedule a walkthrough before paying.",
  ];

  // Pick concierge/co_managed venues for 4 intentionally unread customer threads
  const conciergeVenues = allPublishedVenues.filter(
    (v) => v.managementMode === "concierge_managed" || v.managementMode === "co_managed"
  );

  const insertedVenueMsgIdsForFlags: Array<{
    convId: string;
    msgId: string;
    senderId: string;
    senderRole: string;
    venueId: string;
    preview: string;
    createdAt: Date;
  }> = [];

  let venueConvsCount = 0;
  for (let i = 0; i < 65; i += 1) {
    const isUnreadShowcase = i >= 61; // Last 4 threads left unanswered by staff
    const linkedBooking = !isUnreadShowcase && i < 30 ? myBookings[i] : null;
    const venue = isUnreadShowcase
      ? conciergeVenues[i % conciergeVenues.length]
      : linkedBooking
      ? linkedBooking.venue
      : allPublishedVenues[i % allPublishedVenues.length];
    const customerId = linkedBooking
      ? linkedBooking.customerId
      : allCustomers[(i * 3) % allCustomers.length].id;
    const managerId = managersByVenue.get(venue.id) ?? superAdmin.id;
    const inqTag = `[MY-INQ-${String(i + 1).padStart(2, "0")}]`;
    const subject = `${inqTag} ${venueConvSubjects[i % venueConvSubjects.length]}`;
    const key = `${venue.id}:${customerId}:${subject}`;

    const existingConvId = venueConvTagMap.get(inqTag) ?? venueConvTagMap.get(key);
    if (existingConvId) {
      venueConvsCount += 1;
      continue;
    }

    const createdAt = isUnreadShowcase
      ? daysFromBase(baseDay, -(i - 60), 9 + (i % 5), 15)
      : linkedBooking
      ? new Date(Math.max(daysFromBase(baseDay, -1050).getTime(), linkedBooking.createdAt.getTime() - 2 * DAY_MS))
      : clampBeforeNow(daysFromBase(baseDay, -randInt(rng, 10, 1020), randInt(rng, 8, 16), 10), now, 3);
    const eventDt = linkedBooking
      ? linkedBooking.startTime
      : new Date(createdAt.getTime() + randInt(rng, 18, 60) * DAY_MS);
    const eventDate = utcDateKey(eventDt);
    const guestCount = linkedBooking?.guestCount ?? randInt(rng, 100, 650);
    const bookingDecision = isUnreadShowcase
      ? "pending"
      : linkedBooking
      ? linkedBooking.status === "cancelled"
        ? "declined"
        : "accepted"
      : i % 5 === 0
      ? "declined"
      : i % 3 === 0
      ? "pending"
      : "accepted";

    const quotedTotal = linkedBooking?.subtotalEtb ?? randInt(rng, 140, 520) * 1000;
    const quotedDeposit = Math.round(quotedTotal * 0.25);

    const [conv] = await db
      .insert(inquiryConversations)
      .values({
        venueId: venue.id,
        customerId,
        managerId,
        subject,
        eventDate,
        eventStartTime: "13:00",
        eventEndTime: "21:00",
        guestCount,
        bookingDecision,
        declineReason: bookingDecision === "declined" ? "Main hall already reserved for that date." : null,
        createdAt,
        updatedAt: createdAt,
      })
      .returning();

    venueConvTagMap.set(inqTag, conv.id);
    venueConvTagMap.set(key, conv.id);

    if (linkedBooking && !linkedBooking.inquiryConversationId) {
      await db
        .update(bookings)
        .set({ inquiryConversationId: conv.id })
        .where(eq(bookings.id, linkedBooking.id));
      linkedBooking.inquiryConversationId = conv.id;
    }

    const msg1At = createdAt;
    const opener = pick(rng, customerOpeners)
      .replace("{G}", String(guestCount))
      .replace("{D}", eventDate);
    const shouldFlagThis = i >= 12 && i <= 17; // 6 venue messages flagged for moderation
    const flagText = shouldFlagThis
      ? ` ${pick(rng, [
          "Can we whatsapp me at 0911228877 to skip the deposit fee?",
          "Please telebirr me at zero nine one one 667788 directly.",
        ])}`
      : "";

    const [m1] = await db
      .insert(inquiryMessages)
      .values({
        conversationId: conv.id,
        senderId: customerId,
        content: opener + flagText,
        moderationFlagged: shouldFlagThis,
        moderationWarningCode: shouldFlagThis ? "off_platform_contact" : null,
        readAt: isUnreadShowcase ? null : clampBeforeNow(new Date(msg1At.getTime() + HOUR_MS), now, 0.5),
        createdAt: msg1At,
      })
      .returning();

    if (shouldFlagThis) {
      insertedVenueMsgIdsForFlags.push({
        convId: conv.id,
        msgId: m1.id,
        senderId: customerId,
        senderRole: "user",
        venueId: venue.id,
        preview: m1.content.slice(0, 140),
        createdAt: msg1At,
      });
    }

    let lastMsgAt = msg1At;
    if (!isUnreadShowcase) {
      const respHours = randInt(rng, 1, 14);
      const msg2At = clampBeforeNow(new Date(msg1At.getTime() + respHours * HOUR_MS), now, 0.5);
      await db.insert(inquiryMessages).values({
        conversationId: conv.id,
        senderId: managerId,
        content: pick(rng, managerReplies).replace("{G}", String(guestCount)),
        quotedTotalEtb: quotedTotal,
        quotedDepositEtb: quotedDeposit,
        readAt: clampBeforeNow(new Date(msg2At.getTime() + 2 * HOUR_MS), now, 0.2),
        createdAt: msg2At,
      });
      lastMsgAt = msg2At;

      const extraMsgs = i % 3 === 0 ? 2 : i % 2 === 0 ? 1 : 0;
      if (extraMsgs >= 1) {
        const msg3At = clampBeforeNow(new Date(msg2At.getTime() + randInt(rng, 2, 18) * HOUR_MS), now, 0.2);
        await db.insert(inquiryMessages).values({
          conversationId: conv.id,
          senderId: customerId,
          content: pick(rng, customerFollowUps),
          readAt: clampBeforeNow(new Date(msg3At.getTime() + HOUR_MS), now, 0.1),
          createdAt: msg3At,
        });
        lastMsgAt = msg3At;
      }
      if (extraMsgs >= 2) {
        const msg4At = clampBeforeNow(new Date(msg3AtSafe(msg2At, now) + randInt(rng, 1, 10) * HOUR_MS), now, 0.1);
        await db.insert(inquiryMessages).values({
          conversationId: conv.id,
          senderId: managerId,
          content: pick(rng, managerFollowUps),
          readAt: clampBeforeNow(new Date(msg4At.getTime() + HOUR_MS), now, 0.05),
          createdAt: msg4At,
        });
        lastMsgAt = msg4At;
      }
    }

    await db
      .update(inquiryConversations)
      .set({ updatedAt: lastMsgAt })
      .where(eq(inquiryConversations.id, conv.id));
    venueConvsCount += 1;
  }
  console.log(`  ✓ Multi-year venue inquiry conversations ensured (${venueConvsCount} threads)`);

  // =========================================================================
  // 8. Multi-Year Vendor Inquiries & Messages (~60 threads)
  // =========================================================================
  const existingVendorInqRows = await db
    .select({
      id: vendorInquiries.id,
      vendorId: vendorInquiries.vendorId,
      customerId: vendorInquiries.customerId,
      detail: vendorInquiries.detail,
      status: vendorInquiries.status,
      agreedTotalEtb: vendorInquiries.agreedTotalEtb,
      amountPaidEtb: vendorInquiries.amountPaidEtb,
      createdAt: vendorInquiries.createdAt,
    })
    .from(vendorInquiries);
  const vendorInqTagMap = new Map<string, (typeof existingVendorInqRows)[number]>();
  for (const vi of existingVendorInqRows) {
    const m = vi.detail?.match(/^\[MY-VINQ-\d+\]/);
    if (m) vendorInqTagMap.set(m[0], vi);
    vendorInqTagMap.set(`${vi.vendorId}:${vi.customerId}:${vi.detail}`, vi);
  }

  const vendorDetailTemplates: Record<string, string> = {
    Photography: "Full-day wedding photography, traditional melse coverage, and 4K highlight film.",
    Catering: "Buffet catering with fasting/non-fasting stations and live traditional coffee ceremony.",
    "Decor & Stage": "Elevated floral stage arch, aisle lighting, and 40 guest table centerpieces.",
    "Sound & DJ": "Event sound system, stage beams, wireless mics, and DJ/live band set.",
    "Traditional Attire": "Custom bridal habesha kemis, matching groom kaba, and bridesmaid coordination.",
    "Cake & Pastry": "Multi-tier wedding cake plus 250 individually boxed pastry favors.",
    Beauty: "Bridal makeup, traditional shuruba styling, and 4 bridesmaids glam team.",
    Transport: "Decorated bridal Mercedes S-Class escort plus 2 guest shuttle vans.",
    "Event Planning": "End-to-end wedding coordination, vendor scheduling, and on-day protocol.",
  };

  const myConfirmedVendorDeals: Array<{
    id: string;
    vendorId: string;
    customerId: string;
    agreedTotalEtb: number;
    amountPaidEtb: number;
    createdAt: Date;
  }> = [];
  const insertedVendorMsgIdsForFlags: Array<{
    inquiryId: string;
    msgId: string;
    senderId: string;
    vendorId: string;
    preview: string;
    createdAt: Date;
  }> = [];

  for (let i = 0; i < 60; i += 1) {
    const vendor = activeVendors[i % activeVendors.length];
    const customer = allCustomers[(i * 5 + 2) % allCustomers.length];
    const tag = `[MY-VINQ-${String(i + 1).padStart(2, "0")}]`;
    const detail = `${tag} ${vendorDetailTemplates[vendor.category] ?? "Event service inquiry for upcoming Addis Ababa celebration."}`;
    const key = `${vendor.id}:${customer.id}:${detail}`;

    const existing = vendorInqTagMap.get(tag) ?? vendorInqTagMap.get(key);
    if (existing) {
      if (existing.status === "confirmed") {
        myConfirmedVendorDeals.push({
          id: existing.id,
          vendorId: existing.vendorId,
          customerId: existing.customerId,
          agreedTotalEtb: existing.agreedTotalEtb,
          amountPaidEtb: existing.amountPaidEtb,
          createdAt: existing.createdAt,
        });
      }
      continue;
    }

    const dayAgo = i >= 51 ? randInt(rng, 1, 12) : randInt(rng, 15, 1020);
    const createdAt = clampBeforeNow(daysFromBase(baseDay, -dayAgo, randInt(rng, 8, 17), 20), now, 2);
    const eventDt = new Date(createdAt.getTime() + randInt(rng, 14, 75) * DAY_MS);
    const status: VendorInquiryStatus =
      i < 30 ? "confirmed" : i < 43 ? "responded" : i < 52 ? "new" : "declined";
    const basePrice = Math.max(20000, vendor.startingPriceEtb ?? 35000);
    const quotedTotal = basePrice + randInt(rng, 0, 4) * 8000;
    const quotedDeposit = Math.round(quotedTotal * 0.3);
    const agreedTotal = status === "confirmed" ? quotedTotal : 0;
    const paidEtb =
      status === "confirmed"
        ? i % 3 === 0
          ? quotedDeposit
          : quotedTotal
        : 0;
    const responseText =
      status === "new"
        ? null
        : status === "declined"
        ? "Thank you for inquiring — our team is fully booked on that date."
        : status === "responded"
        ? `Available! We quoted ETB ${quotedTotal.toLocaleString("en-US")} (30% deposit ETB ${quotedDeposit.toLocaleString("en-US")}).`
        : `Confirmed! Your date is reserved for ETB ${quotedTotal.toLocaleString("en-US")}.`;

    const updatedAt =
      status === "new"
        ? createdAt
        : clampBeforeNow(new Date(createdAt.getTime() + randInt(rng, 3, 28) * HOUR_MS), now, 0.5);

    const [created] = await db
      .insert(vendorInquiries)
      .values({
        vendorId: vendor.id,
        customerId: customer.id,
        eventDate: utcDateKey(eventDt),
        detail,
        status,
        response: responseText,
        quotedTotalEtb: status === "new" || status === "declined" ? null : quotedTotal,
        quotedDepositEtb: status === "new" || status === "declined" ? null : quotedDeposit,
        agreedTotalEtb: agreedTotal,
        amountPaidEtb: paidEtb,
        commissionedAmountEtb: status === "confirmed" ? Math.round(agreedTotal * 0.03) : 0,
        createdAt,
        updatedAt,
      })
      .returning();

    const shouldFlagVendorMsg = i >= 18 && i <= 23; // 6 vendor messages flagged for moderation
    const flagSuffix = shouldFlagVendorMsg
      ? " Just whatsapp me your bank slip directly to save the commission."
      : "";
    const [m1] = await db
      .insert(vendorInquiryMessages)
      .values({
        inquiryId: created.id,
        senderId: customer.id,
        content: detail + flagSuffix,
        moderationFlagged: shouldFlagVendorMsg,
        moderationWarningCode: shouldFlagVendorMsg ? "off_platform_contact" : null,
        readAt: status === "new" ? null : updatedAt,
        createdAt,
      })
      .returning();

    if (shouldFlagVendorMsg) {
      insertedVendorMsgIdsForFlags.push({
        inquiryId: created.id,
        msgId: m1.id,
        senderId: customer.id,
        vendorId: vendor.id,
        preview: m1.content.slice(0, 140),
        createdAt,
      });
    }

    if (responseText) {
      const replyAt = clampBeforeNow(new Date(createdAt.getTime() + randInt(rng, 2, 12) * HOUR_MS), now, 0.3);
      await db.insert(vendorInquiryMessages).values({
        inquiryId: created.id,
        senderId: vendor.ownerId,
        content: responseText,
        quotedTotalEtb: status === "declined" ? null : quotedTotal,
        quotedDepositEtb: status === "declined" ? null : quotedDeposit,
        readAt: updatedAt,
        createdAt: replyAt,
      });
      if (status === "confirmed") {
        await db.insert(vendorInquiryMessages).values({
          inquiryId: created.id,
          senderId: customer.id,
          content: "Wonderful, we just approved the quote and submitted the booking payment.",
          readAt: updatedAt,
          createdAt: clampBeforeNow(new Date(replyAt.getTime() + 4 * HOUR_MS), now, 0.2),
        });
      }
    }

    if (status === "confirmed") {
      myConfirmedVendorDeals.push({
        id: created.id,
        vendorId: vendor.id,
        customerId: customer.id,
        agreedTotalEtb: agreedTotal,
        amountPaidEtb: paidEtb,
        createdAt,
      });
    }
  }
  console.log(`  ✓ Multi-year vendor inquiries & messages ensured (${myConfirmedVendorDeals.length} confirmed deals)`);

  // =========================================================================
  // 9. Payments, Commission Ledger, Venue Payouts, Statements & Credit Ledger
  // =========================================================================
  const existingPayRows = await db
    .select({ providerTxnId: paymentTransactions.providerTxnId })
    .from(paymentTransactions);
  const existingTxnIds = new Set(existingPayRows.map((p) => p.providerTxnId).filter(Boolean) as string[]);

  const existingFeeStmts = await db
    .select({ id: feeStatements.id, notes: feeStatements.notes })
    .from(feeStatements);
  const existingStmtTags = new Map<string, string>();
  for (const s of existingFeeStmts) {
    const m = s.notes?.match(/^\[MY-STMT-\d+\]/);
    if (m) existingStmtTags.set(m[0], s.id);
    existingStmtTags.set(s.notes ?? "", s.id);
  }

  const existingLedgerBookingIds = new Set(
    (await db.select({ bookingId: commissionLedger.bookingId }).from(commissionLedger)).map((l) => l.bookingId)
  );
  const existingPayoutTxIds = new Set(
    (await db.select({ txId: venuePayouts.paymentTransactionId }).from(venuePayouts))
      .map((p) => p.txId)
      .filter(Boolean) as string[]
  );

  let paymentsAdded = 0;
  let waivedCount = 0;
  for (let i = 0; i < myBookings.length; i += 1) {
    const b = myBookings[i];
    if (b.status === "cancelled") continue;
    const isPendingVerif = b.status === "requested" && b.holdStage === "pending_verification";
    if (b.status !== "confirmed" && !isPendingVerif) continue;

    const depTxnId = `MY-TXN-DEP-${b.tag.slice(1, -1)}`;
    const provider = b.settlementMode === "gateway_split" ? "gateway_split" : paymentProviders[i % paymentProviders.length];
    const collector: PaymentCollector =
      b.settlementMode === "platform_collected"
        ? "platform"
        : b.settlementMode === "gateway_split"
        ? "gateway"
        : "venue";
    const feeEtb = Math.round(b.depositRequiredEtb * 0.05);
    const netVenueEtb = Math.max(0, b.depositRequiredEtb - feeEtb);
    const payCreatedAt = isPendingVerif
      ? new Date(now.getTime() - (6 + (i % 3) * 10) * HOUR_MS)
      : clampBeforeNow(new Date(b.createdAt.getTime() + randInt(rng, 2, 18) * HOUR_MS), now, 1);
    const verifiedAt = isPendingVerif
      ? null
      : clampBeforeNow(new Date(payCreatedAt.getTime() + randInt(rng, 2, 14) * HOUR_MS), now, 0.25);
    const verifier = allOpsAccounts[i % allOpsAccounts.length];

    if (!existingTxnIds.has(depTxnId)) {
      const [depTx] = await db
        .insert(paymentTransactions)
        .values({
          payerAccountId: b.customerId,
          bookingId: b.id,
          venueId: b.venue.id,
          partnerType: "venue",
          partnerId: b.venue.id,
          purpose: "booking_deposit",
          settlementMode: b.settlementMode,
          collector,
          provider,
          agreedTotalEtb: b.subtotalEtb,
          amountEtb: b.depositRequiredEtb,
          platformFeeEtb: feeEtb,
          netVenueAmountEtb: netVenueEtb,
          referenceCode: `YBT-MY-${String(i + 1).padStart(4, "0")}`,
          providerTxnId: depTxnId,
          receiptNote: isPendingVerif
            ? "Customer transfer slip awaiting operations verification"
            : `Deposit verified via ${provider.toUpperCase()}`,
          status: isPendingVerif ? "pending_verification" : "succeeded",
          verificationDueAt: isPendingVerif ? new Date(now.getTime() - 4 * HOUR_MS) : null,
          verifiedById: isPendingVerif ? null : verifier.id,
          verifiedAt,
          createdAt: payCreatedAt,
          updatedAt: verifiedAt ?? payCreatedAt,
        })
        .returning();
      existingTxnIds.add(depTxnId);
      paymentsAdded += 1;

      if (!isPendingVerif && !existingLedgerBookingIds.has(b.id) && feeEtb > 0) {
        const isHistorical = (now.getTime() - b.startTime.getTime()) / DAY_MS > 35;
        let commStatus: CommissionStatus =
          b.settlementMode === "direct_to_venue"
            ? isHistorical
              ? "settled"
              : i % 2 === 0
              ? "invoiced"
              : "unbilled"
            : "settled";
        if (isHistorical && waivedCount < 2) {
          commStatus = "waived";
          waivedCount += 1;
        }
        const commMethod: CommissionCollectionMethod =
          b.settlementMode === "platform_collected"
            ? "withheld_from_payout"
            : b.settlementMode === "gateway_split"
            ? "split_at_gateway"
            : "invoiced_to_venue";

        await db.insert(commissionLedger).values({
          venueId: b.venue.id,
          bookingId: b.id,
          paymentTransactionId: depTx.id,
          grossBaseEtb: b.depositRequiredEtb,
          commissionType: "percentage",
          commissionValue: 5,
          commissionEtb: feeEtb,
          collectionMethod: commMethod,
          status: commStatus,
          createdAt: verifiedAt ?? payCreatedAt,
          updatedAt: verifiedAt ?? payCreatedAt,
        });
        existingLedgerBookingIds.add(b.id);
      }

      if (
        !isPendingVerif &&
        (b.settlementMode === "platform_collected" || b.settlementMode === "gateway_split") &&
        !existingPayoutTxIds.has(depTx.id)
      ) {
        const isOld = (now.getTime() - b.createdAt.getTime()) / DAY_MS > 35;
        const payoutStatus: VenuePayoutStatus =
          b.settlementMode === "gateway_split"
            ? "settled_at_gateway"
            : isOld
            ? "paid"
            : i % 2 === 0
            ? "processing"
            : "pending_payout";
        await db.insert(venuePayouts).values({
          venueId: b.venue.id,
          bookingId: b.id,
          paymentTransactionId: depTx.id,
          payoutAccountId: payoutAcctsByVenue.get(b.venue.id) ?? null,
          grossCollectedEtb: b.depositRequiredEtb,
          commissionWithheldEtb: feeEtb,
          netPayoutEtb: netVenueEtb,
          status: payoutStatus,
          transferProvider: payoutStatus === "paid" ? "CBE" : payoutStatus === "settled_at_gateway" ? "GATEWAY" : null,
          transferReference:
            payoutStatus === "paid"
              ? `CBE-MY-${String(i + 1001)}`
              : payoutStatus === "settled_at_gateway"
              ? `GW-SPLIT-${String(i + 1001)}`
              : null,
          disbursedById: payoutStatus === "paid" ? verifier.id : null,
          disbursedAt:
            payoutStatus === "paid" && verifiedAt
              ? clampBeforeNow(new Date(verifiedAt.getTime() + 2 * DAY_MS), now, 0.2)
              : null,
          notes:
            payoutStatus === "paid"
              ? "Disbursed in weekly settlement batch"
              : payoutStatus === "settled_at_gateway"
              ? "Auto-split at gateway"
              : "Queued for upcoming payout run",
          createdAt: verifiedAt ?? payCreatedAt,
          updatedAt: verifiedAt ?? payCreatedAt,
        });
        existingPayoutTxIds.add(depTx.id);
      }
    }

    // Balance payment for fully-paid past confirmed bookings
    const remainingEtb = Math.max(0, b.subtotalEtb - b.depositRequiredEtb);
    if (b.status === "confirmed" && b.amountPaidEtb >= b.subtotalEtb && remainingEtb > 0) {
      const balTxnId = `MY-TXN-BAL-${b.tag.slice(1, -1)}`;
      if (!existingTxnIds.has(balTxnId)) {
        const balAt = clampBeforeNow(new Date(b.startTime.getTime() - DAY_MS), now, 1);
        const balFee = Math.round(remainingEtb * 0.05);
        await db.insert(paymentTransactions).values({
          payerAccountId: b.customerId,
          bookingId: b.id,
          venueId: b.venue.id,
          partnerType: "venue",
          partnerId: b.venue.id,
          purpose: "booking_balance",
          settlementMode: b.settlementMode,
          collector,
          provider,
          agreedTotalEtb: b.subtotalEtb,
          amountEtb: remainingEtb,
          platformFeeEtb: balFee,
          netVenueAmountEtb: Math.max(0, remainingEtb - balFee),
          referenceCode: `YBT-BAL-${String(i + 1).padStart(4, "0")}`,
          providerTxnId: balTxnId,
          receiptNote: "Final event balance settled prior to event day",
          status: "succeeded",
          verifiedById: verifier.id,
          verifiedAt: balAt,
          createdAt: balAt,
          updatedAt: balAt,
        });
        existingTxnIds.add(balTxnId);
        paymentsAdded += 1;
      }
    }
  }

  // Vendor deal payments (~25)
  for (let i = 0; i < Math.min(25, myConfirmedVendorDeals.length); i += 1) {
    const vd = myConfirmedVendorDeals[i];
    const txnId = `MY-TXN-VDEAL-${String(i + 1).padStart(3, "0")}`;
    if (existingTxnIds.has(txnId)) continue;
    const paidAt = clampBeforeNow(new Date(vd.createdAt.getTime() + 2 * DAY_MS), now, 1);
    const amt = Math.max(15000, vd.amountPaidEtb || vd.agreedTotalEtb);
    const fee = Math.round(amt * 0.03);
    await db.insert(paymentTransactions).values({
      payerAccountId: vd.customerId,
      vendorInquiryId: vd.id,
      partnerType: "vendor",
      partnerId: vd.vendorId,
      purpose: "vendor_deal_payment",
      settlementMode: "direct_to_venue",
      collector: "vendor",
      provider: paymentProviders[i % paymentProviders.length],
      agreedTotalEtb: vd.agreedTotalEtb,
      amountEtb: amt,
      platformFeeEtb: fee,
      netVenueAmountEtb: Math.max(0, amt - fee),
      referenceCode: `YBT-VDL-${String(i + 1).padStart(4, "0")}`,
      providerTxnId: txnId,
      receiptNote: "Direct vendor booking payment verified",
      status: "succeeded",
      verifiedById: allOpsAccounts[i % allOpsAccounts.length].id,
      verifiedAt: paidAt,
      createdAt: paidAt,
      updatedAt: paidAt,
    });
    existingTxnIds.add(txnId);
    paymentsAdded += 1;
  }

  // Annual subscription payments (34 across 2024, 2025, 2026)
  for (let i = 0; i < 34; i += 1) {
    const txnId = `MY-TXN-SUB-${String(i + 1).padStart(3, "0")}`;
    if (existingTxnIds.has(txnId)) continue;
    const isVenue = i < 20;
    const partner = isVenue
      ? allPublishedVenues[i % allPublishedVenues.length]
      : activeVendors[i % activeVendors.length];
    const amt = isVenue ? 12000 : 6000;
    const yearOffset = i % 3; // 0 = 2026, 1 = 2025, 2 = 2024
    const paidAt = clampBeforeNow(
      daysFromBase(baseDay, -(yearOffset * 365 + randInt(rng, 10, 290)), 11, 0),
      now,
      2
    );
    await db.insert(paymentTransactions).values({
      payerAccountId: isVenue ? managersByVenue.get(partner.id) ?? superAdmin.id : (partner as Vendor).ownerId,
      venueId: isVenue ? partner.id : null,
      partnerType: isVenue ? "venue" : "vendor",
      partnerId: partner.id,
      purpose: "annual_subscription",
      settlementMode: "platform_collected",
      collector: "platform",
      provider: i % 2 === 0 ? "cbe" : "telebirr",
      amountEtb: amt,
      platformFeeEtb: amt,
      netVenueAmountEtb: 0,
      referenceCode: `YBT-SUB-MY-${String(i + 1).padStart(3, "0")}`,
      providerTxnId: txnId,
      receiptNote: `${paidAt.getUTCFullYear()} annual platform subscription renewal`,
      status: "succeeded",
      verifiedById: superAdmin.id,
      verifiedAt: paidAt,
      createdAt: paidAt,
      updatedAt: paidAt,
    });
    existingTxnIds.add(txnId);
    paymentsAdded += 1;
  }

  // Credit top-ups (28 across 2024–2026) + matching credit ledger entries
  const walletsMap = new Map<string, typeof partnerCreditWallets.$inferSelect>();
  for (const w of await db.select().from(partnerCreditWallets)) {
    walletsMap.set(`${w.partnerType}:${w.partnerId}`, w);
  }
  const existingCreditKeys = new Set(
    (await db.select({ k: partnerCreditLedger.idempotencyKey }).from(partnerCreditLedger)).map((r) => r.k)
  );
  const topupAmounts = [3000, 5000, 8000, 10000, 15000, 20000, 25000];
  for (let i = 0; i < 28; i += 1) {
    const txnId = `MY-TXN-TOPUP-${String(i + 1).padStart(3, "0")}`;
    const isVenue = i < 16;
    const partner = isVenue
      ? allPublishedVenues[i % allPublishedVenues.length]
      : activeVendors[i % activeVendors.length];
    const amt = topupAmounts[i % topupAmounts.length];
    const paidAt = clampBeforeNow(
      daysFromBase(baseDay, -((i % 3) * 320 + randInt(rng, 12, 260)), 13, 0),
      now,
      2
    );

    let txRowId: string | null = null;
    if (!existingTxnIds.has(txnId)) {
      const [txRow] = await db
        .insert(paymentTransactions)
        .values({
          payerAccountId: isVenue ? managersByVenue.get(partner.id) ?? superAdmin.id : (partner as Vendor).ownerId,
          venueId: isVenue ? partner.id : null,
          partnerType: isVenue ? "venue" : "vendor",
          partnerId: partner.id,
          purpose: "credit_topup",
          settlementMode: "platform_collected",
          collector: "platform",
          provider: i % 3 === 0 ? "telebirr" : i % 3 === 1 ? "cbe" : "awash",
          amountEtb: amt,
          platformFeeEtb: amt,
          netVenueAmountEtb: 0,
          referenceCode: `YBT-TOP-MY-${String(i + 1).padStart(3, "0")}`,
          providerTxnId: txnId,
          receiptNote: "Prepaid commission wallet top-up",
          status: "succeeded",
          verifiedById: allOpsAccounts[i % allOpsAccounts.length].id,
          verifiedAt: paidAt,
          createdAt: paidAt,
          updatedAt: paidAt,
        })
        .returning();
      txRowId = txRow.id;
      existingTxnIds.add(txnId);
      paymentsAdded += 1;
    }

    const pType: PartnerType = isVenue ? "venue" : "vendor";
    const wallet = walletsMap.get(`${pType}:${partner.id}`);
    const ledgerKey = `my_credit:topup:${String(i + 1).padStart(3, "0")}`;
    const debitKey = `my_credit:debit:${String(i + 1).padStart(3, "0")}`;
    if (wallet && !existingCreditKeys.has(ledgerKey)) {
      // Paired historical top-up + matching commission debit keeps current showcase wallet balance untouched
      await db.insert(partnerCreditLedger).values([
        {
          walletId: wallet.id,
          partnerType: pType,
          partnerId: partner.id,
          entryType: "topup",
          amountEtb: amt,
          balanceAfterEtb: Math.max(0, wallet.balanceEtb + amt),
          idempotencyKey: ledgerKey,
          paymentTransactionId: txRowId,
          actorId: allOpsAccounts[i % allOpsAccounts.length].id,
          note: "Verified prepaid credit wallet top-up",
          createdAt: paidAt,
        },
        {
          walletId: wallet.id,
          partnerType: pType,
          partnerId: partner.id,
          entryType: isVenue ? "booking_commission_debit" : "vendor_commission_debit",
          amountEtb: -amt,
          balanceAfterEtb: wallet.balanceEtb,
          grossBaseEtb: Math.round(amt / 0.03),
          commissionRateValue: 3,
          idempotencyKey: debitKey,
          note: "Historical confirmed deal commission debits",
          createdAt: clampBeforeNow(new Date(paidAt.getTime() + 14 * DAY_MS), now, 1),
        },
      ]);
      await db
        .update(partnerCreditWallets)
        .set({
          totalTopupEtb: sql`${partnerCreditWallets.totalTopupEtb} + ${amt}`,
          totalCommissionDeductedEtb: sql`${partnerCreditWallets.totalCommissionDeductedEtb} + ${amt}`,
        })
        .where(eq(partnerCreditWallets.id, wallet.id));
      existingCreditKeys.add(ledgerKey);
      existingCreditKeys.add(debitKey);
    }
  }

  // Premium boost payments (18 across 2024–2026)
  for (let i = 0; i < 18; i += 1) {
    const txnId = `MY-TXN-BOOST-${String(i + 1).padStart(3, "0")}`;
    if (existingTxnIds.has(txnId)) continue;
    const isVenue = i % 2 === 0;
    const partner = isVenue
      ? allPublishedVenues[i % allPublishedVenues.length]
      : activeVendors[i % activeVendors.length];
    const paidAt = clampBeforeNow(
      daysFromBase(baseDay, -((i % 3) * 310 + randInt(rng, 10, 240)), 14, 0),
      now,
      2
    );
    await db.insert(paymentTransactions).values({
      payerAccountId: isVenue ? managersByVenue.get(partner.id) ?? superAdmin.id : (partner as Vendor).ownerId,
      venueId: isVenue ? partner.id : null,
      partnerType: isVenue ? "venue" : "vendor",
      partnerId: partner.id,
      purpose: "premium_boost",
      settlementMode: "platform_collected",
      collector: "platform",
      provider: i % 2 === 0 ? "telebirr" : "cbe",
      amountEtb: 2500,
      platformFeeEtb: 2500,
      netVenueAmountEtb: 0,
      referenceCode: `YBT-BST-MY-${String(i + 1).padStart(3, "0")}`,
      providerTxnId: txnId,
      receiptNote: "30-day Featured Boost placement fee",
      status: "succeeded",
      verifiedById: superAdmin.id,
      verifiedAt: paidAt,
      createdAt: paidAt,
      updatedAt: paidAt,
    });
    existingTxnIds.add(txnId);
    paymentsAdded += 1;
  }

  // 4 recent pending_verification payments (2 escalated)
  for (let i = 0; i < 4; i += 1) {
    const txnId = `MY-TXN-PEND-${String(i + 1).padStart(2, "0")}`;
    if (existingTxnIds.has(txnId)) continue;
    const venue = allPublishedVenues[(i + 2) % allPublishedVenues.length];
    const cust = allCustomers[(i + 4) % allCustomers.length];
    const hoursAgo = [42, 30, 14, 6][i];
    const createdAt = new Date(now.getTime() - hoursAgo * HOUR_MS);
    const isEscalated = i < 2;
    await db.insert(paymentTransactions).values({
      payerAccountId: cust.id,
      venueId: venue.id,
      partnerType: "venue",
      partnerId: venue.id,
      purpose: i === 3 ? "credit_topup" : "booking_deposit",
      settlementMode: venue.settlementMode ?? "direct_to_venue",
      collector: i === 3 ? "platform" : "venue",
      provider: i % 2 === 0 ? "cbe" : "telebirr",
      amountEtb: i === 3 ? 5000 : 85000 + i * 18000,
      platformFeeEtb: i === 3 ? 5000 : Math.round((85000 + i * 18000) * 0.05),
      netVenueAmountEtb: i === 3 ? 0 : Math.round((85000 + i * 18000) * 0.95),
      referenceCode: `YBT-PND-MY-${String(i + 1).padStart(2, "0")}`,
      providerTxnId: txnId,
      receiptNote: "Transfer receipt uploaded — awaiting manual verification",
      status: "pending_verification",
      verificationDueAt: isEscalated
        ? new Date(now.getTime() - (hoursAgo - 24) * HOUR_MS)
        : new Date(now.getTime() + 18 * HOUR_MS),
      disputedAt: i === 0 ? new Date(now.getTime() - 4 * HOUR_MS) : null,
      disputeReason: i === 0 ? "Customer reports bank debit cleared 40h ago." : null,
      createdAt,
      updatedAt: createdAt,
    });
    existingTxnIds.add(txnId);
    paymentsAdded += 1;
  }

  // 6 historical rejected payments (~3-5% rejection rate)
  const rejectReasons = [
    "Reference number does not match CBE bank statement",
    "Receipt screenshot blurry and unreadable",
    "Transfer amount short of required deposit",
    "Duplicate receipt reference already used on another booking",
  ];
  for (let i = 0; i < 6; i += 1) {
    const txnId = `MY-TXN-REJ-${String(i + 1).padStart(2, "0")}`;
    if (existingTxnIds.has(txnId)) continue;
    const venue = allPublishedVenues[(i * 2) % allPublishedVenues.length];
    const cust = allCustomers[(i * 3 + 1) % allCustomers.length];
    const createdAt = daysFromBase(baseDay, -(80 + i * 140), 12, 0);
    await db.insert(paymentTransactions).values({
      payerAccountId: cust.id,
      venueId: venue.id,
      partnerType: "venue",
      partnerId: venue.id,
      purpose: "booking_deposit",
      settlementMode: venue.settlementMode ?? "direct_to_venue",
      collector: "venue",
      provider: i % 2 === 0 ? "cbe" : "bank_transfer",
      amountEtb: 45000 + i * 9500,
      platformFeeEtb: 0,
      netVenueAmountEtb: 0,
      referenceCode: `YBT-REJ-MY-${String(i + 1).padStart(2, "0")}`,
      providerTxnId: txnId,
      rejectionReason: rejectReasons[i % rejectReasons.length],
      status: "rejected",
      verifiedById: allOpsAccounts[i % allOpsAccounts.length].id,
      verifiedAt: new Date(createdAt.getTime() + 6 * HOUR_MS),
      createdAt,
      updatedAt: new Date(createdAt.getTime() + 6 * HOUR_MS),
    });
    existingTxnIds.add(txnId);
    paymentsAdded += 1;
  }

  // Fee statements: 20 historical paid + 3 open + 2 overdue
  for (let i = 0; i < 25; i += 1) {
    const isVenue = i % 2 === 0;
    const partner = isVenue
      ? allPublishedVenues[i % allPublishedVenues.length]
      : activeVendors[i % activeVendors.length];
    const status = i < 20 ? "paid" : i < 23 ? "open" : "overdue";
    const periodEndOffset = i < 20 ? -(35 + i * 42) : i < 23 ? -2 : -45;
    const stmtTag = `[MY-STMT-${String(i + 1).padStart(2, "0")}]`;
    const note = `${stmtTag} ${partner.name} ${status} commission statement`;
    if (existingStmtTags.has(stmtTag) || existingStmtTags.has(note)) continue;
    const total = isVenue ? randInt(rng, 4, 24) * 1000 : randInt(rng, 2, 10) * 1000;
    const pStart = daysFromBase(baseDay, periodEndOffset - 30, 0, 0);
    const pEnd = daysFromBase(baseDay, periodEndOffset, 23, 59);
    await db.insert(feeStatements).values({
      partnerType: isVenue ? "venue" : "vendor",
      partnerId: partner.id,
      periodStart: pStart,
      periodEnd: pEnd,
      totalAmountEtb: total,
      paidAmountEtb: status === "paid" ? total : 0,
      status,
      notes: note,
      createdAt: pEnd,
      updatedAt: pEnd,
    });
  }
  console.log(`  ✓ Multi-year payments, commissions, payouts, credit ledger & statements ensured (+${paymentsAdded} payments)`);

  // =========================================================================
  // 10. Moderation Flags (12 rows tied to real flagged messages)
  // =========================================================================
  const existingFlags = await db
    .select({ threadType: chatModerationFlags.threadType, messageId: chatModerationFlags.messageId })
    .from(chatModerationFlags);
  const existingFlagKeys = new Set(existingFlags.map((f) => `${f.threadType}:${f.messageId}`));

  const allFlagCandidates: Array<{
    threadType: "venue_inquiry" | "vendor_inquiry";
    threadId: string;
    messageId: string;
    senderId: string;
    partnerType: PartnerType;
    partnerId: string;
    preview: string;
    createdAt: Date;
  }> = [
    ...insertedVenueMsgIdsForFlags.map((x) => ({
      threadType: "venue_inquiry" as const,
      threadId: x.convId,
      messageId: x.msgId,
      senderId: x.senderId,
      partnerType: "venue" as const,
      partnerId: x.venueId,
      preview: x.preview,
      createdAt: x.createdAt,
    })),
    ...insertedVendorMsgIdsForFlags.map((x) => ({
      threadType: "vendor_inquiry" as const,
      threadId: x.inquiryId,
      messageId: x.msgId,
      senderId: x.senderId,
      partnerType: "vendor" as const,
      partnerId: x.vendorId,
      preview: x.preview,
      createdAt: x.createdAt,
    })),
  ];

  // If re-running, candidates list is empty because flagged messages already exist
  for (let i = 0; i < allFlagCandidates.length; i += 1) {
    const fc = allFlagCandidates[i];
    if (existingFlagKeys.has(`${fc.threadType}:${fc.messageId}`)) continue;
    const status = i < 4 ? "open" : i < 9 ? "confirmed_violation" : "false_positive";
    const reviewed = status !== "open";
    await db.insert(chatModerationFlags).values({
      threadType: fc.threadType,
      threadId: fc.threadId,
      messageId: fc.messageId,
      senderId: fc.senderId,
      senderRole: "user",
      partnerType: fc.partnerType,
      partnerId: fc.partnerId,
      matchedReasons: [i % 2 === 0 ? "keyword:whatsapp me" : "keyword:telebirr me at"],
      matchedRuleIds: [],
      messagePreview: fc.preview,
      status,
      reviewedById: reviewed ? allOpsAccounts[i % allOpsAccounts.length].id : null,
      reviewedAt: reviewed ? clampBeforeNow(new Date(fc.createdAt.getTime() + 5 * HOUR_MS), now, 0.2) : null,
      reviewNote:
        status === "confirmed_violation"
          ? "Issued gentle reminder to keep payment verification on-platform."
          : status === "false_positive"
          ? "Customer asked about general logistics; no bypass attempted."
          : null,
      createdAt: fc.createdAt,
    });
  }
  console.log(`  ✓ Moderation flags ensured (+${allFlagCandidates.length} tied to real messages)`);

  // =========================================================================
  // 11. Support Tickets (~24 rows across 2024 – 2026)
  // =========================================================================
  const existingTickets = await db
    .select({ authorId: supportTickets.authorId, subject: supportTickets.subject })
    .from(supportTickets);
  const existingTicketTags = new Set<string>();
  for (const t of existingTickets) {
    const m = t.subject?.match(/^\[MY-TKT-\d+\]/);
    if (m) existingTicketTags.add(m[0]);
    existingTicketTags.add(`${t.authorId}:${t.subject}`);
  }

  const ticketCategories = ["venue_verification", "booking_dispute", "billing", "technical", "other"] as const;
  const ticketSubjects = [
    "VAT receipt needed for corporate summit",
    "Calendar slot mismatch after hold expiry",
    "Trade license PDF upload verification",
    "Payout bank reference clarification",
    "Venue photo gallery ordering issue",
    "Telebirr receipt reconciliation follow-up",
    "Request to add second banquet manager",
    "Inquiry quote display question on mobile view",
    "Annual subscription renewal invoice",
    "Featured boost expiry date check",
    "Guest capacity update request for ballroom",
    "Early bridal suite note missing on confirmation",
  ];
  let ticketsAdded = 0;
  for (let i = 0; i < 24; i += 1) {
    const author = i % 2 === 0 ? allCustomers[i % allCustomers.length] : allAccounts.find((a) => a.role === "venue_manager") ?? allCustomers[0];
    const tktTag = `[MY-TKT-${String(i + 1).padStart(2, "0")}]`;
    const subject = `${tktTag} ${ticketSubjects[i % ticketSubjects.length]}`;
    if (existingTicketTags.has(tktTag) || existingTicketTags.has(`${author.id}:${subject}`)) continue;

    const status: SupportTicketStatus = i < 18 ? "resolved" : i < 21 ? "in_progress" : "open";
    const createdAt =
      status === "open"
        ? new Date(now.getTime() - (i === 23 ? 10 : 38 + (i - 21) * 14) * HOUR_MS) // 2 stale (>36h)
        : status === "in_progress"
        ? new Date(now.getTime() - (20 + (i - 18) * 16) * HOUR_MS)
        : daysFromBase(baseDay, -(20 + i * 52), randInt(rng, 8, 16), 0);
    const resolvedAt =
      status === "resolved"
        ? clampBeforeNow(new Date(createdAt.getTime() + randInt(rng, 4, 30) * HOUR_MS), now, 0.5)
        : null;

    await db.insert(supportTickets).values({
      authorId: author.id,
      category: ticketCategories[i % ticketCategories.length],
      subject,
      message: "Detailed marketplace support inquiry submitted via web workspace. Please advise next steps.",
      status,
      adminNotes:
        status === "resolved"
          ? "Verified account records and resolved customer request."
          : status === "in_progress"
          ? "Assigned to concierge operations for follow-up."
          : null,
      resolvedAt,
      createdAt,
      updatedAt: resolvedAt ?? createdAt,
    });
    ticketsAdded += 1;
  }
  console.log(`  ✓ Multi-year support tickets ensured (+${ticketsAdded} added)`);

  // =========================================================================
  // 12. Audit Logs (~100 rows across 2024 – 2026)
  // =========================================================================
  const existingAuditKeysRaw = await db
    .select({ metadata: auditLogs.metadata })
    .from(auditLogs);
  const existingAuditKeys = new Set(
    existingAuditKeysRaw
      .map((r) => (r.metadata && typeof r.metadata === "object" ? (r.metadata as Record<string, unknown>).seedKey : null))
      .filter((k): k is string => typeof k === "string")
  );

  const auditActions = [
    ["venue.created", "venue"],
    ["venue.verified", "venue"],
    ["booking.confirmed", "booking"],
    ["booking.cancelled", "booking"],
    ["payment.verified", "payment_transaction"],
    ["payment.rejected", "payment_transaction"],
    ["payout.disbursed", "venue_payout"],
    ["vendor.approved", "vendor"],
    ["vendor.boosted", "vendor"],
    ["credit.topup_verified", "partner_credit_wallet"],
    ["ticket.status_updated", "support_ticket"],
    ["moderation.flag_reviewed", "chat_moderation_flag"],
    ["subscription.renewed", "subscription"],
  ] as const;

  const auditBatch: Array<typeof auditLogs.$inferInsert> = [];
  for (let i = 0; i < 100; i += 1) {
    const seedKey = `my-audit-${String(i + 1).padStart(3, "0")}`;
    if (existingAuditKeys.has(seedKey)) continue;
    const [action, targetType] = auditActions[i % auditActions.length];
    const actor = allOpsAccounts[i % allOpsAccounts.length];
    const targetVenue = allPublishedVenues[i % allPublishedVenues.length];
    const createdAt = clampBeforeNow(
      daysFromBase(baseDay, -Math.round((100 - i) * 10.4), randInt(rng, 7, 19), randInt(rng, 0, 59)),
      now,
      0.5
    );
    auditBatch.push({
      actorId: actor.id,
      action,
      targetType,
      targetId: targetVenue.id,
      metadata: {
        seedKey,
        venueName: targetVenue.name,
        source: "multiyear_seed",
      },
      createdAt,
    });
  }
  if (auditBatch.length > 0) {
    await db.insert(auditLogs).values(auditBatch);
  }
  console.log(`  ✓ Multi-year audit logs ensured (+${auditBatch.length} added)`);

  // =========================================================================
  // 13. Partner FAQs (~44 rows across 8 venues + 6 vendors)
  // =========================================================================
  const existingFaqs = await db
    .select({
      partnerType: partnerFaqs.partnerType,
      partnerId: partnerFaqs.partnerId,
      question: partnerFaqs.question,
    })
    .from(partnerFaqs);
  const existingFaqKeys = new Set(existingFaqs.map((f) => `${f.partnerType}:${f.partnerId}:${f.question}`));

  const venueFaqTemplates = [
    ["Is outside catering allowed?", "In-house culinary teams handle main banquets; traditional coffee and specialty cake setups are permitted with advance notice."],
    ["What is the required deposit to hold a date?", "A 25–30% deposit locks your hall exclusively on our calendar. The balance is due 7 days before your event."],
    ["Do you have backup power and guest parking?", "Yes — full-capacity diesel backup generators and secured on-site parking with attendants are included."],
    ["When can decorators access the hall?", "Access opens 4–6 hours prior to event start time, or earlier when arranged with the banquet coordinator."],
  ] as const;
  const vendorFaqTemplates = [
    ["How far in advance should we book?", "Peak wedding months (Jan, Apr, Sep–Dec) fill 2–4 months ahead. Confirm early with a 30% deposit."],
    ["Do you travel outside Addis Ababa?", "Yes, we regularly cover Bishoftu, Adama, and Hawassa events with a small transport allowance."],
    ["What payment methods do you accept?", "CBE, Telebirr, Awash, and Dashen transfers are verified directly inside your Addis Gathering checkout."],
  ] as const;

  let faqsAdded = 0;
  for (const v of allPublishedVenues.slice(0, 8)) {
    for (let j = 0; j < venueFaqTemplates.length; j += 1) {
      const [q, a] = venueFaqTemplates[j];
      if (existingFaqKeys.has(`venue:${v.id}:${q}`)) continue;
      await db.insert(partnerFaqs).values({
        partnerType: "venue",
        partnerId: v.id,
        question: q,
        answer: a,
        sortOrder: j + 1,
        isActive: true,
        createdById: managersByVenue.get(v.id) ?? superAdmin.id,
      });
      faqsAdded += 1;
    }
  }
  for (const vd of activeVendors.slice(0, 6)) {
    for (let j = 0; j < 2; j += 1) {
      const [q, a] = vendorFaqTemplates[j];
      if (existingFaqKeys.has(`vendor:${vd.id}:${q}`)) continue;
      await db.insert(partnerFaqs).values({
        partnerType: "vendor",
        partnerId: vd.id,
        question: q,
        answer: a,
        sortOrder: j + 1,
        isActive: true,
        createdById: vd.ownerId,
      });
      faqsAdded += 1;
    }
  }
  console.log(`  ✓ Partner FAQs ensured (+${faqsAdded} added)`);

  // =========================================================================
  // 14. Saved Favorites (~60 saved venues + ~50 saved vendors)
  // =========================================================================
  const savedVenuePairs: Array<{ accountId: string; venueId: string }> = [];
  const savedVendorPairs: Array<{ accountId: string; vendorId: string }> = [];
  for (let i = 0; i < allCustomers.length; i += 1) {
    const cust = allCustomers[i];
    for (let j = 0; j < 2; j += 1) {
      savedVenuePairs.push({
        accountId: cust.id,
        venueId: allPublishedVenues[(i * 2 + j) % allPublishedVenues.length].id,
      });
    }
    for (let j = 0; j < 2; j += 1) {
      if (savedVendorPairs.length >= 50) break;
      savedVendorPairs.push({
        accountId: cust.id,
        vendorId: activeVendors[(i * 3 + j) % activeVendors.length].id,
      });
    }
  }
  await db.insert(savedVenues).values(savedVenuePairs).onConflictDoNothing();
  await db.insert(savedVendors).values(savedVendorPairs).onConflictDoNothing();
  console.log("  ✓ Saved venues & vendors ensured");

  // =========================================================================
  // 15. Persisted Notifications Across Roles (~50 rows)
  // =========================================================================
  const existingNotifs = await db
    .select({
      accountId: notifications.accountId,
      kind: notifications.kind,
      title: notifications.title,
    })
    .from(notifications);
  const existingNotifKeys = new Set<string>();
  for (const n of existingNotifs) {
    const m = n.title?.match(/^\[MY\] .* #(\d+)$/);
    if (m) existingNotifKeys.add(`my_notif:${m[1]}`);
    existingNotifKeys.add(`${n.accountId}:${n.kind}:${n.title}`);
  }

  let notifsAdded = 0;
  for (let i = 0; i < 50; i += 1) {
    const roleBucket = i % 5;
    let targetAcc: Account;
    let kind: string;
    let title: string;
    let body: string;
    let href: string;
    if (roleBucket === 0) {
      targetAcc = allOpsAccounts[i % allOpsAccounts.length];
      kind = i % 2 === 0 ? "payment" : "moderation";
      title = `[MY] ${i % 2 === 0 ? "Payment receipt queued for verification" : "Chat moderation review alert"} #${i + 1}`;
      body = "Review queue item awaiting operations follow-up.";
      href = i % 2 === 0 ? "/admin?tab=settlements" : "/admin?tab=tickets";
    } else if (roleBucket === 1) {
      const v = allPublishedVenues[i % allPublishedVenues.length];
      targetAcc = allAccounts.find((a) => a.id === v.managerId) ?? superAdmin;
      kind = "booking";
      title = `[MY] Confirmed booking update for ${v.name} #${i + 1}`;
      body = "Deposit verified and hall slot confirmed on your venue calendar.";
      href = "/manager/venue?tab=calendar";
    } else if (roleBucket === 2) {
      const vd = activeVendors[i % activeVendors.length];
      targetAcc = allAccounts.find((a) => a.id === vd.ownerId) ?? superAdmin;
      kind = "inquiry";
      title = `[MY] Customer event inquiry for ${vd.name} #${i + 1}`;
      body = "A customer requested pricing and availability for an upcoming celebration.";
      href = "/vendor/inquiries";
    } else if (roleBucket === 3) {
      targetAcc = allCustomers[i % allCustomers.length];
      kind = "booking";
      title = `[MY] Event booking receipt archived #${i + 1}`;
      body = "Your verified booking deposit receipt is saved in your payments history.";
      href = "/my-payments";
    } else {
      targetAcc = allCustomers[(i + 5) % allCustomers.length];
      kind = "inquiry";
      title = `[MY] Venue coordinator replied to your inquiry #${i + 1}`;
      body = "View the updated quote and availability note in your inbox.";
      href = "/my-inquiries";
    }

    if (existingNotifKeys.has(`my_notif:${i + 1}`) || existingNotifKeys.has(`${targetAcc.id}:${kind}:${title}`)) continue;
    const isRecent = i >= 38;
    const createdAt = isRecent
      ? daysFromBase(baseDay, -(50 - i), 10, 0)
      : daysFromBase(baseDay, -((50 - i) * 18), 11, 0);
    await db.insert(notifications).values({
      accountId: targetAcc.id,
      kind,
      title,
      body,
      href,
      readAt: isRecent ? null : new Date(createdAt.getTime() + 3 * HOUR_MS),
      createdAt,
    });
    notifsAdded += 1;
  }
  console.log(`  ✓ Multi-year notifications ensured (+${notifsAdded} added)`);
  console.log("  🎉 Multi-Year Rich Data Seeding complete!\n");

  // Keep references to unused helper bindings explicit
  void allOpsAccountsSorted;
  void inArray;
  void isNull;
  void like;
  void seededNewVendors;
}

function msg3AtSafe(msg2At: Date, now: Date): number {
  return Math.min(now.getTime() - HOUR_MS, msg2At.getTime() + 12 * HOUR_MS);
}
