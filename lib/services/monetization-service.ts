/**
 * Monetization Service — Phase C
 *
 * Manages:
 * 1. Annual Partner Subscriptions (venues & vendors) with public suspension filtering.
 * 2. Periodic Fee Statements (`direct_to_venue` commission billing & vendor lead/platform fees).
 * 3. Venue Verification & Paid/Admin-Approved Boosts.
 */

import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb } from "../db/client";
import {
  accounts,
  commissionLedger,
  feeStatements,
  subscriptions,
  vendors,
  venues,
  type FeeStatementRow,
  type FeeStatementStatus,
  type PartnerType,
  type Subscription,
  type SubscriptionStatus,
  type VendorBoostStatus,
  type Venue,
} from "../db/schema";
import { getPlatformSettings } from "./settlement-service";
import { getEffectivePartnerSubscription } from "./subscription-guard";
import { isPlatformOpsRole, listVenuesForAccount } from "./venue-staff-service";
import { logAuditEvent } from "./audit-service";
import { createNotification } from "./notification-service";

const ALLOWED_SUBSCRIPTION_STATUSES = new Set<SubscriptionStatus>([
  "onboarding_grace",
  "active",
  "past_due",
  "suspended",
]);

const ALLOWED_FEE_STATEMENT_STATUSES = new Set<FeeStatementStatus>([
  "open",
  "paid",
  "overdue",
  "waived",
]);

// ============================================================================
// 1. Annual Subscriptions
// ============================================================================

export async function getPartnerSubscription(
  partnerType: PartnerType,
  partnerId: string
): Promise<Subscription | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.partnerType, partnerType), eq(subscriptions.partnerId, partnerId)))
    .limit(1);
  return row ?? null;
}

export async function listSubscriptionsForCaller(callerId: string) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller) {
    throw new Error("Caller account not found");
  }

  const settings = await getPlatformSettings();
  let rows: Subscription[];

  if (isPlatformOpsRole(caller.role)) {
    rows = await db
      .select()
      .from(subscriptions)
      .orderBy(desc(subscriptions.updatedAt));
  } else if (caller.role === "venue_manager") {
    const managed = await listVenuesForAccount(callerId);
    const ids = managed.map((v) => v.id);
    if (ids.length === 0) return { subscriptions: [], settings };
    rows = await db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.partnerType, "venue"), inArray(subscriptions.partnerId, ids)))
      .orderBy(desc(subscriptions.updatedAt));
  } else if (caller.role === "vendor") {
    const owned = await db
      .select({ id: vendors.id })
      .from(vendors)
      .where(eq(vendors.ownerId, callerId));
    const ids = owned.map((v) => v.id);
    if (ids.length === 0) return { subscriptions: [], settings };
    rows = await db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.partnerType, "vendor"), inArray(subscriptions.partnerId, ids)))
      .orderBy(desc(subscriptions.updatedAt));
  } else {
    return { subscriptions: [], settings };
  }

  const venueIds = rows.filter((r) => r.partnerType === "venue").map((r) => r.partnerId);
  const vendorIds = rows.filter((r) => r.partnerType === "vendor").map((r) => r.partnerId);

  const [venueRows, vendorRows] = await Promise.all([
    venueIds.length
      ? db.select({ id: venues.id, name: venues.name }).from(venues).where(inArray(venues.id, venueIds))
      : Promise.resolve([]),
    vendorIds.length
      ? db.select({ id: vendors.id, name: vendors.name }).from(vendors).where(inArray(vendors.id, vendorIds))
      : Promise.resolve([]),
  ]);

  const venueMap = new Map(venueRows.map((v) => [v.id, v.name]));
  const vendorMap = new Map(vendorRows.map((v) => [v.id, v.name]));

  const enriched = await Promise.all(
    rows.map(async (r) => {
      const effective = await getEffectivePartnerSubscription(r.partnerType, r.partnerId);
      return {
        ...r,
        effectiveStatus: effective.effectiveStatus,
        isLocked: effective.isLocked,
        partnerName:
          r.partnerType === "venue"
            ? venueMap.get(r.partnerId) ?? "Venue"
            : vendorMap.get(r.partnerId) ?? "Vendor",
      };
    })
  );

  return {
    subscriptions: enriched,
    settings,
  };
}

export interface UpsertSubscriptionInput {
  callerId: string;
  partnerType: PartnerType;
  partnerId: string;
  status: SubscriptionStatus;
  annualFeeEtb?: number;
  periodDays?: number;
  notes?: string;
}

