/**
 * Slot Block Service — Phase 4
 *
 * Implements manual off-platform blocks:
 * - Allows venue managers to block a hall for off-platform events or maintenance.
 * - Strictly enforces ownership: only the venue's owner can place or release blocks.
 * - Delegates time-claim creation and exclusion enforcement to slot-claim-service.
 */

import { getHallById, getHallsByVenueId } from "./hall-service";
import { getVenueById } from "./venue-service";
import { checkVenueAccess } from "./venue-staff-service";
import { getSlotClaimById, createSlotClaim, releaseSlotClaim, getSlotClaimsByHall } from "./slot-claim-service";
import { logAuditEvent, logConciergeActionIfPlatformStaff } from "./audit-service";
import { publishDataChanged } from "../realtime/notify";
import { assertPartnerSubscriptionUnlockedForAccount } from "./subscription-guard";
import type { SlotClaim } from "../db/schema";
import { addDays, addisTime, isValidDateString } from "./venue-calendar-service";

export interface CreateSlotBlockInput {
  managerId: string;
  hallId: string;
  startTime: Date;
  endTime: Date;
  reason?: string | null;
  /** Links the block to what caused it, e.g. the inquiry whose decline locked the date. */
  referenceId?: string | null;
}

/**
 * Creates a manual SlotBlock on a hall.
 * Enforces ownership boundary: caller `managerId` must own the hall's venue.
 */
export async function createSlotBlock(input: CreateSlotBlockInput): Promise<SlotClaim> {
  const hall = await getHallById(input.hallId);
  if (!hall) {
    throw new Error("Hall not found");
  }

  const venue = await getVenueById(hall.venueId);
  const access = venue ? await checkVenueAccess(venue.id, input.managerId, "manager") : { authorized: false };
  if (!venue || !access.authorized) {
    throw new Error("Unauthorized: caller is not the owner of this venue");
  }
  await assertPartnerSubscriptionUnlockedForAccount("venue", venue.id, input.managerId);

  const claim = await createSlotClaim({
    hallId: input.hallId,
    startTime: input.startTime,
    endTime: input.endTime,
    claimType: "block",
    reason: input.reason ?? "Manual off-platform block",
    createdById: input.managerId,
    referenceId: input.referenceId ?? null,
  });

  await logAuditEvent({
    actorId: input.managerId,
    action: "slot_block.created",
    targetType: "slot_block",
    targetId: claim.id,
    metadata: {
      hallId: input.hallId,
      reason: input.reason ?? "Manual off-platform block",
      startTime: input.startTime.toISOString(),
      endTime: input.endTime.toISOString(),
    },
  });

  await logConciergeActionIfPlatformStaff({
    actorId: input.managerId,
    venueId: venue.id,
    action: "slot_block.concierge_created",
    targetType: "slot_block",
    targetId: claim.id,
    metadata: {
      hallId: input.hallId,
      reason: input.reason ?? "Manual off-platform block",
    },
  });

  publishDataChanged({
    domains: ["availability"],
    venueId: venue.id,
    includePublic: true,
  }).catch(() => {});

  return claim;
}

/** Locks the whole Addis calendar day across every hall, skipping halls that
 * already have an overlapping active booking/block. */
export async function lockVenueDate(input: {
  venueId: string;
  managerId: string;
  date: string;
  reason?: string;
  referenceId?: string;
}): Promise<SlotClaim[]> {
  if (!isValidDateString(input.date)) throw new Error("Invalid event date");
  const halls = await getHallsByVenueId(input.venueId);
  const startTime = addisTime(input.date, 0);
  const endTime = addisTime(addDays(input.date, 1), 0);
  const created: SlotClaim[] = [];

  for (const hall of halls) {
    try {
      created.push(await createSlotBlock({
        managerId: input.managerId,
        hallId: hall.id,
        startTime,
        endTime,
        reason: input.reason ?? "Full-day venue date lock",
        referenceId: input.referenceId ?? null,
      }));
    } catch (err: any) {
      if (!String(err?.message || "").includes("overlapping active claim")) throw err;
    }
  }
  return created;
}

/**
 * Releases a manual SlotBlock.
 * Enforces ownership boundary: caller `managerId` must own the hall's venue.
 */
export async function releaseSlotBlock(
  blockIdOrInput:
    | string
    | { blockId: string; managerId: string; hallId?: string; venueId?: string },
  managerIdArg?: string
): Promise<SlotClaim> {
  const blockId = typeof blockIdOrInput === "object" ? blockIdOrInput.blockId : blockIdOrInput;
  const managerId =
    typeof blockIdOrInput === "object" ? blockIdOrInput.managerId : (managerIdArg as string);
  const expectedHallId = typeof blockIdOrInput === "object" ? blockIdOrInput.hallId : undefined;
  const expectedVenueId = typeof blockIdOrInput === "object" ? blockIdOrInput.venueId : undefined;

  const claim = await getSlotClaimById(blockId);
  if (!claim) {
    throw new Error("Slot block not found");
  }

  if (expectedHallId && claim.hallId !== expectedHallId) {
    throw new Error("Slot block not found");
  }

  const hall = await getHallById(claim.hallId);
  if (!hall || (expectedVenueId && hall.venueId !== expectedVenueId)) {
    throw new Error("Hall not found");
  }

  const venue = await getVenueById(hall.venueId);
  const access = venue ? await checkVenueAccess(venue.id, managerId, "manager") : { authorized: false };
  if (!venue || !access.authorized) {
    throw new Error("Unauthorized: caller is not the owner of this venue");
  }
  await assertPartnerSubscriptionUnlockedForAccount("venue", venue.id, managerId);

  if (claim.claimType !== "block") {
    throw new Error("Cannot release a booking claim via slot-block endpoint; cancel the booking instead");
  }

  const released = await releaseSlotClaim(blockId, managerId);

  await logAuditEvent({
    actorId: managerId,
    action: "slot_block.released",
    targetType: "slot_block",
    targetId: blockId,
    metadata: {
      hallId: claim.hallId,
    },
  });

  await logConciergeActionIfPlatformStaff({
    actorId: managerId,
    venueId: venue.id,
    action: "slot_block.concierge_released",
    targetType: "slot_block",
    targetId: blockId,
    metadata: {
      hallId: claim.hallId,
    },
  });

  publishDataChanged({
    domains: ["availability"],
    venueId: venue.id,
    includePublic: true,
  }).catch(() => {});

  return released;
}

/**
 * Retrieves active SlotBlocks for a hall.
 */
export async function getSlotBlocksByHall(hallId: string): Promise<SlotClaim[]> {
  const claims = await getSlotClaimsByHall(hallId, "active");
  return claims.filter((c) => c.claimType === "block");
}
