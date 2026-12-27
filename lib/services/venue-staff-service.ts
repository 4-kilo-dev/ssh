/**
 * Venue Staff & Team Management Service — Phase 3.5
 *
 * Solves manager turnover and enables multi-user venue management:
 * - Decouples venue operations from any single employee's phone number.
 * - Supports granular roles: 'owner', 'manager', 'receptionist'.
 * - Safely handles employee departure: deactivate or remove staff in 1 click without affecting the venue.
 * - Supports smooth ownership transfer to a successor manager.
 */

import { eq, and, desc, getTableColumns } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  venues,
  venueMembers,
  accounts,
  type Venue,
  type VenueMember,
  type VenueMemberRole,
  type VenueManagementMode,
  type VenueListingStatus,
  type VenueDepositType,
  type Account,
} from "@/lib/db/schema";
import { getAccountById, getAccountByPhone, createAccount, hasCredentials } from "@/lib/services/account-service";
import { issueOnboardingToken } from "@/lib/auth/tokens";
import { normalizeEthiopianPhone } from "@/lib/phone";
import { logAuditEvent } from "@/lib/services/audit-service";
import { ensurePartnerCreditWallet } from "@/lib/services/credit-service";
import { normalizeVenuePhotos } from "@/lib/storage/s3";
import {
  assertPartnerSubscriptionUnlocked,
  ensurePartnerOnboardingSubscription,
} from "@/lib/services/subscription-guard";

export function isPlatformOpsRole(role?: string | null): boolean {
  return role === "super_admin" || role === "ops_admin";
}

/**
 * Audit-logs venue staff actions for every caller (venue owners as well as platform staff).
 * Platform staff entries keep the `conciergeAction` flag used by concierge reporting.
 */
