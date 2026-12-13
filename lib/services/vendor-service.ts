/**
 * Vendor Service — Phase 8
 *
 * Implements the swappable vendor directory & deterministic ranking engine:
 * 1. Strict Isolation Invariant:
 *    - Vendor entities and operations NEVER reference or touch venues, halls, bookings, or slot claims.
 *    - The vendor module is completely decoupled and swappable.
 * 2. Deterministic Ranking:
 *    - Boosted vendors rank first (ordered by boostScore desc).
 *    - Within each boost tier, verified vendors rank ahead of unverified.
 *    - Standard vendors follow with verified ranking ahead of unverified.
 * 3. Scoped Permissions:
 *    - Vendor profiles can be managed by their owner or super_admin.
 *    - The 'verified' trust badge can ONLY be modified by super_admin.
 * 4. Audit Trail:
 *    - Every mutating action logs an immutable audit event.
 */

import { eq, and, or, lt, desc, notExists, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import { publishDataChanged } from "../realtime/notify";
import {
  vendors,
  accounts,
  subscriptions,
  partnerCreditWallets,
  type CommissionType,
  type Vendor,
  type VendorApplicationStatus,
  type VendorBoostStatus,
  type VendorStatus,
} from "../db/schema";
import { logAuditEvent } from "./audit-service";
import { createNotification } from "./notification-service";
import { ensurePartnerCreditWallet } from "./credit-service";
import {
  assertPartnerSubscriptionUnlocked,
  ensurePartnerOnboardingSubscription,
} from "./subscription-guard";

export interface CreateVendorInput {
  ownerId: string;
  name: string;
  category: string;
  description?: string | null;
  priceRange?: string | null;
  startingPriceEtb?: number | null;
  phone?: string | null;
  email?: string | null;
  area?: string | null;
  services?: string[];
  media?: string[];
  videos?: string[];
  status?: VendorStatus;
  applicationStatus?: VendorApplicationStatus;
}

export interface ListVendorsOptions {
  category?: string;
  area?: string;
  verifiedOnly?: boolean;
  includeAllStatuses?: boolean;
  limit?: number;
}

export interface UpdateVendorInput {
  vendorId: string;
  callerId: string;
  name?: string;
  category?: string;
  description?: string | null;
  priceRange?: string | null;
  startingPriceEtb?: number | null;
  phone?: string | null;
  email?: string | null;
  area?: string | null;
  services?: string[];
  media?: string[];
  videos?: string[];
  status?: VendorStatus;
  applicationStatus?: VendorApplicationStatus;
  reviewNote?: string | null;
  commissionTypeOverride?: CommissionType | null;
  commissionValueOverride?: number | null;
  minPriceFloorPctOverride?: number | null;
}

export interface SetVendorBoostInput {
  vendorId: string;
  callerId: string;
  boostStatus: VendorBoostStatus;
  boostScore?: number;
  boostExpiresAt?: Date | null;
}

export interface SetVendorVerifiedInput {
  vendorId: string;
  callerId: string;
  verified: boolean;
}

/**
 * Creates a new vendor profile.
 */
export async function createVendor(input: CreateVendorInput): Promise<Vendor> {
  const db = getDb();

  // Validate owner account exists
  const [owner] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, input.ownerId))
    .limit(1);

  if (!owner) {
    throw new Error("Owner account not found");
  }

  const [vendor] = await db
    .insert(vendors)
    .values({
      ownerId: input.ownerId,
      name: input.name.trim(),
      category: input.category.trim(),
      description: input.description?.trim() ?? null,
      priceRange: input.priceRange?.trim() ?? null,
      startingPriceEtb:
        typeof input.startingPriceEtb === "number" && Number.isFinite(input.startingPriceEtb)
          ? Math.round(input.startingPriceEtb)
          : null,
      phone: input.phone?.trim() ?? null,
      email: input.email?.trim() ?? null,
      area: input.area?.trim() ?? null,
      services: Array.isArray(input.services) ? input.services.map((s) => s.trim()).filter(Boolean) : [],
      media: Array.isArray(input.media) ? input.media.map((s) => s.trim()).filter(Boolean) : [],
      videos: Array.isArray(input.videos) ? input.videos.map((s) => s.trim()).filter(Boolean) : [],
      status: input.status ?? "active",
      applicationStatus: input.applicationStatus ?? "approved",
      verified: false,
      boostStatus: "standard",
      boostScore: 0,
    })
    .returning();

  if (vendor.status === "active" && vendor.applicationStatus === "approved") {
    await ensurePartnerCreditWallet("vendor", vendor.id, true);
    await ensurePartnerOnboardingSubscription("vendor", vendor.id);
  }

  await logAuditEvent({
    actorId: input.ownerId,
    action: "vendor.created",
    targetType: "vendor",
    targetId: vendor.id,
    metadata: {
      name: vendor.name,
      category: vendor.category,
      area: vendor.area,
    },
  });

  return vendor;
}

