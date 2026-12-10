/**
 * Venue Service — Phase 3
 *
 * Implements Venue domain logic with strict ownership boundaries:
 * - Only accounts with role 'venue_manager' may own a venue.
 * - 1:1 Manager-to-Venue constraint (one manager owns one entire venue).
 * - Only the owning manager can update or delete their venue.
 * - Public queries for listings and detail.
 */

import { count, desc, eq, and, or, ilike, lt, notExists, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import {
  venues,
  halls,
  accounts,
  venueMembers,
  subscriptions,
  partnerCreditWallets,
  type Venue,
  type NewVenue,
  type VenueManagementMode,
  type VenueListingStatus,
  type VenueDepositType,
  type SettlementMode,
  type CommissionType,
} from "../db/schema";
import { getAccountById } from "./account-service";
import { checkVenueAccess, getVenueForAccount, isPlatformOpsRole } from "./venue-staff-service";
import { logConciergeActionIfPlatformStaff } from "./audit-service";
import { publishDataChanged } from "../realtime/notify";
import { ensurePartnerCreditWallet } from "./credit-service";
import { hasActiveReceivingAccount } from "./receiving-account-service";
import { normalizeVenuePhotos, normalizeVenuePhotoUrl } from "../storage/s3";
import {
  assertPartnerSubscriptionUnlocked,
  assertPartnerSubscriptionUnlockedForAccount,
  ensurePartnerOnboardingSubscription,
} from "./subscription-guard";

export { getVenueForAccount };

const ALLOWED_MANAGEMENT_MODES = new Set<VenueManagementMode>([
  "concierge_managed",
  "co_managed",
  "self_managed",
]);

const ALLOWED_LISTING_STATUSES = new Set<VenueListingStatus>([
  "draft",
  "published",
  "archived",
]);

const ALLOWED_DEPOSIT_TYPES = new Set<VenueDepositType>([
  "percentage",
  "fixed",
]);

export interface CreateVenueInput {
  managerId: string;
  name: string;
  area: string;
  type: string;
  description?: string;
  contactPhone?: string;
  contactEmail?: string;
  policies?: string;
  amenities?: string[];
  photos?: string[];
  allowMultiple?: boolean;
  managementMode?: VenueManagementMode;
  listingStatus?: VenueListingStatus;
  startingPriceEtb?: number;
  depositType?: VenueDepositType;
  depositValue?: number;
}

export interface UpdateVenueInput {
  name?: string;
  area?: string;
  type?: string;
  description?: string;
  contactPhone?: string;
  contactEmail?: string;
  policies?: string;
  amenities?: string[];
  photos?: string[];
  managementMode?: VenueManagementMode;
  listingStatus?: VenueListingStatus;
  startingPriceEtb?: number;
  depositType?: VenueDepositType;
  depositValue?: number;
  settlementMode?: SettlementMode | null;
  commissionTypeOverride?: CommissionType | null;
  commissionValueOverride?: number | null;
  minPriceFloorPctOverride?: number | null;
}

export interface ListVenuesFilters {
  area?: string;
  type?: string;
  query?: string;
  includeAllStatuses?: boolean;
}

function validateEtbNonNegativeInt(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error(`${field} must be a non-negative integer (ETB)`);
  }
  return value;
}

/**
 * Creates a new venue.
 * Enforces:
 * 1. Owning account must exist and have the 'venue_manager' role.
 * 2. An account cannot own more than one venue (unless allowMultiple is true).
 */