async function logStaffAuditEvent(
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

function normalizeRequiredMobilePhone(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const eth = normalizeEthiopianPhone(raw);
  if (eth) return eth;
  const compact = raw.replace(/[\s\-().]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : null;
}

export interface VenueStaffMember {
  id: string;
  venueId: string;
  accountId: string;
  name: string;
  phone: string;
  role: VenueMemberRole;
  title: string | null;
  isActive: boolean;
  isPrimaryOwner: boolean;
  needsPasswordSetup?: boolean;
  inviteUrl?: string;
  onboardingToken?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AddStaffInput {
  venueId: string;
  phone: string;
  name: string;
  role?: VenueMemberRole;
  title?: string;
  callerId: string;
  callerRole?: string;
}

export interface UpdateStaffInput {
  venueId: string;
  staffAccountId: string;
  role?: VenueMemberRole;
  title?: string;
  isActive?: boolean;
  callerId: string;
  callerRole?: string;
}

export interface RemoveStaffInput {
  venueId: string;
  staffAccountId: string;
  callerId: string;
  callerRole?: string;
}

export interface TransferOwnershipInput {
  venueId: string;
  newOwnerPhoneOrId: string;
  callerId: string;
  callerRole?: string;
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
 * Lists all staff members associated with a venue.
 */
export async function listVenueStaff(venueId: string): Promise<VenueStaffMember[]> {
  const db = getDb();

  const [venue] = await db.select().from(venues).where(eq(venues.id, venueId)).limit(1);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const rows = await db
    .select({
      id: venueMembers.id,
      venueId: venueMembers.venueId,
      accountId: venueMembers.accountId,
      role: venueMembers.role,
      title: venueMembers.title,
      isActive: venueMembers.isActive,
      createdAt: venueMembers.createdAt,
      updatedAt: venueMembers.updatedAt,
      name: accounts.name,
      phone: accounts.phone,
    })
    .from(venueMembers)
    .innerJoin(accounts, eq(venueMembers.accountId, accounts.id))
    .where(eq(venueMembers.venueId, venueId))
    .orderBy(desc(venueMembers.createdAt));

  const result: VenueStaffMember[] = rows.map((r) => ({
    ...r,
    isPrimaryOwner: Boolean(venue.managerId) && r.accountId === venue.managerId,
  }));

  // If primary manager account exists and is not yet in venue_members (legacy row), inject them
  const hasPrimary = Boolean(venue.managerId) && result.some((m) => m.accountId === venue.managerId);
  if (!hasPrimary && venue.managerId) {
    const primaryAccount = await getAccountById(venue.managerId);
    if (primaryAccount) {
      result.unshift({
        id: "primary-" + venue.managerId,
        venueId: venue.id,
        accountId: primaryAccount.id,
        name: primaryAccount.name,
        phone: primaryAccount.phone,
        role: "owner",
        title: "Primary Owner",
        isActive: true,
        isPrimaryOwner: true,
        createdAt: venue.createdAt,
        updatedAt: venue.updatedAt,
      });
    }
  }

  return result;
}

/**
 * Adds or invites a new staff member to a venue.
 * If the phone number doesn't exist yet, provisions a new venue_manager account.
 * When a concierge venue has no primary owner yet and role === 'owner', sets venues.managerId.
 */
export async function addStaffMember(input: AddStaffInput): Promise<VenueStaffMember> {
  const { venueId, phone, name, role = "manager", title, callerId, callerRole } = input;

  const db = getDb();
  const [existingVenue] = await db.select().from(venues).where(eq(venues.id, venueId)).limit(1);
  if (!existingVenue) {
    throw new Error("Venue not found");
  }

  const access = await checkVenueAccess(venueId, callerId, "owner");
  const opsAllowed = callerRole === "ops_admin" && existingVenue.managementMode !== "self_managed";
  if (!access.authorized && callerRole !== "super_admin" && !opsAllowed) {
    throw new Error("Unauthorized: only venue owners or authorized concierge staff can add staff");
  }
  await assertPartnerSubscriptionUnlocked("venue", venueId, callerRole);

  const normalizedPhone = normalizeRequiredMobilePhone(phone);
  if (!normalizedPhone) {
    throw new Error("Valid mobile phone number is required");
  }

  // Find or create account
  let targetAccount = await getAccountByPhone(normalizedPhone);
  if (targetAccount && (targetAccount.role === "super_admin" || targetAccount.role === "ops_admin")) {
    throw new Error("Forbidden: platform admin accounts cannot be added as venue staff");
  }

  if (!targetAccount) {
    targetAccount = await createAccount({
      name: name.trim() || "Staff Member",
      phone: normalizedPhone,
      role: "venue_manager",
    });
  } else if (targetAccount.role === "user") {
    // Promote user to venue_manager so they can access manager tools
    const [promoted] = await db
      .update(accounts)
      .set({ role: "venue_manager", updatedAt: new Date() })
      .where(eq(accounts.id, targetAccount.id))
      .returning();
    targetAccount = promoted;
  }

  // Insert or reactivate in venue_members
  const [saved] = await db
    .insert(venueMembers)
    .values({
      venueId,
      accountId: targetAccount.id,
      role,
      title: title?.trim() || null,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: [venueMembers.venueId, venueMembers.accountId],
      set: {
        role,
        title: title?.trim() || null,
        isActive: true,
        updatedAt: new Date(),
      },
    })
    .returning();

  let currentVenue = existingVenue;
  if (!existingVenue.managerId && role === "owner") {
    const [updatedVenue] = await db
      .update(venues)
      .set({ managerId: targetAccount.id, updatedAt: new Date() })
      .where(eq(venues.id, venueId))
      .returning();
    if (updatedVenue) {
      currentVenue = updatedVenue;
    }
  }

  // Check if staff member needs to set their initial password
  const hasCreds = await hasCredentials(targetAccount.id);
  let inviteUrl: string | undefined;
  let onboardingToken: string | undefined;

  if (!hasCreds) {
    const tokenRecord = await issueOnboardingToken(targetAccount.id);
    onboardingToken = tokenRecord.token;
    inviteUrl = `/onboard?token=${tokenRecord.token}`;
  }

  await logStaffAuditEvent(callerId, venueId, "venue.staff_added", targetAccount.id, {
    role,
    needsPasswordSetup: !hasCreds,
    inviteIssued: Boolean(onboardingToken),
  });

  return {
    id: saved.id,
    venueId: saved.venueId,
    accountId: targetAccount.id,
    name: targetAccount.name,
    phone: targetAccount.phone,
    role: saved.role,
    title: saved.title,
    isActive: saved.isActive,
    isPrimaryOwner: Boolean(currentVenue.managerId) && currentVenue.managerId === targetAccount.id,
    needsPasswordSetup: !hasCreds,
    inviteUrl,
    onboardingToken,
    createdAt: saved.createdAt,
    updatedAt: saved.updatedAt,
  };
}

/**
 * Updates an existing staff member's role, title, or active status.
 */
export async function updateStaffMember(input: UpdateStaffInput): Promise<VenueMember> {
  const { venueId, staffAccountId, role, title, isActive, callerId, callerRole } = input;

  const db = getDb();
  const [venue] = await db.select().from(venues).where(eq(venues.id, venueId)).limit(1);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const access = await checkVenueAccess(venueId, callerId, "owner");
  const opsAllowed = callerRole === "ops_admin" && venue.managementMode !== "self_managed";
  if (!access.authorized && callerRole !== "super_admin" && !opsAllowed) {
    throw new Error("Unauthorized: only venue owners or authorized concierge staff can update staff");
  }

  // Cannot deactivate the primary owner without transferring ownership first
  if (venue.managerId && venue.managerId === staffAccountId && isActive === false) {
    throw new Error("Cannot deactivate the primary owner. Transfer venue ownership first.");
  }

  const updates: Partial<typeof venueMembers.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (role !== undefined) updates.role = role;
  if (title !== undefined) updates.title = title.trim();
  if (isActive !== undefined) updates.isActive = isActive;

  const [updated] = await db
    .update(venueMembers)
    .set(updates)
    .where(and(eq(venueMembers.venueId, venueId), eq(venueMembers.accountId, staffAccountId)))
    .returning();

  if (!updated) {
    throw new Error("Staff member not found on this venue");
  }

  return updated;
}

/**
 * Removes a staff member from the venue.
 * Leaves the venue, its halls, bookings, and inquiries completely intact.
 */
export async function removeStaffMember(input: RemoveStaffInput): Promise<void> {
  const { venueId, staffAccountId, callerId, callerRole } = input;

  const db = getDb();
  const [venue] = await db.select().from(venues).where(eq(venues.id, venueId)).limit(1);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const access = await checkVenueAccess(venueId, callerId, "owner");
  const opsAllowed = callerRole === "ops_admin" && venue.managementMode !== "self_managed";
  if (!access.authorized && callerRole !== "super_admin" && !opsAllowed) {
    throw new Error("Unauthorized: only venue owners or authorized concierge staff can remove staff");
  }

  if (venue.managerId && venue.managerId === staffAccountId) {
    throw new Error("Cannot remove the primary owner. Transfer venue ownership first.");
  }

  await db
    .delete(venueMembers)
    .where(and(eq(venueMembers.venueId, venueId), eq(venueMembers.accountId, staffAccountId)));
}

/**
 * Transfers primary ownership of the venue to another account.
 * Updates venues.managerId and promotes the recipient to 'owner' in venue_members.
 */
export async function transferVenueOwnership(input: TransferOwnershipInput): Promise<Venue> {
  const { venueId, newOwnerPhoneOrId, callerId, callerRole } = input;

  const db = getDb();
  const [venue] = await db.select().from(venues).where(eq(venues.id, venueId)).limit(1);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const access = await checkVenueAccess(venueId, callerId, "owner");
  const opsAllowed = callerRole === "ops_admin" && venue.managementMode !== "self_managed";
  if (!access.authorized && callerRole !== "super_admin" && !opsAllowed) {
    throw new Error("Unauthorized: only the current venue owner or authorized concierge staff can transfer ownership");
  }

  // Find target account by ID (if UUID) or phone
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(newOwnerPhoneOrId.trim());
  let targetAccount = isUuid ? await getAccountById(newOwnerPhoneOrId.trim()) : null;
  if (!targetAccount) {
    const normalizedPhone = normalizeEthiopianPhone(newOwnerPhoneOrId) || newOwnerPhoneOrId.trim();
    targetAccount = await getAccountByPhone(normalizedPhone);
  }

  if (!targetAccount) {
    throw new Error("New owner account not found. Please create or invite the account first.");
  }

  if (targetAccount.role === "super_admin" || targetAccount.role === "ops_admin") {
    throw new Error("Forbidden: platform admin accounts cannot own a venue");
  }

  if (venue.managerId && targetAccount.id === venue.managerId) {
    return venue; // Already the owner
  }

  // Transactionally update venues.managerId and member roles
  const updatedVenue = await db.transaction(async (tx) => {
    if (targetAccount.role === "user") {
      await tx
        .update(accounts)
        .set({ role: "venue_manager", updatedAt: new Date() })
        .where(eq(accounts.id, targetAccount.id));
    }

    const [updated] = await tx
      .update(venues)
      .set({
        managerId: targetAccount.id,
        updatedAt: new Date(),
      })
      .where(eq(venues.id, venueId))
      .returning();

    // Ensure new owner is in venue_members as 'owner'
    await tx
      .insert(venueMembers)
      .values({
        venueId,
        accountId: targetAccount.id,
        role: "owner",
        title: "Primary Owner",
        isActive: true,
      })
      .onConflictDoUpdate({
        target: [venueMembers.venueId, venueMembers.accountId],
        set: {
          role: "owner",
          isActive: true,
          updatedAt: new Date(),
        },
      });

    // Demote previous owner (if one existed) to 'manager' in venue_members so they retain staff access unless explicitly removed
    if (venue.managerId) {
      await tx
        .insert(venueMembers)
        .values({
          venueId,
          accountId: venue.managerId,
          role: "manager",
          title: "Former Owner / Staff",
          isActive: true,
        })
        .onConflictDoUpdate({
          target: [venueMembers.venueId, venueMembers.accountId],
          set: {
            role: "manager",
            updatedAt: new Date(),
          },
        });
    }

    return updated;
  });

  return updatedVenue;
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
 * Generates an onboarding password-setup link for an existing staff member.
 */
export async function issueStaffInviteToken(
  venueId: string,
  staffAccountId: string,
  callerId: string,
  callerRole?: string
): Promise<{ inviteUrl: string; token: string }> {
  const db = getDb();
  const [venue] = await db.select().from(venues).where(eq(venues.id, venueId)).limit(1);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const access = await checkVenueAccess(venueId, callerId, "owner");
  const opsAllowed = callerRole === "ops_admin" && venue.managementMode !== "self_managed";
  if (!access.authorized && callerRole !== "super_admin" && !opsAllowed) {
    throw new Error("Unauthorized: only venue owners or authorized concierge staff can generate staff invite links");
  }

  const isPrimary = Boolean(venue.managerId) && venue.managerId === staffAccountId;
  const [member] = await db
    .select()
    .from(venueMembers)
    .where(
      and(
        eq(venueMembers.venueId, venueId),
        eq(venueMembers.accountId, staffAccountId),
        eq(venueMembers.isActive, true)
      )
    )
    .limit(1);

  if (!isPrimary && !member) {
    throw new Error("Forbidden: target account is not an active staff member of this venue");
  }

  const targetAccount = await getAccountById(staffAccountId);
  if (!targetAccount || !targetAccount.isActive) {
    throw new Error("Target staff account is inactive or not found");
  }

  if (targetAccount.role === "super_admin" || targetAccount.role === "ops_admin") {
    throw new Error("Forbidden: cannot issue venue staff invite token for platform admin accounts");
  }

  // Invite links only set an initial password. An account that already has a password
  // belongs to someone who can sign in; issuing a set-password token would let the venue
  // owner overwrite it and take over the account (C1).
  if (await hasCredentials(staffAccountId)) {
    await logStaffAuditEvent(callerId, venueId, "venue.staff_invite_refused", staffAccountId, {
      reason: "account_has_credentials",
    });
    throw new Error(
      "Forbidden: this account already has a password. The staff member should sign in with their existing password or use Forgot Password."
    );
  }

  const tokenRecord = await issueOnboardingToken(staffAccountId);
  await logStaffAuditEvent(callerId, venueId, "venue.staff_invite_issued", staffAccountId, {
    expiresAt: tokenRecord.expiresAt.toISOString(),
  });
  return {
    token: tokenRecord.token,
    inviteUrl: `/onboard?token=${tokenRecord.token}`,
  };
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

export interface OnboardPartnerVenueInput {
  venueName: string;
  area: string;
  type: string;
  description?: string;
  contactPhone?: string;
  contactEmail?: string;
  policies?: string;
  managementMode?: VenueManagementMode;
  listingStatus?: VenueListingStatus;
  startingPriceEtb?: number;
  depositType?: VenueDepositType;
  depositValue?: number;
  managerName?: string;
  managerPhone?: string;
  managerTitle?: string;
  callerId: string;
  callerRole?: string;
}

export interface OnboardPartnerVenueResult {
  venue: Venue;
  manager: Account | null;
  onboardingToken?: string;
  inviteUrl?: string;
  workspaceUrl: string;
  isExistingAccount: boolean;
}

const ALLOWED_ONBOARD_MODES = new Set<VenueManagementMode>([
  "concierge_managed",
  "co_managed",
  "self_managed",
]);

const ALLOWED_ONBOARD_STATUSES = new Set<VenueListingStatus>([
  "draft",
  "published",
  "archived",
]);

const ALLOWED_ONBOARD_DEPOSITS = new Set<VenueDepositType>([
  "percentage",
  "fixed",
]);

/**
 * Admin Workflow A & Concierge Onboarding:
 * Super Admin or Ops Admin onboards a new partner venue.
 * - In 'concierge_managed' mode, managerPhone/managerName are optional (venue starts with managerId: null and draft status).
 * - When managerPhone is provided, provisions manager account, registers them in venue_members, and issues an onboarding link.
 */
export async function onboardPartnerVenue(input: OnboardPartnerVenueInput): Promise<OnboardPartnerVenueResult> {
  const {
    venueName,
    area,
    type,
    description,
    contactPhone,
    contactEmail,
    policies,
    managerName = "Lead Venue Manager",
    managerPhone,
    managerTitle = "Director of Banquets & Events",
    callerId,
    callerRole,
  } = input;

  if (callerRole !== "super_admin" && callerRole !== "ops_admin") {
    throw new Error("Unauthorized: only super_admin or ops_admin can onboard partner venues");
  }

  const trimmedManagerPhone = typeof managerPhone === "string" ? managerPhone.trim() : "";
  const mode: VenueManagementMode =
    input.managementMode ?? (trimmedManagerPhone ? "co_managed" : "concierge_managed");

  if (!ALLOWED_ONBOARD_MODES.has(mode)) {
    throw new Error("Invalid venue management mode");
  }

  const startingPriceEtb =
    input.startingPriceEtb !== undefined ? Math.trunc(Number(input.startingPriceEtb)) : 0;
  if (!Number.isFinite(startingPriceEtb) || startingPriceEtb < 0) {
    throw new Error("startingPriceEtb must be a non-negative integer (ETB)");
  }

  const depositType: VenueDepositType = input.depositType ?? "percentage";
  if (!ALLOWED_ONBOARD_DEPOSITS.has(depositType)) {
    throw new Error("Invalid deposit type");
  }

  const depositValue =
    input.depositValue !== undefined ? Math.trunc(Number(input.depositValue)) : 25;
  if (!Number.isFinite(depositValue) || depositValue < 0) {
    throw new Error("depositValue must be a non-negative integer");
  }
  if (depositType === "percentage" && depositValue > 100) {
    throw new Error("Percentage deposit value cannot exceed 100");
  }

  const db = getDb();

  // Branch A: Concierge-managed venue with no hotel manager phone yet
  if (!trimmedManagerPhone) {
    if (mode !== "concierge_managed") {
      throw new Error(
        "Valid manager mobile phone number is required unless onboarding in concierge_managed mode"
      );
    }

    const status: VenueListingStatus = input.listingStatus ?? "draft";
    if (!ALLOWED_ONBOARD_STATUSES.has(status)) {
      throw new Error("Invalid listing status");
    }

    const [createdVenue] = await db
      .insert(venues)
      .values({
        managerId: null,
        name: venueName.trim(),
        area: area.trim(),
        type: type.trim(),
        description: description?.trim() || null,
        contactPhone: contactPhone?.trim() || null,
        contactEmail: contactEmail?.trim() || null,
        policies: policies?.trim() || null,
        amenities: [],
        photos: [],
        managementMode: "concierge_managed",
        listingStatus: status,
        startingPriceEtb,
        depositType,
        depositValue,
      })
      .returning();

    await ensurePartnerCreditWallet("venue", createdVenue.id, true);
    await ensurePartnerOnboardingSubscription("venue", createdVenue.id);

    await logAuditEvent({
      actorId: callerId,
      action: "venue.onboarded_concierge",
      targetType: "venue",
      targetId: createdVenue.id,
      metadata: {
        venueName: createdVenue.name,
        managementMode: "concierge_managed",
        listingStatus: status,
        conciergeAction: true,
        actorRole: callerRole,
      },
    });

    return {
      venue: createdVenue,
      manager: null,
      workspaceUrl: `/manager/venue?venueId=${createdVenue.id}`,
      isExistingAccount: false,
    };
  }

  // Branch B: Partner onboarding with assigned manager phone
  const normalizedPhone = normalizeRequiredMobilePhone(trimmedManagerPhone);
  if (!normalizedPhone) {
    throw new Error("Valid manager mobile phone number is required");
  }

  const status: VenueListingStatus =
    input.listingStatus ?? (mode === "concierge_managed" ? "draft" : "published");
  if (!ALLOWED_ONBOARD_STATUSES.has(status)) {
    throw new Error("Invalid listing status");
  }

  const { manager, createdVenue, isExisting } = await db.transaction(async (tx) => {
    // 1. Find or create the manager's account
    const [existingMgr] = await tx
      .select()
      .from(accounts)
      .where(eq(accounts.phone, normalizedPhone))
      .limit(1);

    if (
      existingMgr &&
      (existingMgr.role === "super_admin" || existingMgr.role === "ops_admin")
    ) {
      throw new Error("Forbidden: platform admin accounts cannot be assigned as venue manager");
    }

    const isExistingAccount = Boolean(existingMgr);
    let mgr = existingMgr;

    if (!mgr) {
      [mgr] = await tx
        .insert(accounts)
        .values({
          name: managerName.trim() || "Venue Manager",
          phone: normalizedPhone,
          role: "venue_manager",
        })
        .returning();
    } else if (mgr.role === "user") {
      [mgr] = await tx
        .update(accounts)
        .set({ role: "venue_manager", updatedAt: new Date() })
        .where(eq(accounts.id, mgr.id))
        .returning();
    }

    // 2. Create the Venue
    const [venue] = await tx
      .insert(venues)
      .values({
        managerId: mgr.id,
        name: venueName.trim(),
        area: area.trim(),
        type: type.trim(),
        description: description?.trim() || null,
        contactPhone: contactPhone?.trim() || normalizedPhone,
        contactEmail: contactEmail?.trim() || null,
        policies: policies?.trim() || null,
        amenities: [],
        photos: [],
        managementMode: mode,
        listingStatus: status,
        startingPriceEtb,
        depositType,
        depositValue,
      })
      .returning();

    // 3. Register as Primary Owner in venue_members
    await tx
      .insert(venueMembers)
      .values({
        venueId: venue.id,
        accountId: mgr.id,
        role: "owner",
        title: managerTitle.trim() || "Primary Owner",
        isActive: true,
      })
      .onConflictDoNothing();

    await ensurePartnerCreditWallet("venue", venue.id, true, tx);
    await ensurePartnerOnboardingSubscription("venue", venue.id, tx);

    return { manager: mgr, createdVenue: venue, isExisting: isExistingAccount };
  });

  // 4. Check if manager has a password set; if not, issue an onboarding token
  const credsExist = await hasCredentials(manager.id);
  let inviteUrl: string | undefined;
  let onboardingToken: string | undefined;

  if (!credsExist) {
    const tokenRecord = await issueOnboardingToken(manager.id);
    onboardingToken = tokenRecord.token;
    inviteUrl = `/onboard?token=${tokenRecord.token}`;
  }

  await logAuditEvent({
    actorId: callerId,
    action: "venue.onboarded_partner",
    targetType: "venue",
    targetId: createdVenue.id,
    metadata: {
      venueName: createdVenue.name,
      managerId: manager.id,
      managementMode: mode,
      listingStatus: status,
      conciergeAction: true,
      actorRole: callerRole,
    },
  });

  return {
    venue: createdVenue,
    manager,
    onboardingToken,
    inviteUrl,
    workspaceUrl: `/manager/venue?venueId=${createdVenue.id}`,
    isExistingAccount: isExisting,
  };
}

