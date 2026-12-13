/**
 * Hall Service — Phase 3
 *
 * Implements Hall domain logic with strict ownership boundaries:
 * - A hall is the bookable unit and belongs to exactly one venue.
 * - Only the owning manager of the venue can create, update, or delete halls.
 * - Capacity must be positive (> 0).
 * - Hall names must be unique within a single venue.
 */

import { eq, and, ne } from "drizzle-orm";
import { getDb } from "../db/client";
import { halls, venues, type Hall, type HallSetting } from "../db/schema";
import { getVenueById } from "./venue-service";
import { checkVenueAccess } from "./venue-staff-service";
import { logConciergeActionIfPlatformStaff } from "./audit-service";
import { publishDataChanged } from "../realtime/notify";
import { assertPartnerSubscriptionUnlockedForAccount } from "./subscription-guard";
import {
  deleteFromS3,
  extractHallMediaKey,
  normalizeHallPhotos,
  normalizeHallPhotoUrl,
} from "../storage/s3";

export interface CreateHallInput {
  venueId: string;
  name: string;
  capacity: number;
  setting?: HallSetting;
  notes?: string;
  pricePerDayEtb?: number;
  morningPriceEtb?: number | null;
  eveningPriceEtb?: number | null;
  photos?: string[];
}

const ALLOWED_HALL_SETTINGS = new Set<HallSetting>([
  "indoor",
  "covered-outdoor",
  "uncovered-outdoor",
]);

export interface UpdateHallInput {
  name?: string;
  capacity?: number;
  setting?: HallSetting;
  notes?: string | null;
  pricePerDayEtb?: number;
  morningPriceEtb?: number | null;
  eveningPriceEtb?: number | null;
  photos?: string[];
}

function validateEtbPrice(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error(`${field} must be a non-negative integer (ETB)`);
  }
  return value;
}

/**
 * Creates a new hall under a venue.
 * Enforces:
 * 1. Caller `managerId` must be the owner of the venue.
 * 2. Capacity must be > 0.
 * 3. Hall name must be unique within the venue.
 */
export async function createHall(
  managerId: string,
  input: CreateHallInput
): Promise<Hall> {
  if (input.capacity <= 0) {
    throw new Error("Capacity must be greater than zero");
  }

  const venue = await getVenueById(input.venueId);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const access = await checkVenueAccess(venue.id, managerId, "manager");
  if (!access.authorized) {
    throw new Error("Unauthorized: caller is not the owner of this venue");
  }
  await assertPartnerSubscriptionUnlockedForAccount("venue", venue.id, managerId);

  const pricePerDayEtb =
    input.pricePerDayEtb !== undefined
      ? validateEtbPrice(input.pricePerDayEtb, "pricePerDayEtb")
      : 0;
  const morningPriceEtb =
    input.morningPriceEtb !== undefined && input.morningPriceEtb !== null
      ? validateEtbPrice(input.morningPriceEtb, "morningPriceEtb")
      : null;
  const eveningPriceEtb =
    input.eveningPriceEtb !== undefined && input.eveningPriceEtb !== null
      ? validateEtbPrice(input.eveningPriceEtb, "eveningPriceEtb")
      : null;

  const db = getDb();

  // Check unique hall name within venue
  const trimmedName = input.name.trim();
  const [existing] = await db
    .select()
    .from(halls)
    .where(and(eq(halls.venueId, input.venueId), eq(halls.name, trimmedName)))
    .limit(1);

  if (existing) {
    throw new Error(`Hall with name '${trimmedName}' already exists in this venue`);
  }

  const normalizedPhotos = Array.isArray(input.photos)
    ? input.photos
        .filter((item): item is string => typeof item === "string")
        .map(normalizeHallPhotoUrl)
    : undefined;

  const [created] = await db
    .insert(halls)
    .values({
      venueId: input.venueId,
      name: trimmedName,
      capacity: input.capacity,
      setting: input.setting ?? "indoor",
      notes: input.notes?.trim() ?? null,
      pricePerDayEtb,
      morningPriceEtb,
      eveningPriceEtb,
      ...(normalizedPhotos !== undefined ? { photos: normalizedPhotos } : {}),
    })
    .returning();

  await logConciergeActionIfPlatformStaff({
    actorId: managerId,
    venueId: input.venueId,
    action: "hall.concierge_created",
    targetType: "hall",
    targetId: created.id,
    metadata: { name: created.name, capacity: created.capacity, pricePerDayEtb },
  });

  publishDataChanged({
    domains: ["venues", "availability"],
    venueId: input.venueId,
    includePublic: true,
  }).catch(() => {});

  return normalizeHallPhotos(created);
}