export async function createVenue(input: CreateVenueInput): Promise<Venue> {
  const manager = await getAccountById(input.managerId);
  if (!manager) {
    throw new Error("Account not found");
  }

  if (manager.role !== "venue_manager") {
    throw new Error("Only venue_manager accounts can own a venue");
  }

  // Check if this manager already owns a venue (unless allowMultiple is explicitly permitted)
  if (!input.allowMultiple) {
    const existing = await getVenueByManagerId(input.managerId);
    if (existing) {
      throw new Error("Manager already owns a venue");
    }
  }

  const managementMode = input.managementMode ?? "co_managed";
  if (!ALLOWED_MANAGEMENT_MODES.has(managementMode)) {
    throw new Error("Invalid venue management mode");
  }

  const listingStatus = input.listingStatus ?? "published";
  if (!ALLOWED_LISTING_STATUSES.has(listingStatus)) {
    throw new Error("Invalid listing status");
  }

  const startingPriceEtb =
    input.startingPriceEtb !== undefined
      ? validateEtbNonNegativeInt(input.startingPriceEtb, "startingPriceEtb")
      : 0;

  const depositType = input.depositType ?? "percentage";
  if (!ALLOWED_DEPOSIT_TYPES.has(depositType)) {
    throw new Error("Invalid deposit type");
  }

  const depositValue =
    input.depositValue !== undefined
      ? validateEtbNonNegativeInt(input.depositValue, "depositValue")
      : 25;

  if (depositType === "percentage" && depositValue > 100) {
    throw new Error("Percentage deposit value cannot exceed 100");
  }

  const db = getDb();
  const created = await db.transaction(async (tx) => {
    const [venue] = await tx
      .insert(venues)
      .values({
        managerId: input.managerId,
        name: input.name,
        area: input.area,
        type: input.type,
        description: input.description ?? null,
        contactPhone: input.contactPhone ?? null,
        contactEmail: input.contactEmail ?? null,
        policies: input.policies ?? null,
        amenities: input.amenities ?? [],
        photos: input.photos ?? [],
        managementMode,
        listingStatus,
        startingPriceEtb,
        depositType,
        depositValue,
      })
      .returning();

    // Automatically register creator as venue owner in venue_members
    await tx
      .insert(venueMembers)
      .values({
        venueId: venue.id,
        accountId: input.managerId,
        role: "owner",
        title: "Primary Owner",
        isActive: true,
      })
      .onConflictDoNothing();

    // Provision starter promotional credit wallet & onboarding grace subscription
    await ensurePartnerCreditWallet("venue", venue.id, true, tx);
    await ensurePartnerOnboardingSubscription("venue", venue.id, tx);

    return venue;
  });

  publishDataChanged({
    domains: ["venues", "admin"],
    venueId: created.id,
    recipientAccountIds: input.managerId ? [input.managerId] : undefined,
    includeAdmins: true,
    includePublic: true,
  }).catch(() => {});

  return normalizeVenuePhotos(created);
}

/**
 * Retrieves a venue by its primary ID.
 */
export async function getVenueById(id: string): Promise<Venue | null> {
  const db = getDb();
  const [venue] = await db.select().from(venues).where(eq(venues.id, id)).limit(1);
  return venue ? normalizeVenuePhotos(venue) : null;
}

/**
 * Retrieves a venue by its owning manager's account ID.
 */
export async function getVenueByManagerId(managerId: string): Promise<Venue | null> {
  const db = getDb();
  const [venue] = await db.select().from(venues).where(eq(venues.managerId, managerId)).limit(1);
  return venue ? normalizeVenuePhotos(venue) : null;
}

/**
 * Updates a venue.
 * Enforces ownership boundary: caller `managerId` must match the venue's `managerId`.
 */
