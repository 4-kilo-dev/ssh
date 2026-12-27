import { and, desc, eq } from "drizzle-orm";
import { issueOnboardingToken } from "@/lib/auth/tokens";
import { getDb } from "@/lib/db/client";
import {
  accounts,
  venueMembers,
  venues,
  type Venue,
  type VenueMember,
  type VenueMemberRole,
} from "@/lib/db/schema";
import { normalizeEthiopianPhone, normalizeRequiredMobilePhone } from "@/lib/phone";
import {
  createAccount,
  getAccountById,
  getAccountByPhone,
  hasCredentials,
} from "@/lib/services/account-service";
import { assertPartnerSubscriptionUnlocked } from "@/lib/services/subscription-guard";
import { checkVenueAccess, logStaffAuditEvent } from "./access";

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
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    newOwnerPhoneOrId.trim()
  );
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
