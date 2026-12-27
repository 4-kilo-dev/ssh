import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../../../db/client";
import {
  accounts,
  paymentTransactions,
  vendors,
  venues,
  type PaymentTransaction,
} from "../../../db/schema";
import { publishDataChanged } from "../../../realtime/notify";
import { logAuditEvent } from "../../audit-service";
import { createNotification } from "../../notification-service";
import { listVenuesForAccount } from "../../venue-staff-service";

export async function disputePaymentTransaction(input: {
  paymentId: string;
  callerId: string;
  reason: string;
}): Promise<PaymentTransaction> {
  const db = getDb();
  const [payment] = await db
    .select()
    .from(paymentTransactions)
    .where(eq(paymentTransactions.id, input.paymentId))
    .limit(1);

  if (!payment) {
    throw new Error("Payment transaction not found");
  }
  if (payment.payerAccountId !== input.callerId) {
    throw new Error("Forbidden: only the customer who submitted this payment can dispute it");
  }
  if (payment.status !== "pending_verification" && payment.status !== "rejected") {
    throw new Error(`Cannot dispute a payment in '${payment.status}' status`);
  }

  const reason = input.reason?.trim();
  if (!reason) {
    throw new Error("A dispute explanation is required");
  }

  const now = new Date();
  const [updated] = await db
    .update(paymentTransactions)
    .set({
      disputedAt: now,
      disputeReason: reason,
      updatedAt: now,
    })
    .where(eq(paymentTransactions.id, payment.id))
    .returning();

  await logAuditEvent({
    actorId: input.callerId,
    action: "payment.disputed",
    targetType: "payment_transaction",
    targetId: payment.id,
    metadata: { reason, amountEtb: payment.amountEtb, referenceCode: payment.referenceCode },
  });

  const opsUsers = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(inArray(accounts.role, ["ops_admin", "super_admin"]));

  for (const ops of opsUsers) {
    await createNotification({
      accountId: ops.id,
      kind: "payment",
      title: "Customer Payment Dispute Escalated",
      body: `Ref ${payment.referenceCode} (ETB ${payment.amountEtb.toLocaleString()}) disputed: ${reason}`,
      href: "/admin?tab=settlements",
    });
  }

  publishDataChanged({
    domains: ["payments", "notifications", "admin"],
    venueId:
      payment.venueId ?? (payment.partnerType === "venue" ? payment.partnerId ?? undefined : undefined),
    vendorId: payment.partnerType === "vendor" ? payment.partnerId ?? undefined : undefined,
    recipientAccountIds: payment.payerAccountId ? [payment.payerAccountId] : undefined,
    includeAdmins: true,
  }).catch(() => {});

  return updated;
}