/**
 * Retrieves a vendor by ID.
 */
export async function getVendorById(vendorId: string): Promise<Vendor | null> {
  const db = getDb();
  const [vendor] = await db.select().from(vendors).where(eq(vendors.id, vendorId)).limit(1);
  return vendor ?? null;
}

/**
 * Lists the vendor profiles owned by an account (the vendor's own listings).
 */
export async function listVendorsByOwner(ownerId: string): Promise<Vendor[]> {
  const db = getDb();
  return await db
    .select()
    .from(vendors)
    .where(eq(vendors.ownerId, ownerId))
    .orderBy(desc(vendors.createdAt));
}

/**
 * Lists vendors with deterministic ranking:
 * 1. Boosted vendors rank first (by boostScore desc).
 * 2. Verified vendors rank ahead of unverified vendors.
 * 3. Latest created vendors follow.
 */
export async function listVendors(options?: ListVendorsOptions): Promise<Vendor[]> {
  const db = getDb();
  const conditions = [];

  if (!options?.includeAllStatuses) {
    const now = new Date();
    conditions.push(eq(vendors.status, "active"));
    conditions.push(eq(vendors.applicationStatus, "approved"));
    conditions.push(
      notExists(
        db
          .select({ id: subscriptions.id })
          .from(subscriptions)
          .where(
            and(
              eq(subscriptions.partnerType, "vendor"),
              eq(subscriptions.partnerId, vendors.id),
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
              eq(partnerCreditWallets.partnerType, "vendor"),
              eq(partnerCreditWallets.partnerId, vendors.id),
              or(
                eq(partnerCreditWallets.isCreditListed, false),
                sql`${partnerCreditWallets.balanceEtb} <= 0`
              )
            )
          )
      )
    );
  }

  if (options?.category) {
    conditions.push(eq(vendors.category, options.category));
  }
  if (options?.area) {
    conditions.push(eq(vendors.area, options.area));
  }
  if (options?.verifiedOnly) {
    conditions.push(eq(vendors.verified, true));
  }

  return await db
    .select()
    .from(vendors)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(
      sql`CASE WHEN ${vendors.boostStatus} = 'boosted' AND (${vendors.boostExpiresAt} IS NULL OR ${vendors.boostExpiresAt} > NOW()) THEN 1 ELSE 0 END DESC`,
      sql`CASE WHEN ${vendors.boostStatus} = 'boosted' AND (${vendors.boostExpiresAt} IS NULL OR ${vendors.boostExpiresAt} > NOW()) THEN ${vendors.boostScore} ELSE 0 END DESC`,
      sql`CASE WHEN ${vendors.verified} = true THEN 1 ELSE 0 END DESC`,
      desc(vendors.createdAt)
    )
    .limit(options?.limit ?? 100);
}

/**
 * Updates vendor profile details.
 * Authorized callers: vendor owner or super_admin.
 */