export async function updateVenue(
  venueId: string,
  managerId: string,
  updates: UpdateVenueInput
): Promise<Venue> {
  const venue = await getVenueById(venueId);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const access = await checkVenueAccess(venueId, managerId, "manager");
  if (!access.authorized) {
    throw new Error("Unauthorized: caller is not the owner of this venue");
  }

  const callerAcct = await getAccountById(managerId);
  await assertPartnerSubscriptionUnlocked("venue", venueId, callerAcct?.role);

  const updatePayload: Partial<typeof venues.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (typeof updates.name === "string") {
    const trimmed = updates.name.trim();
    if (!trimmed) throw new Error("Venue name cannot be empty");
    updatePayload.name = trimmed;
  }
  if (typeof updates.area === "string") {
    const trimmed = updates.area.trim();
    if (!trimmed) throw new Error("Venue area cannot be empty");
    updatePayload.area = trimmed;
  }
  if (typeof updates.type === "string") {
    const trimmed = updates.type.trim();
    if (!trimmed) throw new Error("Venue type cannot be empty");
    updatePayload.type = trimmed;
  }
  if (updates.description !== undefined) {
    updatePayload.description =
      typeof updates.description === "string" ? updates.description.trim() : null;
  }
  if (updates.contactPhone !== undefined) {
    updatePayload.contactPhone =
      typeof updates.contactPhone === "string" ? updates.contactPhone.trim() : null;
  }
  if (updates.contactEmail !== undefined) {
    updatePayload.contactEmail =
      typeof updates.contactEmail === "string" ? updates.contactEmail.trim() : null;
  }
  if (updates.policies !== undefined) {
    updatePayload.policies =
      typeof updates.policies === "string" ? updates.policies.trim() : null;
  }
  if (Array.isArray(updates.amenities)) {
    updatePayload.amenities = updates.amenities.filter((item): item is string => typeof item === "string");
  }
  if (Array.isArray(updates.photos)) {
    updatePayload.photos = updates.photos
      .filter((item): item is string => typeof item === "string")
      .map(normalizeVenuePhotoUrl);
  }

  if (updates.managementMode !== undefined || updates.listingStatus !== undefined) {
    const ownerAccess = await checkVenueAccess(venueId, managerId, "owner");
    if (!ownerAccess.authorized) {
      throw new Error(
        "Unauthorized: only venue owners or concierge staff can change management mode or listing status"
      );
    }
    if (updates.managementMode !== undefined) {
      if (!ALLOWED_MANAGEMENT_MODES.has(updates.managementMode)) {
        throw new Error("Invalid venue management mode");
      }
      updatePayload.managementMode = updates.managementMode;
    }
    if (updates.listingStatus !== undefined) {
      if (!ALLOWED_LISTING_STATUSES.has(updates.listingStatus)) {
        throw new Error("Invalid listing status");
      }
      if (updates.listingStatus === "published" && venue.listingStatus !== "published") {
        const [{ value: hallCount }] = await getDb()
          .select({ value: count() })
          .from(halls)
          .where(eq(halls.venueId, venueId));
        if (Number(hallCount) < 1) {
          throw new Error("Add at least one bookable hall before publishing this venue");
        }
        if (!isPlatformOpsRole(callerAcct?.role)) {
          const hasAcct = await hasActiveReceivingAccount("venue", venueId);
          if (!hasAcct) {
            throw new Error(
              "Add at least one active bank or Telebirr receiving account before publishing this venue"
            );
          }
        }
      }
      updatePayload.listingStatus = updates.listingStatus;
    }
  }

  if (updates.startingPriceEtb !== undefined) {
    updatePayload.startingPriceEtb = validateEtbNonNegativeInt(
      updates.startingPriceEtb,
      "startingPriceEtb"
    );
  }

  if (updates.depositType !== undefined) {
    if (!ALLOWED_DEPOSIT_TYPES.has(updates.depositType)) {
      throw new Error("Invalid deposit type");
    }
    updatePayload.depositType = updates.depositType;
  }

  if (updates.depositValue !== undefined) {
    updatePayload.depositValue = validateEtbNonNegativeInt(
      updates.depositValue,
      "depositValue"
    );
  }

  const effectiveDepositType = updatePayload.depositType ?? venue.depositType;
  const effectiveDepositValue = updatePayload.depositValue ?? venue.depositValue;
  if (effectiveDepositType === "percentage" && effectiveDepositValue > 100) {
    throw new Error("Percentage deposit value cannot exceed 100");
  }

  if (
    updates.settlementMode !== undefined ||
    updates.commissionTypeOverride !== undefined ||
    updates.commissionValueOverride !== undefined ||
    updates.minPriceFloorPctOverride !== undefined
  ) {
    if (!callerAcct || !isPlatformOpsRole(callerAcct.role)) {
      throw new Error(
        "Unauthorized: only Yabota operations or super_admin can change venue settlement mode or commission overrides"
      );
    }

    if (updates.settlementMode !== undefined) {
      if (
        updates.settlementMode !== null &&
        updates.settlementMode !== "platform_collected" &&
        updates.settlementMode !== "direct_to_venue" &&
        updates.settlementMode !== "gateway_split"
      ) {
        throw new Error("Invalid venue settlementMode");
      }
      updatePayload.settlementMode = updates.settlementMode;
    }

    if (updates.commissionTypeOverride !== undefined) {
      if (
        updates.commissionTypeOverride !== null &&
        updates.commissionTypeOverride !== "percentage" &&
        updates.commissionTypeOverride !== "fixed"
      ) {
        throw new Error("Invalid commissionTypeOverride");
      }
      updatePayload.commissionTypeOverride = updates.commissionTypeOverride;
    }

    if (updates.commissionValueOverride !== undefined) {
      updatePayload.commissionValueOverride =
        updates.commissionValueOverride === null
          ? null
          : validateEtbNonNegativeInt(
              updates.commissionValueOverride,
              "commissionValueOverride"
            );
    }

    if (updates.minPriceFloorPctOverride !== undefined) {
      if (updates.minPriceFloorPctOverride === null) {
        updatePayload.minPriceFloorPctOverride = null;
      } else {
        const floor = validateEtbNonNegativeInt(
          updates.minPriceFloorPctOverride,
          "minPriceFloorPctOverride"
        );
        if (floor < 1 || floor > 100) {
          throw new Error("minPriceFloorPctOverride must be between 1 and 100");
        }
        updatePayload.minPriceFloorPctOverride = floor;
      }
    }

    const effCommType = updatePayload.commissionTypeOverride ?? venue.commissionTypeOverride;
    const effCommValue = updatePayload.commissionValueOverride ?? venue.commissionValueOverride;
    if (effCommType === "percentage" && typeof effCommValue === "number" && effCommValue > 100) {
      throw new Error("Percentage commission override cannot exceed 100");
    }
  }

  const db = getDb();
  const [updated] = await db
    .update(venues)
    .set(updatePayload)
    .where(eq(venues.id, venueId))
    .returning();

  await logConciergeActionIfPlatformStaff({
    actorId: managerId,
    venueId,
    action: "venue.concierge_updated",
    targetType: "venue",
    targetId: venueId,
    metadata: { fields: Object.keys(updates) },
  });

  publishDataChanged({
    domains: ["venues", "admin"],
    venueId,
    includeAdmins: true,
    includePublic: true,
  }).catch(() => {});

  return normalizeVenuePhotos(updated);
}

