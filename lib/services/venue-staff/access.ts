import { and, desc, eq, getTableColumns } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  venueMembers,
  venues,
  type Venue,
  type VenueMember,
  type VenueMemberRole,
} from "@/lib/db/schema";
import { getAccountById } from "@/lib/services/account-service";
import { logAuditEvent } from "@/lib/services/audit-service";
import { normalizeVenuePhotos } from "@/lib/storage/s3";

export function isPlatformOpsRole(role?: string | null): boolean {
  return role === "super_admin" || role === "ops_admin";
}

/**
 * Audit-logs venue staff actions for every caller (venue owners as well as platform staff).
 * Platform staff entries keep the `conciergeAction` flag used by concierge reporting.
 */
export async function logStaffAuditEvent(
  callerId: string,
  venueId: string,
  action: string,
  staffAccountId: string,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  const actor = await getAccountById(callerId);
  await logAuditEvent({
    actorId: callerId,
    action,
    targetType: "account",
    targetId: staffAccountId,
    metadata: {
      ...metadata,
      venueId,
      staffAccountId,
      actorRole: actor?.role ?? null,
      conciergeAction: isPlatformOpsRole(actor?.role),
    },
  });
}

/**
 * Checks whether an account has access to a venue at the requested role tier:
 * - 'receptionist': can view schedules and reservations.
 * - 'manager': can manage halls, pricing, blocks, bookings, inquiries, and photos.
 * - 'owner': can manage team members, edit venue settings, or delete venue.
 */
export async function checkVenueAccess(
  venueId: string,
  accountId: string,
  requiredRole: VenueMemberRole = "manager",
  allowSuperAdmin: boolean = true
): Promise<{
  authorized: boolean;
  member?: VenueMember;
  isPrimaryOwner: boolean;
  role?: VenueMemberRole;
  isConciergeOperator?: boolean;
}> {
  const db = getDb();

  // 1. Fetch venue
  const [venue] = await db.select().from(venues).where(eq(venues.id, venueId)).limit(1);

  // 2. Check if caller is platform ops staff (super_admin or ops_admin)
  if (allowSuperAdmin) {
    const caller = await getAccountById(accountId);
    if (caller?.role === "super_admin") {
      return {
        authorized: true,
        isPrimaryOwner: true,
        role: "owner",
        isConciergeOperator: true,
      };
    }
    if (caller?.role === "ops_admin") {
      if (!venue) {
        return { authorized: false, isPrimaryOwner: false, isConciergeOperator: true };
      }
      const allowedByMode =
        venue.managementMode === "concierge_managed" || venue.managementMode === "co_managed";
      return {
        authorized: allowedByMode,
        isPrimaryOwner: false,
        role: allowedByMode ? "owner" : undefined,
        isConciergeOperator: true,
      };
    }
  }

  if (!venue) {
    return { authorized: false, isPrimaryOwner: false };
  }

  const isPrimary = Boolean(venue.managerId) && venue.managerId === accountId;

  // 3. Check venue_members table
  const [member] = await db
    .select()
    .from(venueMembers)
    .where(and(eq(venueMembers.venueId, venueId), eq(venueMembers.accountId, accountId)))
    .limit(1);

  if (member && member.isActive) {
    if (requiredRole === "receptionist") {
      return { authorized: true, member, isPrimaryOwner: isPrimary, role: member.role };
    }
    if (requiredRole === "manager") {
      const authorized = member.role === "owner" || member.role === "manager";
      return { authorized, member, isPrimaryOwner: isPrimary, role: member.role };
    }
    if (requiredRole === "owner") {
      const authorized = member.role === "owner" || isPrimary;
      return { authorized, member, isPrimaryOwner: isPrimary, role: member.role };
    }
  }

  // 4. Fallback: if caller is the primary venue.managerId, grant owner access
  if (isPrimary) {
    return { authorized: true, isPrimaryOwner: true, role: "owner" };
  }

  return { authorized: false, isPrimaryOwner: false };
}

/**
 * Retrieves the venue associated with an account, either as the primary owner
 * (venues.managerId) or as an active team member (venue_members).
 */
export async function getVenueForAccount(accountId: string): Promise<Venue | null> {
  const db = getDb();

  // 1. Primary owner check
  const [primary] = await db.select().from(venues).where(eq(venues.managerId, accountId)).limit(1);
  if (primary) {
    return normalizeVenuePhotos(primary);
  }

  // 2. Active member check
  const [member] = await db
    .select(getTableColumns(venues))
    .from(venueMembers)
    .innerJoin(venues, eq(venueMembers.venueId, venues.id))
    .where(and(eq(venueMembers.accountId, accountId), eq(venueMembers.isActive, true)))
    .limit(1);

  return member ? normalizeVenuePhotos(member) : null;
}

/**
 * Retrieves all venues that an account owns or is an active member of (supports multi-venue groups).
 */
export async function listVenuesForAccount(accountId: string): Promise<Venue[]> {
  const db = getDb();

  const [ownedVenues, memberVenues] = await Promise.all([
    db.select().from(venues).where(eq(venues.managerId, accountId)),
    db
      .select(getTableColumns(venues))
      .from(venueMembers)
      .innerJoin(venues, eq(venueMembers.venueId, venues.id))
      .where(and(eq(venueMembers.accountId, accountId), eq(venueMembers.isActive, true))),
  ]);

  // Combine and deduplicate by venue ID
  const map = new Map<string, Venue>();
  for (const v of ownedVenues) map.set(v.id, v);
  for (const v of memberVenues) map.set(v.id, v);

  return Array.from(map.values()).map(normalizeVenuePhotos);
}

/**
 * Lists all venues across the platform for ops_admin / super_admin workspace switcher.
 */
export async function listAllVenuesForOps(): Promise<Venue[]> {
  const db = getDb();
  const rows = await db.select().from(venues).orderBy(desc(venues.createdAt));
  return rows.map(normalizeVenuePhotos);
}