export async function updateVendor(input: UpdateVendorInput): Promise<Vendor> {
  const db = getDb();

  const [caller] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, input.callerId))
    .limit(1);

  if (!caller) {
    throw new Error("Caller account not found");
  }

  const [vendor] = await db
    .select()
    .from(vendors)
    .where(eq(vendors.id, input.vendorId))
    .limit(1);

  if (!vendor) {
    throw new Error("Vendor not found");
  }

  const isOwner = vendor.ownerId === input.callerId;
  const isAdmin = caller.role === "super_admin" || caller.role === "ops_admin";

  if (!isOwner && !isAdmin) {
    throw new Error("Not authorized: caller is not the owner of this vendor profile");
  }

  await assertPartnerSubscriptionUnlocked("vendor", input.vendorId, caller.role);

  const updateData: Partial<typeof vendors.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.name !== undefined) updateData.name = input.name.trim();
  if (input.category !== undefined) updateData.category = input.category.trim();
  if (input.description !== undefined) updateData.description = input.description?.trim() ?? null;
  if (input.priceRange !== undefined) updateData.priceRange = input.priceRange?.trim() ?? null;
  if (input.startingPriceEtb !== undefined) {
    updateData.startingPriceEtb =
      input.startingPriceEtb === null ? null : Math.round(Number(input.startingPriceEtb));
    if (input.priceRange === undefined && updateData.startingPriceEtb && updateData.startingPriceEtb > 0) {
      updateData.priceRange = `ETB ${updateData.startingPriceEtb.toLocaleString()}+`;
    }
  }
  if (input.phone !== undefined) updateData.phone = input.phone?.trim() ?? null;
  if (input.email !== undefined) updateData.email = input.email?.trim() ?? null;
  if (input.area !== undefined) updateData.area = input.area?.trim() ?? null;
  if (Array.isArray(input.services)) {
    updateData.services = input.services.map((s) => s.trim()).filter(Boolean);
  }
  if (Array.isArray(input.media)) {
    updateData.media = input.media.map((s) => s.trim()).filter(Boolean);
  }
  if (Array.isArray(input.videos)) {
    updateData.videos = input.videos.map((s) => s.trim()).filter(Boolean);
  }

  if (isAdmin) {
    if (input.reviewNote !== undefined) {
      updateData.reviewNote = input.reviewNote?.trim() || null;
    }
    if (input.applicationStatus !== undefined) {
      updateData.applicationStatus = input.applicationStatus;
      if (input.applicationStatus === "approved" && input.status === undefined) {
        updateData.status = "active";
      } else if (input.applicationStatus === "rejected" && input.status === undefined) {
        updateData.status = "pending";
      }
    }
    if (input.status !== undefined) {
      updateData.status = input.status;
    }
    if (input.commissionTypeOverride !== undefined) {
      if (
        input.commissionTypeOverride !== null &&
        input.commissionTypeOverride !== "percentage" &&
        input.commissionTypeOverride !== "fixed"
      ) {
        throw new Error("Invalid commissionTypeOverride");
      }
      updateData.commissionTypeOverride = input.commissionTypeOverride;
    }
    if (input.commissionValueOverride !== undefined) {
      if (input.commissionValueOverride === null) {
        updateData.commissionValueOverride = null;
      } else if (
        typeof input.commissionValueOverride !== "number" ||
        !Number.isInteger(input.commissionValueOverride) ||
        input.commissionValueOverride < 0
      ) {
        throw new Error("commissionValueOverride must be a non-negative integer");
      } else {
        updateData.commissionValueOverride = input.commissionValueOverride;
      }
    }
    if (input.minPriceFloorPctOverride !== undefined) {
      if (input.minPriceFloorPctOverride === null) {
        updateData.minPriceFloorPctOverride = null;
      } else if (
        typeof input.minPriceFloorPctOverride !== "number" ||
        !Number.isInteger(input.minPriceFloorPctOverride) ||
        input.minPriceFloorPctOverride < 1 ||
        input.minPriceFloorPctOverride > 100
      ) {
        throw new Error("minPriceFloorPctOverride must be an integer between 1 and 100");
      } else {
        updateData.minPriceFloorPctOverride = input.minPriceFloorPctOverride;
      }
    }
  } else if (isOwner && vendor.applicationStatus === "needs_changes") {
    // Owner resubmitting after admin requested changes
    updateData.applicationStatus = "pending";
  }

  const [updated] = await db
    .update(vendors)
    .set(updateData)
    .where(eq(vendors.id, input.vendorId))
    .returning();

  if (updated.status === "active" && updated.applicationStatus === "approved") {
    await ensurePartnerCreditWallet("vendor", updated.id, true);
    await ensurePartnerOnboardingSubscription("vendor", updated.id);
  }

  await logAuditEvent({
    actorId: input.callerId,
    action: "vendor.updated",
    targetType: "vendor",
    targetId: input.vendorId,
    metadata: updateData,
  });

  if (
    isAdmin &&
    (input.applicationStatus !== undefined || input.status !== undefined) &&
    (input.applicationStatus !== vendor.applicationStatus || input.status !== vendor.status)
  ) {
    const statusLabel =
      updated.applicationStatus === "approved" && updated.status === "active"
        ? "approved and published"
        : updated.status === "suspended"
        ? "suspended"
        : updated.applicationStatus.replace("_", " ");
    await createNotification({
      accountId: vendor.ownerId,
      kind: "vendor",
      title: `Vendor listing ${statusLabel}`,
      body: updated.reviewNote
        ? `${updated.name}: ${updated.reviewNote}`
        : `Your vendor listing "${updated.name}" status is now ${statusLabel}.`,
      href: "/vendor/application",
    });
  }

  publishDataChanged({
    domains: ["vendors", "admin", "notifications"],
    vendorId: updated.id,
    recipientAccountIds: [updated.ownerId],
    includeAdmins: true,
    includePublic: true,
  }).catch(() => {});

  return updated;
}

