import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  partnerCreditLedger,
  partnerCreditWallets,
  subscriptions,
  vendors,
  venues,
  type PartnerCreditWallet,
  type PartnerType,
} from "../../db/schema";
import { logAuditEvent } from "../audit-service";
import { isPlatformOpsRole, listVenuesForAccount } from "../venue-staff-service";
import { dispatchCreditAlertNotifications } from "./alerts";
import { loadSettings, resolvePartnerMonetizationConfig } from "./monetization-config";
import { ensurePartnerCreditWallet } from "./wallet-ledger";

export async function getCreditWalletAndLedgerForPartner(
  partnerType: PartnerType,
  partnerId: string,
  callerId: string
) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller) throw new Error("Caller account not found");

  if (!isPlatformOpsRole(caller.role)) {
    if (partnerType === "venue") {
      const managed = await listVenuesForAccount(callerId);
      if (!managed.some((v) => v.id === partnerId)) {
        throw new Error("Forbidden: not authorized to view this venue's credit wallet");
      }
    } else {
      const [v] = await db.select().from(vendors).where(eq(vendors.id, partnerId)).limit(1);
      if (!v || v.ownerId !== callerId) {
        throw new Error("Forbidden: not authorized to view this vendor's credit wallet");
      }
    }
  }

  const wallet = await ensurePartnerCreditWallet(partnerType, partnerId, false);
  const config = await resolvePartnerMonetizationConfig(partnerType, partnerId);
  const ledger = await db
    .select()
    .from(partnerCreditLedger)
    .where(eq(partnerCreditLedger.walletId, wallet.id))
    .orderBy(desc(partnerCreditLedger.createdAt))
    .limit(100);

  const minRequiredTopupEtb = wallet.isCreditListed
    ? config.settings.minCreditTopupEtb
    : Math.max(
        config.settings.minCreditTopupEtb,
        config.settings.relistingFloorEtb - wallet.balanceEtb
      );

  return {
    wallet,
    ledger,
    config: {
      commissionType: config.commissionType,
      commissionValue: config.commissionValue,
      minPriceFloorPct: config.minPriceFloorPct,
      relistingFloorEtb: config.settings.relistingFloorEtb,
      lowCreditThresholdEtb: config.settings.lowCreditThresholdEtb,
      minCreditTopupEtb: config.settings.minCreditTopupEtb,
      minRequiredTopupEtb,
    },
  };
}

export async function listCreditsForCaller(callerId: string) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller) throw new Error("Caller account not found");

  const settings = await loadSettings(db);
  let wallets: PartnerCreditWallet[] = [];

  if (isPlatformOpsRole(caller.role)) {
    wallets = await db
      .select()
      .from(partnerCreditWallets)
      .orderBy(asc(partnerCreditWallets.isCreditListed), asc(partnerCreditWallets.balanceEtb));
  } else if (caller.role === "venue_manager") {
    const managed = await listVenuesForAccount(callerId);
    const ids = managed.map((v) => v.id);
    if (ids.length > 0) {
      wallets = await db
        .select()
        .from(partnerCreditWallets)
        .where(
          and(
            eq(partnerCreditWallets.partnerType, "venue"),
            inArray(partnerCreditWallets.partnerId, ids)
          )
        );
    }
  } else if (caller.role === "vendor") {
    const owned = await db
      .select({ id: vendors.id })
      .from(vendors)
      .where(eq(vendors.ownerId, callerId));
    const ids = owned.map((v) => v.id);
    if (ids.length > 0) {
      wallets = await db
        .select()
        .from(partnerCreditWallets)
        .where(
          and(
            eq(partnerCreditWallets.partnerType, "vendor"),
            inArray(partnerCreditWallets.partnerId, ids)
          )
        );
    }
  }

  if (wallets.length === 0) {
    return { wallets: [], ledger: [], settings };
  }

  const venueIds = wallets.filter((w) => w.partnerType === "venue").map((w) => w.partnerId);
  const vendorIds = wallets.filter((w) => w.partnerType === "vendor").map((w) => w.partnerId);

  const [venueRows, vendorRows, ledgerRows] = await Promise.all([
    venueIds.length
      ? db
          .select({ id: venues.id, name: venues.name, area: venues.area, type: venues.type })
          .from(venues)
          .where(inArray(venues.id, venueIds))
      : Promise.resolve([]),
    vendorIds.length
      ? db
          .select({ id: vendors.id, name: vendors.name, area: vendors.area, category: vendors.category })
          .from(vendors)
          .where(inArray(vendors.id, vendorIds))
      : Promise.resolve([]),
    db
      .select()
      .from(partnerCreditLedger)
      .where(inArray(partnerCreditLedger.walletId, wallets.map((w) => w.id)))
      .orderBy(desc(partnerCreditLedger.createdAt))
      .limit(150),
  ]);

  const venueMap = new Map(venueRows.map((v) => [v.id, v]));
  const vendorMap = new Map(vendorRows.map((v) => [v.id, v]));

  const hydratedWallets = wallets.map((w) => {
    const meta =
      w.partnerType === "venue" ? venueMap.get(w.partnerId) : vendorMap.get(w.partnerId);
    const minRequiredTopupEtb = w.isCreditListed
      ? settings.minCreditTopupEtb
      : Math.max(settings.minCreditTopupEtb, settings.relistingFloorEtb - w.balanceEtb);
    return {
      ...w,
      partnerName: meta?.name ?? (w.partnerType === "venue" ? "Venue" : "Vendor"),
      partnerArea: meta?.area ?? null,
      partnerCategory:
        w.partnerType === "venue"
          ? (meta as typeof venueRows[number] | undefined)?.type ?? null
          : (meta as typeof vendorRows[number] | undefined)?.category ?? null,
      minRequiredTopupEtb,
      relistingFloorEtb: settings.relistingFloorEtb,
      lowCreditThresholdEtb: settings.lowCreditThresholdEtb,
    };
  });

  return { wallets: hydratedWallets, ledger: ledgerRows, settings };
}

