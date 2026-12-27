import { eq } from "drizzle-orm";
import { issueOnboardingToken } from "@/lib/auth/tokens";
import { getDb } from "@/lib/db/client";
import {
  accounts,
  venueMembers,
  venues,
  type Account,
  type Venue,
  type VenueDepositType,
  type VenueListingStatus,
  type VenueManagementMode,
} from "@/lib/db/schema";
import { normalizeRequiredMobilePhone } from "@/lib/phone";
import { hasCredentials } from "@/lib/services/account-service";
import { logAuditEvent } from "@/lib/services/audit-service";
import { ensurePartnerCreditWallet } from "@/lib/services/credit-service";
import { ensurePartnerOnboardingSubscription } from "@/lib/services/subscription-guard";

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
export async function onboardPartnerVenue(
  input: OnboardPartnerVenueInput
): Promise<OnboardPartnerVenueResult> {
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