/**
 * Updates vendor boost status and score.
 * Authorized callers: vendor owner or super_admin.
 */
export async function setVendorBoost(input: SetVendorBoostInput): Promise<Vendor> {
  const db = getDb();

  const [caller] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, input.callerId))
    .limit(1);

  if (!caller) {
    throw new Error("Caller account not found");
  }

  const [vendor] = await db
    .select()
    .from(vendors)
    .where(eq(vendors.id, input.vendorId))
    .limit(1);

  if (!vendor) {
    throw new Error("Vendor not found");
  }

  const isOwner = vendor.ownerId === input.callerId;
  const isAdmin = caller.role === "super_admin";

  if (!isOwner && !isAdmin) {
    throw new Error("Not authorized: caller is not the owner of this vendor profile");
  }

  await assertPartnerSubscriptionUnlocked("vendor", input.vendorId, caller.role);

  const newBoostScore =
    input.boostScore !== undefined
      ? input.boostScore
      : input.boostStatus === "boosted"
      ? 10
      : 0;

  const newBoostExpiresAt =
    input.boostStatus === "boosted" ? input.boostExpiresAt ?? null : null;

  const [updated] = await db
    .update(vendors)
    .set({
      boostStatus: input.boostStatus,
      boostScore: newBoostScore,
      boostExpiresAt: newBoostExpiresAt,
      updatedAt: new Date(),
    })
    .where(eq(vendors.id, input.vendorId))
    .returning();

  await logAuditEvent({
    actorId: input.callerId,
    action: "vendor.boost_updated",
    targetType: "vendor",
    targetId: input.vendorId,
    metadata: {
      boostStatus: input.boostStatus,
      boostScore: newBoostScore,
      boostExpiresAt: newBoostExpiresAt?.toISOString() ?? null,
    },
  });

  publishDataChanged({
    domains: ["vendors", "admin"],
    vendorId: updated.id,
    recipientAccountIds: [updated.ownerId],
    includeAdmins: true,
    includePublic: true,
  }).catch(() => {});

  return updated;
}

/**
 * Grants or revokes the verified trust badge.
 * Authorized callers: super_admin only.
 */
export async function setVendorVerified(input: SetVendorVerifiedInput): Promise<Vendor> {
  const db = getDb();

  const [caller] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, input.callerId))
    .limit(1);

  if (!caller || caller.role !== "super_admin") {
    throw new Error("Not authorized: super_admin required to set verified badge");
  }

  const [vendor] = await db
    .select()
    .from(vendors)
    .where(eq(vendors.id, input.vendorId))
    .limit(1);

  if (!vendor) {
    throw new Error("Vendor not found");
  }

  const [updated] = await db
    .update(vendors)
    .set({
      verified: input.verified,
      updatedAt: new Date(),
    })
    .where(eq(vendors.id, input.vendorId))
    .returning();

  await logAuditEvent({
    actorId: input.callerId,
    action: "vendor.verified_updated",
    targetType: "vendor",
    targetId: input.vendorId,
    metadata: {
      verified: input.verified,
    },
  });

  publishDataChanged({
    domains: ["vendors", "admin"],
    vendorId: updated.id,
    recipientAccountIds: [updated.ownerId],
    includeAdmins: true,
    includePublic: true,
  }).catch(() => {});

  return updated;
}

/**
 * Deletes a vendor profile.
 * Authorized callers: vendor owner or super_admin.
 */
export async function deleteVendor(vendorId: string, callerId: string): Promise<boolean> {
  const db = getDb();

  const [caller] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, callerId))
    .limit(1);

  if (!caller) {
    throw new Error("Caller account not found");
  }

  const [vendor] = await db
    .select()
    .from(vendors)
    .where(eq(vendors.id, vendorId))
    .limit(1);

  if (!vendor) {
    return false;
  }

  const isOwner = vendor.ownerId === callerId;
  const isAdmin = caller.role === "super_admin";

  if (!isOwner && !isAdmin) {
    throw new Error("Not authorized: caller is not the owner of this vendor profile");
  }

  await assertPartnerSubscriptionUnlocked("vendor", vendorId, caller.role);

  await db.delete(vendors).where(eq(vendors.id, vendorId));

  await logAuditEvent({
    actorId: callerId,
    action: "vendor.deleted",
    targetType: "vendor",
    targetId: vendorId,
    metadata: {
      name: vendor.name,
    },
  });

  publishDataChanged({
    domains: ["vendors", "admin"],
    vendorId,
    recipientAccountIds: [vendor.ownerId],
    includeAdmins: true,
    includePublic: true,
  }).catch(() => {});

  return true;
}
