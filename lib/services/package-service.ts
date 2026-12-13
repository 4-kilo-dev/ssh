/**
 * Venue Package Service — Phase B
 *
 * Manages curated flat and per-guest packages under a venue (and optionally a specific hall).
 * Access Control:
 * - Only authorized venue staff (manager/owner) or platform concierge staff (ops_admin on non-self-managed, super_admin) can mutate packages.
 */

import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  halls,
  venuePackages,
  type PackagePricingModel,
  type VenuePackage,
} from "@/lib/db/schema";
import { getVenueById } from "./venue-service";
import { checkVenueAccess } from "./venue-staff-service";
import { logConciergeActionIfPlatformStaff } from "./audit-service";
import { publishDataChanged } from "../realtime/notify";
import { assertPartnerSubscriptionUnlockedForAccount } from "./subscription-guard";

const ALLOWED_PRICING_MODELS = new Set<PackagePricingModel>(["flat", "per_guest"]);

export interface CreateVenuePackageInput {
  venueId: string;
  hallId?: string | null;
  name: string;
  description?: string | null;
  pricingModel?: PackagePricingModel;
  priceEtb: number;
  minGuests?: number | null;
  maxGuests?: number | null;
  isActive?: boolean;
  sortOrder?: number;
}

export interface UpdateVenuePackageInput {
  hallId?: string | null;
  name?: string;
  description?: string | null;
  pricingModel?: PackagePricingModel;
  priceEtb?: number;
  minGuests?: number | null;
  maxGuests?: number | null;
  isActive?: boolean;
  sortOrder?: number;
}

function validateEtbNonNegativeInt(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error(`${field} must be a non-negative integer (ETB)`);
  }
  return value;
}

function validateOptionalPositiveInt(value: unknown, field: string): number | null {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new Error(`${field} must be a positive integer`);
  }
  return value;
}

export async function createVenuePackage(
  callerId: string,
  input: CreateVenuePackageInput
): Promise<VenuePackage> {
  const venue = await getVenueById(input.venueId);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const access = await checkVenueAccess(venue.id, callerId, "manager");
  if (!access.authorized) {
    throw new Error("Unauthorized: caller cannot manage packages for this venue");
  }
  await assertPartnerSubscriptionUnlockedForAccount("venue", venue.id, callerId);

  const trimmedName = typeof input.name === "string" ? input.name.trim() : "";
  if (!trimmedName) {
    throw new Error("Package name is required");
  }

  const pricingModel: PackagePricingModel = input.pricingModel ?? "flat";
  if (!ALLOWED_PRICING_MODELS.has(pricingModel)) {
    throw new Error("Invalid package pricing model");
  }

  const priceEtb = validateEtbNonNegativeInt(input.priceEtb, "priceEtb");
  const minGuests = validateOptionalPositiveInt(input.minGuests, "minGuests");
  const maxGuests = validateOptionalPositiveInt(input.maxGuests, "maxGuests");
  if (minGuests !== null && maxGuests !== null && minGuests > maxGuests) {
    throw new Error("minGuests cannot exceed maxGuests");
  }

  const db = getDb();
  let resolvedHallId: string | null = null;
  if (input.hallId) {
    const [hall] = await db.select().from(halls).where(eq(halls.id, input.hallId)).limit(1);
    if (!hall || hall.venueId !== input.venueId) {
      throw new Error("Selected hall does not belong to this venue");
    }
    resolvedHallId = hall.id;
  }

  const sortOrder =
    input.sortOrder !== undefined && Number.isInteger(input.sortOrder) ? input.sortOrder : 0;

  const [created] = await db
    .insert(venuePackages)
    .values({
      venueId: input.venueId,
      hallId: resolvedHallId,
      name: trimmedName,
      description: typeof input.description === "string" ? input.description.trim() || null : null,
      pricingModel,
      priceEtb,
      minGuests,
      maxGuests,
      isActive: input.isActive ?? true,
      sortOrder,
    })
    .returning();

  await logConciergeActionIfPlatformStaff({
    actorId: callerId,
    venueId: venue.id,
    action: "package.concierge_created",
    targetType: "venue_package",
    targetId: created.id,
    metadata: { name: created.name, priceEtb: created.priceEtb, pricingModel: created.pricingModel },
  });

  return created;
}

export async function listVenuePackages(
  venueId: string,
  options?: { includeInactive?: boolean }
): Promise<VenuePackage[]> {
  const db = getDb();
  const condition = options?.includeInactive
    ? eq(venuePackages.venueId, venueId)
    : and(eq(venuePackages.venueId, venueId), eq(venuePackages.isActive, true));

  return await db
    .select()
    .from(venuePackages)
    .where(condition)
    .orderBy(asc(venuePackages.sortOrder), asc(venuePackages.createdAt));
}