export async function upsertPartnerSubscriptionByAdmin(
  input: UpsertSubscriptionInput
): Promise<Subscription> {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: Operations or Super Admin access required");
  }

  if (!ALLOWED_SUBSCRIPTION_STATUSES.has(input.status)) {
    throw new Error("Invalid subscription status");
  }

  if (caller.role !== "super_admin" && (input.status === "suspended" || input.status === "active")) {
    throw new Error(
      "Unauthorized: only super_admin can suspend partners or manually activate subscriptions without verified payment"
    );
  }

  if (input.partnerType === "venue") {
    const [v] = await db.select({ id: venues.id }).from(venues).where(eq(venues.id, input.partnerId)).limit(1);
    if (!v) throw new Error("Venue not found");
  } else {
    const [v] = await db.select({ id: vendors.id }).from(vendors).where(eq(vendors.id, input.partnerId)).limit(1);
    if (!v) throw new Error("Vendor not found");
  }

  const settings = await getPlatformSettings();
  const defaultFee =
    input.partnerType === "venue"
      ? settings.annualVenueSubscriptionEtb
      : settings.annualVendorSubscriptionEtb;
  const annualFeeEtb =
    input.annualFeeEtb !== undefined
      ? Math.max(0, Math.trunc(input.annualFeeEtb))
      : defaultFee;
  const periodDays = input.periodDays && input.periodDays > 0 ? Math.trunc(input.periodDays) : 365;
  const now = new Date();
  const periodEnd = new Date(now.getTime() + periodDays * 24 * 3600 * 1000);

  const [existing] = await db
    .select()
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.partnerType, input.partnerType),
        eq(subscriptions.partnerId, input.partnerId)
      )
    )
    .limit(1);

  let result: Subscription;
  if (existing) {
    const [updated] = await db
      .update(subscriptions)
      .set({
        status: input.status,
        annualFeeEtb,
        currentPeriodStart: now,
        currentPeriodEnd: input.periodDays ? periodEnd : existing.currentPeriodEnd,
        notes: input.notes !== undefined ? input.notes.trim() || null : existing.notes,
        updatedAt: now,
      })
      .where(eq(subscriptions.id, existing.id))
      .returning();
    result = updated;
  } else {
    const [created] = await db
      .insert(subscriptions)
      .values({
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        status: input.status,
        annualFeeEtb,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        notes: input.notes?.trim() || null,
      })
      .returning();
    result = created;
  }

  await logAuditEvent({
    actorId: input.callerId,
    action: "subscription.updated",
    targetType: "subscription",
    targetId: result.id,
    metadata: {
      partnerType: result.partnerType,
      partnerId: result.partnerId,
      status: result.status,
      annualFeeEtb: result.annualFeeEtb,
    },
  });

  return result;
}

// ============================================================================
// 2. Fee Statements (direct_to_venue commission invoicing & vendor billing)
// ============================================================================

export async function generateVenueFeeStatement(input: {
  callerId: string;
  venueId: string;
  periodStart?: Date;
  periodEnd?: Date;
  notes?: string;
}): Promise<FeeStatementRow> {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: Operations or Super Admin access required");
  }

  const [venue] = await db.select().from(venues).where(eq(venues.id, input.venueId)).limit(1);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const now = new Date();
  const statement = await db.transaction(async (tx) => {
    const conds = [
      eq(commissionLedger.venueId, input.venueId),
      eq(commissionLedger.collectionMethod, "invoiced_to_venue"),
      eq(commissionLedger.status, "unbilled"),
    ];
    if (input.periodStart) {
      conds.push(gte(commissionLedger.createdAt, input.periodStart));
    }
    if (input.periodEnd) {
      conds.push(lte(commissionLedger.createdAt, input.periodEnd));
    }

    const unbilledRows = await tx
      .select()
      .from(commissionLedger)
      .where(and(...conds));

    if (unbilledRows.length === 0) {
      throw new Error("No unbilled direct-to-venue commissions found for this venue");
    }

    const totalAmountEtb = unbilledRows.reduce((sum, r) => sum + r.commissionEtb, 0);
    if (totalAmountEtb <= 0) {
      throw new Error("Total unbilled commission must be greater than zero");
    }

    const minDate = unbilledRows.reduce(
      (min, r) => (r.createdAt < min ? r.createdAt : min),
      unbilledRows[0].createdAt
    );
    const maxDate = unbilledRows.reduce(
      (max, r) => (r.createdAt > max ? r.createdAt : max),
      unbilledRows[0].createdAt
    );

    const [created] = await tx
      .insert(feeStatements)
      .values({
        partnerType: "venue",
        partnerId: input.venueId,
        periodStart: input.periodStart ?? minDate,
        periodEnd: input.periodEnd ?? maxDate,
        totalAmountEtb,
        paidAmountEtb: 0,
        status: "open",
        notes: input.notes?.trim() || `${unbilledRows.length} booking commission(s) invoiced`,
      })
      .returning();

    await tx
      .update(commissionLedger)
      .set({
        status: "invoiced",
        statementId: created.id,
        updatedAt: now,
      })
      .where(inArray(commissionLedger.id, unbilledRows.map((r) => r.id)));

    return created;
  });

  await logAuditEvent({
    actorId: input.callerId,
    action: "fee_statement.generated",
    targetType: "fee_statement",
    targetId: statement.id,
    metadata: {
      partnerType: "venue",
      partnerId: input.venueId,
      totalAmountEtb: statement.totalAmountEtb,
    },
  });

  return statement;
}

