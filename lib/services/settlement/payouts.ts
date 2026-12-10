import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  commissionLedger,
  venuePayoutAccounts,
  venuePayouts,
  venues,
  type VenuePayout,
  type VenuePayoutStatus,
} from "../../db/schema";
import { checkVenueAccess, isPlatformOpsRole } from "../venue-staff-service";
import { logAuditEvent } from "../audit-service";
import { publishDataChanged } from "../../realtime/notify";
import { notifyVenueStaff } from "@/lib/telegram-bot";
import { getBaseAppUrl } from "./helpers";
import { resolveVenueSettlementConfig } from "./commission";

export async function listVenuePayoutsForAdmin(
  callerId: string,
  filters?: { status?: string; venueId?: string }
) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: Operations or Super Admin access required");
  }

  const conditions = [];
  if (filters?.status) {
    conditions.push(eq(venuePayouts.status, filters.status as VenuePayoutStatus));
  }
  if (filters?.venueId) {
    conditions.push(eq(venuePayouts.venueId, filters.venueId));
  }

  const rows = await db
    .select()
    .from(venuePayouts)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(venuePayouts.createdAt))
    .limit(200);

  if (rows.length === 0) return [];

  const venueIds = [...new Set(rows.map((r) => r.venueId))];
  const acctIds = [
    ...new Set(rows.map((r) => r.payoutAccountId).filter((x): x is string => Boolean(x))),
  ];

  const [venueRows, payoutAcctRows] = await Promise.all([
    db.select({ id: venues.id, name: venues.name }).from(venues).where(inArray(venues.id, venueIds)),
    acctIds.length
      ? db
          .select()
          .from(venuePayoutAccounts)
          .where(inArray(venuePayoutAccounts.id, acctIds))
      : Promise.resolve([]),
  ]);

  const venueMap = new Map(venueRows.map((v) => [v.id, v.name]));
  const acctMap = new Map(payoutAcctRows.map((a) => [a.id, a]));

  return rows.map((p) => ({
    ...p,
    venueName: venueMap.get(p.venueId) ?? "Venue",
    destinationAccount: p.payoutAccountId ? acctMap.get(p.payoutAccountId) ?? null : null,
  }));
}

export async function listPayoutsAndLedgerForVenue(venueId: string, callerId: string) {
  const access = await checkVenueAccess(venueId, callerId, "manager");
  if (!access.authorized) {
    throw new Error("Forbidden: venue manager or concierge access required");
  }

  const db = getDb();
  const [payouts, ledger, config] = await Promise.all([
    db
      .select()
      .from(venuePayouts)
      .where(eq(venuePayouts.venueId, venueId))
      .orderBy(desc(venuePayouts.createdAt)),
    db
      .select()
      .from(commissionLedger)
      .where(eq(commissionLedger.venueId, venueId))
      .orderBy(desc(commissionLedger.createdAt)),
    resolveVenueSettlementConfig(venueId),
  ]);

  return {
    config,
    payouts,
    commissionLedger: ledger,
  };
}

export interface DisburseVenuePayoutInput {
  payoutId: string;
  callerId: string;
  status: "processing" | "paid" | "cancelled";
  transferProvider?: string;
  transferReference?: string;
  notes?: string;
}

export async function disburseVenuePayout(
  input: DisburseVenuePayoutInput
): Promise<VenuePayout> {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: Operations or Super Admin access required");
  }

  if ((input.status === "paid" || input.status === "cancelled") && caller.role !== "super_admin") {
    throw new Error("Unauthorized: only super_admin can mark a venue payout as paid or cancelled");
  }

  const [existing] = await db
    .select()
    .from(venuePayouts)
    .where(eq(venuePayouts.id, input.payoutId))
    .limit(1);
  if (!existing) {
    throw new Error("Venue payout not found");
  }

  if (existing.status === "paid" || existing.status === "settled_at_gateway" || existing.status === "cancelled") {
    throw new Error(`Venue payout is already finalized (${existing.status})`);
  }

  if (input.status === "paid" && !input.transferReference?.trim()) {
    throw new Error("transferReference (CBE FT or Telebirr receipt) is required to mark payout paid");
  }

  const now = new Date();
  const [updated] = await db
    .update(venuePayouts)
    .set({
      status: input.status,
      transferProvider: input.transferProvider?.trim() || existing.transferProvider,
      transferReference: input.transferReference?.trim() || existing.transferReference,
      notes: input.notes !== undefined ? input.notes.trim() || null : existing.notes,
      disbursedById: input.status === "paid" ? input.callerId : existing.disbursedById,
      disbursedAt: input.status === "paid" ? now : existing.disbursedAt,
      updatedAt: now,
    })
    .where(eq(venuePayouts.id, existing.id))
    .returning();

  await logAuditEvent({
    actorId: input.callerId,
    action: `payout.${input.status}`,
    targetType: "venue_payout",
    targetId: updated.id,
    metadata: {
      venueId: updated.venueId,
      netPayoutEtb: updated.netPayoutEtb,
      transferProvider: updated.transferProvider,
      transferReference: updated.transferReference,
    },
  });

  if (input.status === "paid") {
    notifyVenueStaff(updated.venueId, {
      title: "Payout Routed to Your Account",
      body: `ETB ${updated.netPayoutEtb.toLocaleString()} (Ref: ${updated.transferReference}) has been transferred for booking settlement.`,
      actionText: "View Payouts",
      actionUrl: `${getBaseAppUrl()}/manager/venue?venueId=${updated.venueId}`,
    }).catch(() => {});
  }

  publishDataChanged({
    domains: ["payments", "admin", "notifications"],
    venueId: updated.venueId,
    includeAdmins: true,
  }).catch(() => {});

  return updated;
}