export async function listCreditCallQueue(callerId: string) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: Operations or Super Admin access required");
  }

  const settings = await loadSettings(db);
  const allWallets = await db
    .select()
    .from(partnerCreditWallets)
    .orderBy(asc(partnerCreditWallets.isCreditListed), asc(partnerCreditWallets.balanceEtb));

  const flaggedWallets = allWallets.filter(
    (w) => !w.isCreditListed || w.balanceEtb <= settings.lowCreditThresholdEtb
  );
  if (flaggedWallets.length === 0) return { items: [], settings };

  const venueIds = flaggedWallets.filter((w) => w.partnerType === "venue").map((w) => w.partnerId);
  const vendorIds = flaggedWallets.filter((w) => w.partnerType === "vendor").map((w) => w.partnerId);

  const [venueRows, vendorRows, subRows] = await Promise.all([
    venueIds.length ? db.select().from(venues).where(inArray(venues.id, venueIds)) : Promise.resolve([]),
    vendorIds.length ? db.select().from(vendors).where(inArray(vendors.id, vendorIds)) : Promise.resolve([]),
    db.select().from(subscriptions),
  ]);

  const ownerIds = [
    ...new Set([
      ...venueRows.map((v) => v.managerId).filter((x): x is string => Boolean(x)),
      ...vendorRows.map((v) => v.ownerId),
    ]),
  ];

  const ownerRows = ownerIds.length
    ? await db
        .select({ id: accounts.id, name: accounts.name, phone: accounts.phone, email: accounts.email })
        .from(accounts)
        .where(inArray(accounts.id, ownerIds))
    : [];

  const venueMap = new Map(venueRows.map((v) => [v.id, v]));
  const vendorMap = new Map(vendorRows.map((v) => [v.id, v]));
  const ownerMap = new Map(ownerRows.map((a) => [a.id, a]));
  const subMap = new Map(subRows.map((s) => [`${s.partnerType}:${s.partnerId}`, s]));

  const items = flaggedWallets.map((w) => {
    const sub = subMap.get(`${w.partnerType}:${w.partnerId}`);
    if (w.partnerType === "venue") {
      const v = venueMap.get(w.partnerId);
      const owner = v?.managerId ? ownerMap.get(v.managerId) : undefined;
      return {
        ...w,
        partnerName: v?.name ?? "Venue",
        category: v?.type ?? "",
        area: v?.area ?? "",
        contactName: owner?.name ?? "Venue Manager",
        contactPhone: owner?.phone ?? v?.contactPhone ?? null,
        contactEmail: owner?.email ?? v?.contactEmail ?? null,
        subscriptionStatus: sub?.status ?? "none",
        minRequiredTopupEtb: w.isCreditListed
          ? settings.minCreditTopupEtb
          : Math.max(settings.minCreditTopupEtb, settings.relistingFloorEtb - w.balanceEtb),
        relistingFloorEtb: settings.relistingFloorEtb,
      };
    } else {
      const v = vendorMap.get(w.partnerId);
      const owner = v ? ownerMap.get(v.ownerId) : undefined;
      return {
        ...w,
        partnerName: v?.name ?? "Vendor",
        category: v?.category ?? "",
        area: v?.area ?? "",
        contactName: owner?.name ?? "Vendor Owner",
        contactPhone: owner?.phone ?? v?.phone ?? null,
        contactEmail: owner?.email ?? v?.email ?? null,
        subscriptionStatus: sub?.status ?? "none",
        minRequiredTopupEtb: w.isCreditListed
          ? settings.minCreditTopupEtb
          : Math.max(settings.minCreditTopupEtb, settings.relistingFloorEtb - w.balanceEtb),
        relistingFloorEtb: settings.relistingFloorEtb,
      };
    }
  });

  return { items, settings };
}

export async function logWorkerCreditCall(input: {
  callerId: string;
  partnerType: PartnerType;
  partnerId: string;
  notes: string;
  sendReminder?: boolean;
}) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: Operations or Super Admin access required");
  }

  const wallet = await ensurePartnerCreditWallet(input.partnerType, input.partnerId, false);
  const settings = await loadSettings(db);
  const now = new Date();
  const trimmedNotes = input.notes?.trim() || "Called partner regarding low/negative credit";

  const [updated] = await db
    .update(partnerCreditWallets)
    .set({
      lastWorkerCallAt: now,
      lastWorkerCallById: input.callerId,
      workerCallNotes: trimmedNotes,
      updatedAt: now,
    })
    .where(eq(partnerCreditWallets.id, wallet.id))
    .returning();

  await logAuditEvent({
    actorId: input.callerId,
    action: "credit.worker_call_logged",
    targetType: input.partnerType,
    targetId: input.partnerId,
    metadata: {
      balanceEtb: wallet.balanceEtb,
      isCreditListed: wallet.isCreditListed,
      notes: trimmedNotes,
      sendReminder: Boolean(input.sendReminder),
    },
  });

  if (input.sendReminder) {
    await dispatchCreditAlertNotifications({
      partnerType: input.partnerType,
      partnerId: input.partnerId,
      newBalanceEtb: wallet.balanceEtb,
      relistingFloorEtb: settings.relistingFloorEtb,
      alertEvent: wallet.isCreditListed ? "low_credit" : "delisted",
    });
  }

  return updated;
}