/**
 * Retrieves a single hall by its ID.
 */
export async function getHallById(id: string): Promise<Hall | null> {
  const db = getDb();
  const [hall] = await db.select().from(halls).where(eq(halls.id, id)).limit(1);
  return hall ? normalizeHallPhotos(hall) : null;
}

/**
 * Retrieves all halls belonging to a specific venue.
 */
export async function getHallsByVenueId(venueId: string): Promise<Hall[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(halls)
    .where(eq(halls.venueId, venueId))
    .orderBy(halls.name);
  return rows.map(normalizeHallPhotos);
}

/**
 * Updates a hall's attributes.
 * Enforces ownership boundary: caller `managerId` must own the hall's venue.
 */
export async function updateHall(
  hallId: string,
  managerId: string,
  updates: UpdateHallInput
): Promise<Hall> {
  if (updates.capacity !== undefined && updates.capacity <= 0) {
    throw new Error("Capacity must be greater than zero");
  }

  if (updates.setting !== undefined && !ALLOWED_HALL_SETTINGS.has(updates.setting)) {
    throw new Error("Invalid hall setting");
  }

  if (updates.pricePerDayEtb !== undefined) {
    validateEtbPrice(updates.pricePerDayEtb, "pricePerDayEtb");
  }
  if (updates.morningPriceEtb !== undefined && updates.morningPriceEtb !== null) {
    validateEtbPrice(updates.morningPriceEtb, "morningPriceEtb");
  }
  if (updates.eveningPriceEtb !== undefined && updates.eveningPriceEtb !== null) {
    validateEtbPrice(updates.eveningPriceEtb, "eveningPriceEtb");
  }

  const hall = await getHallById(hallId);
  if (!hall) {
    throw new Error("Hall not found");
  }

  const venue = await getVenueById(hall.venueId);
  const access = venue ? await checkVenueAccess(venue.id, managerId, "manager") : { authorized: false };
  if (!venue || !access.authorized) {
    throw new Error("Unauthorized: caller is not the owner of this venue");
  }
  await assertPartnerSubscriptionUnlockedForAccount("venue", venue.id, managerId);

  const db = getDb();

  if (updates.name) {
    const trimmedName = updates.name.trim();
    const [existing] = await db
      .select()
      .from(halls)
      .where(
        and(
          eq(halls.venueId, hall.venueId),
          eq(halls.name, trimmedName),
          ne(halls.id, hall.id)
        )
      )
      .limit(1);

    if (existing) {
      throw new Error(`Hall with name '${trimmedName}' already exists in this venue`);
    }
  }

  const [updated] = await db
    .update(halls)
    .set({
      ...(updates.name ? { name: updates.name.trim() } : {}),
      ...(updates.capacity !== undefined ? { capacity: updates.capacity } : {}),
      ...(updates.setting ? { setting: updates.setting } : {}),
      ...(updates.notes !== undefined
        ? { notes: typeof updates.notes === "string" ? updates.notes.trim() : null }
        : {}),
      ...(updates.pricePerDayEtb !== undefined
        ? { pricePerDayEtb: updates.pricePerDayEtb }
        : {}),
      ...(updates.morningPriceEtb !== undefined
        ? { morningPriceEtb: updates.morningPriceEtb }
        : {}),
      ...(updates.eveningPriceEtb !== undefined
        ? { eveningPriceEtb: updates.eveningPriceEtb }
        : {}),
      ...(Array.isArray(updates.photos)
        ? {
            photos: updates.photos
              .filter((item): item is string => typeof item === "string")
              .map(normalizeHallPhotoUrl),
          }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(halls.id, hallId))
    .returning();

  await logConciergeActionIfPlatformStaff({
    actorId: managerId,
    venueId: venue.id,
    action: "hall.concierge_updated",
    targetType: "hall",
    targetId: hallId,
    metadata: { fields: Object.keys(updates) },
  });

  publishDataChanged({
    domains: ["venues", "availability"],
    venueId: venue.id,
    includePublic: true,
  }).catch(() => {});

  return normalizeHallPhotos(updated);
}

async function requireHallPhotoAccess(
  venueId: string,
  hallId: string,
  managerId: string,
  callerRole?: string
): Promise<Hall> {
  const hall = await getHallById(hallId);
  if (!hall || hall.venueId !== venueId) {
    throw new Error("Hall not found");
  }

  const venue = await getVenueById(venueId);
  const access = venue
    ? await checkVenueAccess(venueId, managerId, "manager")
    : { authorized: false };
  if (!venue || (!access.authorized && callerRole !== "super_admin")) {
    throw new Error("Unauthorized: caller is not the owner of this venue");
  }
  await assertPartnerSubscriptionUnlockedForAccount("venue", venueId, managerId);

  return hall;
}

/**
 * Appends a photo URL to a hall's photos array.
 */
export async function addHallPhoto(
  venueId: string,
  hallId: string,
  managerId: string,
  photoUrl: string,
  callerRole?: string
): Promise<Hall> {
  const hall = await requireHallPhotoAccess(venueId, hallId, managerId, callerRole);

  const normalizedPhotoUrl = normalizeHallPhotoUrl(photoUrl);
  const existingPhotos = Array.isArray(hall.photos) ? hall.photos : [];
  if (
    existingPhotos.some(
      (p) => p === normalizedPhotoUrl || normalizeHallPhotoUrl(p) === normalizedPhotoUrl
    )
  ) {
    return normalizeHallPhotos(hall);
  }

  const db = getDb();
  const [updated] = await db
    .update(halls)
    .set({
      photos: [...existingPhotos, normalizedPhotoUrl],
      updatedAt: new Date(),
    })
    .where(eq(halls.id, hallId))
    .returning();

  await logConciergeActionIfPlatformStaff({
    actorId: managerId,
    venueId,
    action: "hall.photo_concierge_added",
    targetType: "hall",
    targetId: hallId,
    metadata: { photoUrl: normalizedPhotoUrl },
  });

  publishDataChanged({
    domains: ["venues"],
    venueId,
    includePublic: true,
  }).catch(() => {});

  return normalizeHallPhotos(updated);
}

/**
 * Removes a photo URL from a hall's photos array.
 */
export async function removeHallPhoto(
  venueId: string,
  hallId: string,
  managerId: string,
  photoUrl: string,
  callerRole?: string
): Promise<Hall> {
  const hall = await requireHallPhotoAccess(venueId, hallId, managerId, callerRole);

  const normalizedTarget = normalizeHallPhotoUrl(photoUrl);
  const existingPhotos = Array.isArray(hall.photos) ? hall.photos : [];
  const updatedPhotos = existingPhotos.filter(
    (p) => p !== photoUrl && normalizeHallPhotoUrl(p) !== normalizedTarget
  );

  const db = getDb();
  const [updated] = await db
    .update(halls)
    .set({
      photos: updatedPhotos,
      updatedAt: new Date(),
    })
    .where(eq(halls.id, hallId))
    .returning();

  await logConciergeActionIfPlatformStaff({
    actorId: managerId,
    venueId,
    action: "hall.photo_concierge_removed",
    targetType: "hall",
    targetId: hallId,
    metadata: { photoUrl: normalizedTarget },
  });

  publishDataChanged({
    domains: ["venues"],
    venueId,
    includePublic: true,
  }).catch(() => {});

  return normalizeHallPhotos(updated);
}

/**
 * Deletes a hall.
 * Enforces ownership boundary: caller `managerId` must own the hall's venue.
 */
export async function deleteHall(hallId: string, managerId: string): Promise<void> {
  const hall = await getHallById(hallId);
  if (!hall) {
    throw new Error("Hall not found");
  }

  const venue = await getVenueById(hall.venueId);
  const access = venue ? await checkVenueAccess(venue.id, managerId, "manager") : { authorized: false };
  if (!venue || !access.authorized) {
    throw new Error("Unauthorized: caller is not the owner of this venue");
  }
  await assertPartnerSubscriptionUnlockedForAccount("venue", venue.id, managerId);

  const db = getDb();
  await db.delete(halls).where(eq(halls.id, hallId));

  const hallPrefix = `venues/${venue.id}/halls/${hall.id}/`;
  for (const photoUrl of Array.isArray(hall.photos) ? hall.photos : []) {
    try {
      const key = typeof photoUrl === "string" ? extractHallMediaKey(photoUrl) : null;
      if (key && key.startsWith(hallPrefix)) {
        await deleteFromS3(key);
      }
    } catch {
      // Best-effort S3 cleanup after hall deletion
    }
  }

  await logConciergeActionIfPlatformStaff({
    actorId: managerId,
    venueId: venue.id,
    action: "hall.concierge_deleted",
    targetType: "hall",
    targetId: hallId,
    metadata: { name: hall.name },
  });
}