export async function getVenuePackageById(packageId: string): Promise<VenuePackage | null> {
  const db = getDb();
  const [pkg] = await db
    .select()
    .from(venuePackages)
    .where(eq(venuePackages.id, packageId))
    .limit(1);
  return pkg ?? null;
}

export async function updateVenuePackage(
  packageId: string,
  callerId: string,
  updates: UpdateVenuePackageInput
): Promise<VenuePackage> {
  const pkg = await getVenuePackageById(packageId);
  if (!pkg) {
    throw new Error("Package not found");
  }

  const access = await checkVenueAccess(pkg.venueId, callerId, "manager");
  if (!access.authorized) {
    throw new Error("Unauthorized: caller cannot manage packages for this venue");
  }
  await assertPartnerSubscriptionUnlockedForAccount("venue", pkg.venueId, callerId);

  const patch: Partial<typeof venuePackages.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (updates.name !== undefined) {
    const trimmed = typeof updates.name === "string" ? updates.name.trim() : "";
    if (!trimmed) throw new Error("Package name cannot be empty");
    patch.name = trimmed;
  }

  if (updates.description !== undefined) {
    patch.description =
      typeof updates.description === "string" ? updates.description.trim() || null : null;
  }

  if (updates.pricingModel !== undefined) {
    if (!ALLOWED_PRICING_MODELS.has(updates.pricingModel)) {
      throw new Error("Invalid package pricing model");
    }
    patch.pricingModel = updates.pricingModel;
  }

  if (updates.priceEtb !== undefined) {
    patch.priceEtb = validateEtbNonNegativeInt(updates.priceEtb, "priceEtb");
  }

  if (updates.minGuests !== undefined) {
    patch.minGuests = validateOptionalPositiveInt(updates.minGuests, "minGuests");
  }

  if (updates.maxGuests !== undefined) {
    patch.maxGuests = validateOptionalPositiveInt(updates.maxGuests, "maxGuests");
  }

  const effectiveMin = patch.minGuests !== undefined ? patch.minGuests : pkg.minGuests;
  const effectiveMax = patch.maxGuests !== undefined ? patch.maxGuests : pkg.maxGuests;
  if (effectiveMin !== null && effectiveMax !== null && effectiveMin > effectiveMax) {
    throw new Error("minGuests cannot exceed maxGuests");
  }

  const db = getDb();
  if (updates.hallId !== undefined) {
    if (!updates.hallId) {
      patch.hallId = null;
    } else {
      const [hall] = await db.select().from(halls).where(eq(halls.id, updates.hallId)).limit(1);
      if (!hall || hall.venueId !== pkg.venueId) {
        throw new Error("Selected hall does not belong to this venue");
      }
      patch.hallId = hall.id;
    }
  }

  if (updates.isActive !== undefined) {
    patch.isActive = Boolean(updates.isActive);
  }

  if (updates.sortOrder !== undefined && Number.isInteger(updates.sortOrder)) {
    patch.sortOrder = updates.sortOrder;
  }

  const [updated] = await db
    .update(venuePackages)
    .set(patch)
    .where(eq(venuePackages.id, packageId))
    .returning();

  await logConciergeActionIfPlatformStaff({
    actorId: callerId,
    venueId: pkg.venueId,
    action: "package.concierge_updated",
    targetType: "venue_package",
    targetId: packageId,
    metadata: { fields: Object.keys(updates) },
  });

  publishDataChanged({
    domains: ["venues"],
    venueId: pkg.venueId,
    includePublic: true,
  }).catch(() => {});

  return updated;
}

export async function deleteVenuePackage(packageId: string, callerId: string): Promise<void> {
  const pkg = await getVenuePackageById(packageId);
  if (!pkg) {
    throw new Error("Package not found");
  }

  const access = await checkVenueAccess(pkg.venueId, callerId, "manager");
  if (!access.authorized) {
    throw new Error("Unauthorized: caller cannot manage packages for this venue");
  }
  await assertPartnerSubscriptionUnlockedForAccount("venue", pkg.venueId, callerId);

  const db = getDb();
  await db.delete(venuePackages).where(eq(venuePackages.id, packageId));

  await logConciergeActionIfPlatformStaff({
    actorId: callerId,
    venueId: pkg.venueId,
    action: "package.concierge_deleted",
    targetType: "venue_package",
    targetId: packageId,
    metadata: { name: pkg.name },
  });
}