/**
 * Deletes a venue.
 * Enforces ownership boundary: caller must be owner in venue_members, primary manager, or super_admin.
 * ops_admin cannot permanently delete venues (use listingStatus: 'archived').
 */
export async function deleteVenue(venueId: string, managerId: string): Promise<void> {
  const venue = await getVenueById(venueId);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const caller = await getAccountById(managerId);
  if (caller?.role === "ops_admin") {
    throw new Error("Unauthorized: ops_admin cannot permanently delete venues");
  }

  const access = await checkVenueAccess(venueId, managerId, "owner");
  if (!access.authorized) {
    throw new Error("Unauthorized: caller is not the owner of this venue");
  }

  const db = getDb();
  await db.delete(venues).where(eq(venues.id, venueId));

  publishDataChanged({
    domains: ["venues", "bookings", "availability", "admin"],
    venueId,
    includeAdmins: true,
    includePublic: true,
  }).catch(() => {});
}

/**
 * Lists venues with optional filters for directory / search browsing.
 * Public directory excludes non-published venues unless includeAllStatuses is true.
 */
export async function listVenues(filters: ListVenuesFilters = {}): Promise<Venue[]> {
  const db = getDb();
  const conditions = [];

  if (!filters.includeAllStatuses) {
    const now = new Date();
    conditions.push(eq(venues.listingStatus, "published"));
    conditions.push(
      notExists(
        db
          .select({ id: subscriptions.id })
          .from(subscriptions)
          .where(
            and(
              eq(subscriptions.partnerType, "venue"),
              eq(subscriptions.partnerId, venues.id),
              or(
                eq(subscriptions.status, "suspended"),
                eq(subscriptions.status, "past_due"),
                lt(subscriptions.currentPeriodEnd, now)
              )
            )
          )
      )
    );
    conditions.push(
      notExists(
        db
          .select({ id: partnerCreditWallets.id })
          .from(partnerCreditWallets)
          .where(
            and(
              eq(partnerCreditWallets.partnerType, "venue"),
              eq(partnerCreditWallets.partnerId, venues.id),
              or(
                eq(partnerCreditWallets.isCreditListed, false),
                sql`${partnerCreditWallets.balanceEtb} <= 0`
              )
            )
          )
      )
    );
  }

  if (filters.area) {
    conditions.push(ilike(venues.area, filters.area));
  }

  if (filters.type) {
    conditions.push(eq(venues.type, filters.type));
  }

  if (filters.query) {
    const pattern = `%${filters.query}%`;
    conditions.push(
      or(
        ilike(venues.name, pattern),
        ilike(venues.description, pattern),
        ilike(venues.area, pattern),
        ilike(venues.type, pattern)
      )
    );
  }

  const baseQuery = db
    .select()
    .from(venues)
    .orderBy(
      sql`CASE WHEN ${venues.boostStatus} = 'boosted' AND (${venues.boostExpiresAt} IS NULL OR ${venues.boostExpiresAt} > NOW()) THEN 1 ELSE 0 END DESC`,
      sql`CASE WHEN ${venues.boostStatus} = 'boosted' AND (${venues.boostExpiresAt} IS NULL OR ${venues.boostExpiresAt} > NOW()) THEN ${venues.boostScore} ELSE 0 END DESC`,
      sql`CASE WHEN ${venues.verified} = true THEN 1 ELSE 0 END DESC`,
      desc(venues.createdAt)
    );

  const rows = conditions.length > 0 ? await baseQuery.where(and(...conditions)) : await baseQuery;
  return rows.map(normalizeVenuePhotos);
}