export async function listPaymentsForCaller(
  callerId: string,
  filters?: { status?: string; purpose?: string; venueId?: string; escalatedOnly?: boolean }
) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller) {
    throw new Error("Caller account not found");
  }

  const conditions = [];
  if (filters?.status) {
    conditions.push(eq(paymentTransactions.status, filters.status as any));
  }
  if (filters?.purpose) {
    conditions.push(eq(paymentTransactions.purpose, filters.purpose as any));
  }
  if (filters?.venueId) {
    conditions.push(eq(paymentTransactions.venueId, filters.venueId));
  }

  const nowMs = Date.now();
  let rows: PaymentTransaction[];

  if (caller.role === "super_admin") {
    rows = await db
      .select()
      .from(paymentTransactions)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(200);
  } else if (caller.role === "ops_admin") {
    const conciergeVenues = await db
      .select({ id: venues.id })
      .from(venues)
      .where(eq(venues.managementMode, "concierge_managed"));
    const conciergeIds = new Set(conciergeVenues.map((v) => v.id));

    const allRows = await db
      .select()
      .from(paymentTransactions)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(200);

    rows = allRows.filter((r) => {
      const isEscalated =
        Boolean(r.disputedAt) ||
        (r.status === "pending_verification" &&
          r.verificationDueAt !== null &&
          r.verificationDueAt.getTime() <= nowMs);
      return (
        r.collector === "platform" ||
        r.payerAccountId === callerId ||
        isEscalated ||
        (r.venueId && conciergeIds.has(r.venueId))
      );
    });
  } else if (caller.role === "venue_manager") {
    const managed = await listVenuesForAccount(callerId);
    const managedIds = new Set(managed.map((v) => v.id));
    const allRows = await db
      .select()
      .from(paymentTransactions)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(200);
    rows = allRows.filter(
      (r) => r.payerAccountId === callerId || (r.venueId && managedIds.has(r.venueId))
    );
  } else if (caller.role === "vendor") {
    const ownedVendors = await db
      .select({ id: vendors.id })
      .from(vendors)
      .where(eq(vendors.ownerId, callerId));
    const vendorIds = new Set(ownedVendors.map((v) => v.id));
    const allRows = await db
      .select()
      .from(paymentTransactions)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(200);
    rows = allRows.filter(
      (r) =>
        r.payerAccountId === callerId ||
        (r.partnerType === "vendor" && r.partnerId && vendorIds.has(r.partnerId))
    );
  } else {
    rows = await db
      .select()
      .from(paymentTransactions)
      .where(and(eq(paymentTransactions.payerAccountId, callerId), ...conditions))
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(200);
  }

  if (filters?.escalatedOnly) {
    rows = rows.filter(
      (r) =>
        Boolean(r.disputedAt) ||
        (r.status === "pending_verification" &&
          r.verificationDueAt !== null &&
          r.verificationDueAt.getTime() <= nowMs)
    );
  }

  if (rows.length === 0) return [];

  const venueIds = [...new Set(rows.map((r) => r.venueId).filter((x): x is string => Boolean(x)))];
  const vendorIds = [
    ...new Set(
      rows
        .filter((r) => r.partnerType === "vendor" && r.partnerId)
        .map((r) => r.partnerId as string)
    ),
  ];
  const payerIds = [
    ...new Set(rows.map((r) => r.payerAccountId).filter((x): x is string => Boolean(x))),
  ];

  const [venueRows, vendorRows, payerRows] = await Promise.all([
    venueIds.length
      ? db.select({ id: venues.id, name: venues.name }).from(venues).where(inArray(venues.id, venueIds))
      : Promise.resolve([]),
    vendorIds.length
      ? db.select({ id: vendors.id, name: vendors.name }).from(vendors).where(inArray(vendors.id, vendorIds))
      : Promise.resolve([]),
    payerIds.length
      ? db
          .select({ id: accounts.id, name: accounts.name, phone: accounts.phone })
          .from(accounts)
          .where(inArray(accounts.id, payerIds))
      : Promise.resolve([]),
  ]);

  const venueMap = new Map(venueRows.map((v) => [v.id, v.name]));
  const vendorMap = new Map(vendorRows.map((v) => [v.id, v.name]));
  const payerMap = new Map(payerRows.map((p) => [p.id, p]));

  return rows.map((r) => {
    const isOverdue =
      r.status === "pending_verification" &&
      r.verificationDueAt !== null &&
      r.verificationDueAt.getTime() <= nowMs;
    const isEscalated = Boolean(r.disputedAt) || isOverdue;
    const partnerName =
      r.venueId
        ? venueMap.get(r.venueId) ?? null
        : r.partnerType === "vendor" && r.partnerId
        ? vendorMap.get(r.partnerId) ?? null
        : null;
    return {
      ...r,
      venueName: r.venueId ? venueMap.get(r.venueId) ?? null : null,
      partnerName,
      payerName: r.payerAccountId ? payerMap.get(r.payerAccountId)?.name ?? null : null,
      payerPhone: r.payerAccountId ? payerMap.get(r.payerAccountId)?.phone ?? null : null,
      isOverdue,
      isEscalated,
    };
  });
}