export async function createManualFeeStatement(input: {
  callerId: string;
  partnerType: PartnerType;
  partnerId: string;
  totalAmountEtb: number;
  periodStart: Date;
  periodEnd: Date;
  notes?: string;
}): Promise<FeeStatementRow> {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: Operations or Super Admin access required");
  }

  if (!Number.isInteger(input.totalAmountEtb) || input.totalAmountEtb <= 0) {
    throw new Error("totalAmountEtb must be a positive whole-Birr integer");
  }

  if (input.partnerType === "venue") {
    const [v] = await db
      .select({ id: venues.id, managerId: venues.managerId, name: venues.name })
      .from(venues)
      .where(eq(venues.id, input.partnerId))
      .limit(1);
    if (!v) throw new Error("Venue not found");
  } else {
    const [v] = await db
      .select({ id: vendors.id, ownerId: vendors.ownerId, name: vendors.name })
      .from(vendors)
      .where(eq(vendors.id, input.partnerId))
      .limit(1);
    if (!v) throw new Error("Vendor not found");
  }

  const [created] = await db
    .insert(feeStatements)
    .values({
      partnerType: input.partnerType,
      partnerId: input.partnerId,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      totalAmountEtb: input.totalAmountEtb,
      paidAmountEtb: 0,
      status: "open",
      notes: input.notes?.trim() || null,
    })
    .returning();

  await logAuditEvent({
    actorId: input.callerId,
    action: "fee_statement.created",
    targetType: "fee_statement",
    targetId: created.id,
    metadata: {
      partnerType: input.partnerType,
      partnerId: input.partnerId,
      totalAmountEtb: input.totalAmountEtb,
    },
  });

  if (input.partnerType === "vendor") {
    const [v] = await db
      .select({ ownerId: vendors.ownerId, name: vendors.name })
      .from(vendors)
      .where(eq(vendors.id, input.partnerId))
      .limit(1);
    if (v?.ownerId) {
      await createNotification({
        accountId: v.ownerId,
        kind: "payment",
        title: "New fee statement issued",
        body: `ETB ${input.totalAmountEtb.toLocaleString()} statement created for ${v.name}.`,
        href: `/vendor/fee-statements/${created.id}`,
      });
    }
  } else {
    const [v] = await db
      .select({ managerId: venues.managerId, name: venues.name })
      .from(venues)
      .where(eq(venues.id, input.partnerId))
      .limit(1);
    if (v?.managerId) {
      await createNotification({
        accountId: v.managerId,
        kind: "payment",
        title: "New fee statement issued",
        body: `ETB ${input.totalAmountEtb.toLocaleString()} statement created for ${v.name}.`,
        href: `/manager/venue?venueId=${input.partnerId}`,
      });
    }
  }

  return created;
}

export async function updateFeeStatementByAdmin(input: {
  callerId: string;
  statementId: string;
  status: FeeStatementStatus;
  notes?: string;
}): Promise<FeeStatementRow> {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: Operations or Super Admin access required");
  }

  if (!ALLOWED_FEE_STATEMENT_STATUSES.has(input.status)) {
    throw new Error("Invalid fee statement status");
  }

  if ((input.status === "waived" || input.status === "paid") && caller.role !== "super_admin") {
    throw new Error("Unauthorized: only super_admin can waive or manually mark a fee statement paid");
  }

  const [existing] = await db
    .select()
    .from(feeStatements)
    .where(eq(feeStatements.id, input.statementId))
    .limit(1);
  if (!existing) {
    throw new Error("Fee statement not found");
  }

  const now = new Date();
  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(feeStatements)
      .set({
        status: input.status,
        paidAmountEtb: input.status === "paid" ? existing.totalAmountEtb : existing.paidAmountEtb,
        notes: input.notes !== undefined ? input.notes.trim() || null : existing.notes,
        updatedAt: now,
      })
      .where(eq(feeStatements.id, existing.id))
      .returning();

    if (input.status === "waived" || input.status === "paid") {
      await tx
        .update(commissionLedger)
        .set({
          status: input.status === "waived" ? "waived" : "settled",
          updatedAt: now,
        })
        .where(eq(commissionLedger.statementId, existing.id));
    }

    return row;
  });

  await logAuditEvent({
    actorId: input.callerId,
    action: `fee_statement.${input.status}`,
    targetType: "fee_statement",
    targetId: updated.id,
    metadata: {
      partnerType: updated.partnerType,
      partnerId: updated.partnerId,
      totalAmountEtb: updated.totalAmountEtb,
    },
  });

  return updated;
}