/**
 * Appends a photo URL to the venue's photos array.
 * Caller must be the venue manager who owns the venue or authorized concierge staff.
 */
export async function addVenuePhoto(
  venueId: string,
  managerId: string,
  photoUrl: string,
  callerRole?: string
): Promise<Venue> {
  const venue = await getVenueById(venueId);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const access = await checkVenueAccess(venueId, managerId, "manager");
  if (!access.authorized && callerRole !== "super_admin") {
    throw new Error("Unauthorized: caller is not the owner of this venue");
  }
  await assertPartnerSubscriptionUnlockedForAccount("venue", venueId, managerId);

  const normalizedPhotoUrl = normalizeVenuePhotoUrl(photoUrl);
  const existingPhotos = Array.isArray(venue.photos) ? venue.photos : [];
  if (
    existingPhotos.some((p) => p === normalizedPhotoUrl || normalizeVenuePhotoUrl(p) === normalizedPhotoUrl)
  ) {
    return normalizeVenuePhotos(venue);
  }

  const updatedPhotos = [...existingPhotos, normalizedPhotoUrl];
  const db = getDb();
  const [updated] = await db
    .update(venues)
    .set({
      photos: updatedPhotos,
      updatedAt: new Date(),
    })
    .where(eq(venues.id, venueId))
    .returning();

  await logConciergeActionIfPlatformStaff({
    actorId: managerId,
    venueId,
    action: "venue.photo_concierge_added",
    targetType: "venue",
    targetId: venueId,
    metadata: { photoUrl: normalizedPhotoUrl },
  });

  publishDataChanged({
    domains: ["venues"],
    venueId,
    includePublic: true,
  }).catch(() => {});

  return normalizeVenuePhotos(updated);
}

/**
 * Removes a photo URL from the venue's photos array.
 */
export async function removeVenuePhoto(
  venueId: string,
  managerId: string,
  photoUrl: string,
  callerRole?: string
): Promise<Venue> {
  const venue = await getVenueById(venueId);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const access = await checkVenueAccess(venueId, managerId, "manager");
  if (!access.authorized && callerRole !== "super_admin") {
    throw new Error("Unauthorized: caller is not the owner of this venue");
  }
  await assertPartnerSubscriptionUnlockedForAccount("venue", venueId, managerId);

  const normalizedTarget = normalizeVenuePhotoUrl(photoUrl);
  const existingPhotos = Array.isArray(venue.photos) ? venue.photos : [];
  const updatedPhotos = existingPhotos.filter(
    (p) => p !== photoUrl && normalizeVenuePhotoUrl(p) !== normalizedTarget
  );

  const db = getDb();
  const [updated] = await db
    .update(venues)
    .set({
      photos: updatedPhotos,
      updatedAt: new Date(),
    })
    .where(eq(venues.id, venueId))
    .returning();

  await logConciergeActionIfPlatformStaff({
    actorId: managerId,
    venueId,
    action: "venue.photo_concierge_removed",
    targetType: "venue",
    targetId: venueId,
    metadata: { photoUrl: normalizedTarget },
  });

  publishDataChanged({
    domains: ["venues"],
    venueId,
    includePublic: true,
  }).catch(() => {});

  return normalizeVenuePhotos(updated);
}