export async function listFeeStatementsForCaller(callerId: string) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller) {
    throw new Error("Caller account not found");
  }

  let rows: FeeStatementRow[];
  if (isPlatformOpsRole(caller.role)) {
    rows = await db
      .select()
      .from(feeStatements)
      .orderBy(desc(feeStatements.createdAt))
      .limit(200);
  } else if (caller.role === "venue_manager") {
    const managed = await listVenuesForAccount(callerId);
    const ids = managed.map((v) => v.id);
    if (ids.length === 0) return [];
    rows = await db
      .select()
      .from(feeStatements)
      .where(and(eq(feeStatements.partnerType, "venue"), inArray(feeStatements.partnerId, ids)))
      .orderBy(desc(feeStatements.createdAt))
      .limit(200);
  } else if (caller.role === "vendor") {
    const owned = await db
      .select({ id: vendors.id })
      .from(vendors)
      .where(eq(vendors.ownerId, callerId));
    const ids = owned.map((v) => v.id);
    if (ids.length === 0) return [];
    rows = await db
      .select()
      .from(feeStatements)
      .where(and(eq(feeStatements.partnerType, "vendor"), inArray(feeStatements.partnerId, ids)))
      .orderBy(desc(feeStatements.createdAt))
      .limit(200);
  } else {
    return [];
  }

  const venueIds = rows.filter((r) => r.partnerType === "venue").map((r) => r.partnerId);
  const vendorIds = rows.filter((r) => r.partnerType === "vendor").map((r) => r.partnerId);

  const [venueRows, vendorRows] = await Promise.all([
    venueIds.length
      ? db.select({ id: venues.id, name: venues.name }).from(venues).where(inArray(venues.id, venueIds))
      : Promise.resolve([]),
    vendorIds.length
      ? db.select({ id: vendors.id, name: vendors.name }).from(vendors).where(inArray(vendors.id, vendorIds))
      : Promise.resolve([]),
  ]);

  const venueMap = new Map(venueRows.map((v) => [v.id, v.name]));
  const vendorMap = new Map(vendorRows.map((v) => [v.id, v.name]));

  return rows.map((r) => ({
    ...r,
    partnerName:
      r.partnerType === "venue"
        ? venueMap.get(r.partnerId) ?? "Venue"
        : vendorMap.get(r.partnerId) ?? "Vendor",
  }));
}

// ============================================================================
// 3. Venue Verification & Admin Boost Controls
// ============================================================================

export async function setVenueVerification(input: {
  venueId: string;
  callerId: string;
  verified: boolean;
}): Promise<Venue> {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller || caller.role !== "super_admin") {
    throw new Error("Unauthorized: super_admin required to change venue verification badge");
  }

  const [venue] = await db.select().from(venues).where(eq(venues.id, input.venueId)).limit(1);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const [updated] = await db
    .update(venues)
    .set({
      verified: input.verified,
      updatedAt: new Date(),
    })
    .where(eq(venues.id, input.venueId))
    .returning();

  await logAuditEvent({
    actorId: input.callerId,
    action: "venue.verified_updated",
    targetType: "venue",
    targetId: input.venueId,
    metadata: { verified: input.verified },
  });

  return updated;
}

export async function setVenueBoostByAdmin(input: {
  venueId: string;
  callerId: string;
  boostStatus: VendorBoostStatus;
  boostScore?: number;
  durationDays?: number | null;
}): Promise<Venue> {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller || caller.role !== "super_admin") {
    throw new Error("Unauthorized: super_admin required to manage venue boost placements");
  }

  const [venue] = await db.select().from(venues).where(eq(venues.id, input.venueId)).limit(1);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const now = new Date();
  const newBoostScore =
    input.boostScore !== undefined
      ? Math.max(0, Math.trunc(input.boostScore))
      : input.boostStatus === "boosted"
      ? 50
      : 0;
  const boostExpiresAt =
    input.boostStatus === "boosted"
      ? input.durationDays && input.durationDays > 0
        ? new Date(now.getTime() + input.durationDays * 24 * 3600 * 1000)
        : null
      : null;

  const [updated] = await db
    .update(venues)
    .set({
      boostStatus: input.boostStatus,
      boostScore: newBoostScore,
      boostExpiresAt,
      updatedAt: now,
    })
    .where(eq(venues.id, input.venueId))
    .returning();

  await logAuditEvent({
    actorId: input.callerId,
    action: "venue.boost_updated",
    targetType: "venue",
    targetId: input.venueId,
    metadata: {
      boostStatus: updated.boostStatus,
      boostScore: updated.boostScore,
      boostExpiresAt: updated.boostExpiresAt?.toISOString() ?? null,
    },
  });

  return updated;
}
