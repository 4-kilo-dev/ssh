import crypto from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import {
  accounts,
  categoryMonetizationConfigs,
  partnerCreditLedger,
  partnerCreditWallets,
  platformSettings,
  subscriptions,
  vendors,
  venues,
  type CategoryMonetizationConfig,
  type CommissionType,
  type CreditLedgerEntryType,
  type PartnerCreditLedgerRow,
  type PartnerCreditWallet,
  type PartnerType,
  type PlatformSettings,
} from "../db/schema";
import { logAuditEvent } from "./audit-service";
import { createNotification } from "./notification-service";
import { isPlatformOpsRole, listVenuesForAccount } from "./venue-staff-service";
import { notifyAccountViaTelegram, notifyVenueStaff } from "@/lib/telegram-bot";
import { getBaseAppUrl } from "./settlement/helpers";
import { getPlatformSettings } from "./settlement/settings";
import { CATALOG_CACHE_TAGS, revalidateCatalogTag, withCatalogCache } from "@/lib/cache-tags";

type DbOrTx = Pick<ReturnType<typeof getDb>, "select" | "insert" | "update" | "delete" | "execute">;

async function loadSettings(executor: DbOrTx): Promise<PlatformSettings> {
  const [existing] = await executor
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.id, "default"))
    .limit(1);
  if (existing) return existing;

  await executor.insert(platformSettings).values({ id: "default" }).onConflictDoNothing();
  const [created] = await executor
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.id, "default"))
    .limit(1);
  if (!created) throw new Error("Failed to load platform settings");
  return created;
}

export interface ResolvedPartnerMonetizationConfig {
  commissionType: CommissionType;
  commissionValue: number;
  minPriceFloorPct: number;
  category: string;
  settings: PlatformSettings;
}

async function getCachedCategoryConfigs(partnerType: PartnerType): Promise<CategoryMonetizationConfig[]> {
  const rows = await withCatalogCache(
    () =>
      getDb()
        .select()
        .from(categoryMonetizationConfigs)
        .where(eq(categoryMonetizationConfigs.partnerType, partnerType)),
    ["category-monetization-configs", partnerType],
    [CATALOG_CACHE_TAGS.categoryConfigs],
    120
  );
  return rows.map((r) => ({
    ...r,
    updatedAt: new Date(r.updatedAt),
  }));
}

export async function resolvePartnerMonetizationConfig(
  partnerType: PartnerType,
  partnerId: string,
  tx?: DbOrTx
): Promise<ResolvedPartnerMonetizationConfig> {
  const executor = tx ?? getDb();
  const settingsPromise = tx ? loadSettings(tx) : getPlatformSettings();

  let category = "";
  let partnerCommType: CommissionType | null = null;
  let partnerCommVal: number | null = null;
  let partnerFloorPct: number | null = null;

  if (partnerType === "venue") {
    const [settings, [venue]] = await Promise.all([
      settingsPromise,
      executor.select().from(venues).where(eq(venues.id, partnerId)).limit(1),
    ]);
    if (!venue) throw new Error("Venue not found");
    category = venue.type;
    partnerCommType = venue.commissionTypeOverride ?? null;
    partnerCommVal = venue.commissionValueOverride ?? null;
    partnerFloorPct = venue.minPriceFloorPctOverride ?? null;

    return buildMonetizationResolution(
      partnerType,
      category,
      partnerCommType,
      partnerCommVal,
      partnerFloorPct,
      settings,
      tx
    );
  } else {
    const [settings, [vendor]] = await Promise.all([
      settingsPromise,
      executor.select().from(vendors).where(eq(vendors.id, partnerId)).limit(1),
    ]);
    if (!vendor) throw new Error("Vendor not found");
    category = vendor.category;
    partnerCommType = vendor.commissionTypeOverride ?? null;
    partnerCommVal = vendor.commissionValueOverride ?? null;
    partnerFloorPct = vendor.minPriceFloorPctOverride ?? null;

    return buildMonetizationResolution(
      partnerType,
      category,
      partnerCommType,
      partnerCommVal,
      partnerFloorPct,
      settings,
      tx
    );
  }
}

async function buildMonetizationResolution(
  partnerType: PartnerType,
  category: string,
  partnerCommType: CommissionType | null,
  partnerCommVal: number | null,
  partnerFloorPct: number | null,
  settings: PlatformSettings,
  tx?: DbOrTx
): Promise<ResolvedPartnerMonetizationConfig> {
  let catConfig: CategoryMonetizationConfig | undefined;
  if (category.trim()) {
    const allCats = tx
      ? await tx
          .select()
          .from(categoryMonetizationConfigs)
          .where(eq(categoryMonetizationConfigs.partnerType, partnerType))
      : await getCachedCategoryConfigs(partnerType);
    const norm = category.trim().toLowerCase();
    catConfig = allCats.find((c) => c.category.trim().toLowerCase() === norm);
  }

  const commissionType: CommissionType =
    partnerCommType ?? catConfig?.commissionType ?? settings.defaultCommissionType;
  const commissionValue: number =
    partnerCommVal ?? catConfig?.commissionValue ?? settings.defaultCommissionValue;
  const defaultFloorPct =
    partnerType === "venue" ? settings.venueMinPriceFloorPct : settings.vendorMinPriceFloorPct;
  const minPriceFloorPct: number =
    partnerFloorPct ?? catConfig?.minPriceFloorPct ?? defaultFloorPct;

  return {
    commissionType,
    commissionValue,
    minPriceFloorPct,
    category,
    settings,
  };
}

export async function ensurePartnerCreditWallet(
  partnerType: PartnerType,
  partnerId: string,
  grantInitialNow: boolean,
  tx?: DbOrTx
): Promise<PartnerCreditWallet> {
  const runInExecutor = async (executor: DbOrTx): Promise<PartnerCreditWallet> => {
    const settings = await loadSettings(executor);

    await executor
      .insert(partnerCreditWallets)
      .values({
        partnerType,
        partnerId,
        balanceEtb: 0,
        promoGrantedEtb: 0,
        totalTopupEtb: 0,
        totalCommissionDeductedEtb: 0,
        isCreditListed: true,
      })
      .onConflictDoNothing();

    const [wallet] = await executor
      .select()
      .from(partnerCreditWallets)
      .where(
        and(
          eq(partnerCreditWallets.partnerType, partnerType),
          eq(partnerCreditWallets.partnerId, partnerId)
        )
      )
      .limit(1);

    if (!wallet) {
      throw new Error("Failed to initialize partner credit wallet");
    }

    if (!grantInitialNow) {
      return wallet;
    }

    const grantAmount =
      partnerType === "venue"
        ? settings.initialVenueCreditEtb
        : settings.initialVendorCreditEtb;

    if (grantAmount <= 0) {
      return wallet;
    }

    const idempotencyKey = `initial_grant:${partnerType}:${partnerId}`;
    const [existingGrant] = await executor
      .select({ id: partnerCreditLedger.id })
      .from(partnerCreditLedger)
      .where(eq(partnerCreditLedger.idempotencyKey, idempotencyKey))
      .limit(1);

    if (existingGrant) {
      return wallet;
    }

    // Lock wallet row before mutating balance
    await executor.execute(
      sql`SELECT id FROM partner_credit_wallets WHERE id = ${wallet.id} FOR UPDATE`
    );

    const [lockedWallet] = await executor
      .select()
      .from(partnerCreditWallets)
      .where(eq(partnerCreditWallets.id, wallet.id))
      .limit(1);

    const [doubleCheck] = await executor
      .select({ id: partnerCreditLedger.id })
      .from(partnerCreditLedger)
      .where(eq(partnerCreditLedger.idempotencyKey, idempotencyKey))
      .limit(1);

    if (doubleCheck || !lockedWallet) {
      return lockedWallet ?? wallet;
    }

    const newBalance = lockedWallet.balanceEtb + grantAmount;
    const now = new Date();

    const [updated] = await executor
      .update(partnerCreditWallets)
      .set({
        balanceEtb: newBalance,
        promoGrantedEtb: lockedWallet.promoGrantedEtb + grantAmount,
        isCreditListed: newBalance > 0,
        updatedAt: now,
      })
      .where(eq(partnerCreditWallets.id, lockedWallet.id))
      .returning();

    await executor.insert(partnerCreditLedger).values({
      walletId: lockedWallet.id,
      partnerType,
      partnerId,
      entryType: "initial_grant",
      amountEtb: grantAmount,
      balanceAfterEtb: newBalance,
      idempotencyKey,
      referenceType: "onboarding",
      referenceId: partnerId,
      note: `Starter promotional credit grant (${grantAmount.toLocaleString()} ETB)`,
    });

    return updated;
  };

  if (tx) {
    return runInExecutor(tx);
  }
  return await getDb().transaction(async (trx) => runInExecutor(trx));
}

export type CreditAlertEvent = "delisted" | "low_credit" | null;

export async function dispatchCreditAlertNotifications(params: {
  partnerType: PartnerType;
  partnerId: string;
  newBalanceEtb: number;
  relistingFloorEtb: number;
  alertEvent: CreditAlertEvent;
}) {
  if (!params.alertEvent) return;
  try {
    const db = getDb();
    let partnerName = params.partnerType === "venue" ? "Your venue" : "Your vendor profile";
    let ownerAccountId: string | null = null;
    const href =
      params.partnerType === "venue"
        ? `/manager/venue?venueId=${params.partnerId}&tab=settlements`
        : "/vendor/fee-statements";

    if (params.partnerType === "venue") {
      const [v] = await db
        .select({ name: venues.name, managerId: venues.managerId })
        .from(venues)
        .where(eq(venues.id, params.partnerId))
        .limit(1);
      if (v) {
        partnerName = v.name;
        ownerAccountId = v.managerId ?? null;
      }
    } else {
      const [v] = await db
        .select({ name: vendors.name, ownerId: vendors.ownerId })
        .from(vendors)
        .where(eq(vendors.id, params.partnerId))
        .limit(1);
      if (v) {
        partnerName = v.name;
        ownerAccountId = v.ownerId;
      }
    }

    const isDelisted = params.alertEvent === "delisted";
    const title = isDelisted
      ? `Listing paused: credit balance exhausted (${params.newBalanceEtb.toLocaleString()} ETB)`
      : `Low credit warning (${params.newBalanceEtb.toLocaleString()} ETB left)`;
    const body = isDelisted
      ? `${partnerName} is now hidden from customer discovery because credit dropped to ETB ${params.newBalanceEtb.toLocaleString()}. Top up to reach at least ETB ${params.relistingFloorEtb.toLocaleString()} to relist.`
      : `${partnerName} has ETB ${params.newBalanceEtb.toLocaleString()} remaining in commission credits. Top up soon to avoid automatic delisting.`;

    if (params.partnerType === "venue") {
      await notifyVenueStaff(params.partnerId, {
        title,
        body,
        actionText: "Top Up Credit",
        actionUrl: `${getBaseAppUrl()}${href}`,
      });
    } else if (ownerAccountId) {
      await notifyAccountViaTelegram(ownerAccountId, {
        title,
        body,
        actionText: "Top Up Credit",
        actionUrl: `${getBaseAppUrl()}${href}`,
      });
    }

    if (ownerAccountId) {
      await createNotification({
        accountId: ownerAccountId,
        kind: "payment",
        title,
        body,
        href,
      });
    }

    // Notify Ops & Super Admins so workers can call & follow up
    const opsAccounts = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(inArray(accounts.role, ["ops_admin", "super_admin"]));

    for (const ops of opsAccounts) {
      await createNotification({
        accountId: ops.id,
        kind: "payment",
        title: isDelisted
          ? `Partner delisted: ${partnerName} (ETB ${params.newBalanceEtb.toLocaleString()})`
          : `Low credit alert: ${partnerName} (ETB ${params.newBalanceEtb.toLocaleString()})`,
        body: `Call & remind ${partnerName} to top up credit (balance: ETB ${params.newBalanceEtb.toLocaleString()}).`,
        href: "/admin?tab=settlements",
      });
    }
  } catch (err) {
    console.error("[credit-service] alert notification error:", err);
  }
}

export async function deductCreditForConfirmedDeal(
  tx: DbOrTx,
  params: {
    partnerType: PartnerType;
    partnerId: string;
    dealType: "booking" | "vendor_inquiry";
    dealId: string;
    targetTotalEtb: number;
    previousCommissionedEtb: number;
    paymentTransactionId?: string | null;
    actorId?: string | null;
    note?: string | null;
  }
): Promise<{
  deductedEtb: number;
  newCommissionedEtb: number;
  wallet: PartnerCreditWallet;
  alertEvent: CreditAlertEvent;
  relistingFloorEtb: number;
}> {
  const wallet = await ensurePartnerCreditWallet(params.partnerType, params.partnerId, true, tx);
  const config = await resolvePartnerMonetizationConfig(params.partnerType, params.partnerId, tx);

  const prevCommissioned = Math.max(0, Math.trunc(params.previousCommissionedEtb));
  const targetTotal = Math.max(prevCommissioned, Math.trunc(params.targetTotalEtb));
  const deltaBaseEtb = Math.max(0, targetTotal - prevCommissioned);

  if (deltaBaseEtb === 0) {
    return {
      deductedEtb: 0,
      newCommissionedEtb: prevCommissioned,
      wallet,
      alertEvent: null,
      relistingFloorEtb: config.settings.relistingFloorEtb,
    };
  }

  const idempotencyKey = `deal_debit:${params.dealType}:${params.dealId}:${targetTotal}`;
  const [alreadyRecorded] = await tx
    .select()
    .from(partnerCreditLedger)
    .where(eq(partnerCreditLedger.idempotencyKey, idempotencyKey))
    .limit(1);

  if (alreadyRecorded) {
    return {
      deductedEtb: 0,
      newCommissionedEtb: targetTotal,
      wallet,
      alertEvent: null,
      relistingFloorEtb: config.settings.relistingFloorEtb,
    };
  }

  // Lock wallet row inside transaction
  await tx.execute(
    sql`SELECT id FROM partner_credit_wallets WHERE id = ${wallet.id} FOR UPDATE`
  );

  const [lockedWallet] = await tx
    .select()
    .from(partnerCreditWallets)
    .where(eq(partnerCreditWallets.id, wallet.id))
    .limit(1);

  if (!lockedWallet) {
    throw new Error("Partner credit wallet missing");
  }

  const cutEtb =
    config.commissionType === "fixed"
      ? prevCommissioned === 0
        ? Math.max(0, config.commissionValue)
        : 0
      : Math.round((deltaBaseEtb * Math.min(100, Math.max(0, config.commissionValue))) / 100);

  if (cutEtb <= 0) {
    return {
      deductedEtb: 0,
      newCommissionedEtb: targetTotal,
      wallet: lockedWallet,
      alertEvent: null,
      relistingFloorEtb: config.settings.relistingFloorEtb,
    };
  }

  const newBalance = lockedWallet.balanceEtb - cutEtb;
  const now = new Date();
  let nextListed = lockedWallet.isCreditListed;
  let alertEvent: CreditAlertEvent = null;
  let lowCreditAlertedAt = lockedWallet.lowCreditAlertedAt;
  let delistedAlertedAt = lockedWallet.delistedAlertedAt;

  if (newBalance <= 0) {
    if (lockedWallet.isCreditListed) {
      alertEvent = "delisted";
    }
    nextListed = false;
    delistedAlertedAt = delistedAlertedAt ?? now;
  } else if (newBalance <= config.settings.lowCreditThresholdEtb) {
    if (!lockedWallet.lowCreditAlertedAt) {
      alertEvent = "low_credit";
    }
    lowCreditAlertedAt = lowCreditAlertedAt ?? now;
  }

  const entryType: CreditLedgerEntryType =
    prevCommissioned === 0
      ? params.dealType === "booking"
        ? "booking_commission_debit"
        : "vendor_commission_debit"
      : "delta_commission_debit";

  const [updatedWallet] = await tx
    .update(partnerCreditWallets)
    .set({
      balanceEtb: newBalance,
      totalCommissionDeductedEtb: lockedWallet.totalCommissionDeductedEtb + cutEtb,
      isCreditListed: nextListed,
      lowCreditAlertedAt,
      delistedAlertedAt,
      updatedAt: now,
    })
    .where(eq(partnerCreditWallets.id, lockedWallet.id))
    .returning();

  await tx.insert(partnerCreditLedger).values({
    walletId: lockedWallet.id,
    partnerType: params.partnerType,
    partnerId: params.partnerId,
    entryType,
    amountEtb: -cutEtb,
    balanceAfterEtb: newBalance,
    grossBaseEtb: deltaBaseEtb,
    commissionRateValue: config.commissionValue,
    idempotencyKey,
    referenceType: params.dealType,
    referenceId: params.dealId,
    paymentTransactionId: params.paymentTransactionId ?? null,
    actorId: params.actorId ?? null,
    note:
      params.note?.trim() ||
      `${config.commissionValue}${config.commissionType === "percentage" ? "%" : " ETB"} commission on ETB ${deltaBaseEtb.toLocaleString()} (${params.dealType})`,
  });

  return {
    deductedEtb: cutEtb,
    newCommissionedEtb: targetTotal,
    wallet: updatedWallet,
    alertEvent,
    relistingFloorEtb: config.settings.relistingFloorEtb,
  };
}

export async function applyCreditTopupInTx(
  tx: DbOrTx,
  params: {
    partnerType: PartnerType;
    partnerId: string;
    amountEtb: number;
    paymentTransactionId: string;
    actorId?: string | null;
    note?: string | null;
  }
): Promise<{ wallet: PartnerCreditWallet; relisted: boolean }> {
  const wallet = await ensurePartnerCreditWallet(params.partnerType, params.partnerId, false, tx);
  const settings = await loadSettings(tx);
  const idempotencyKey = `topup:${params.paymentTransactionId}`;

  const [existing] = await tx
    .select()
    .from(partnerCreditLedger)
    .where(eq(partnerCreditLedger.idempotencyKey, idempotencyKey))
    .limit(1);

  if (existing) {
    return { wallet, relisted: false };
  }

  await tx.execute(
    sql`SELECT id FROM partner_credit_wallets WHERE id = ${wallet.id} FOR UPDATE`
  );

  const [lockedWallet] = await tx
    .select()
    .from(partnerCreditWallets)
    .where(eq(partnerCreditWallets.id, wallet.id))
    .limit(1);

  if (!lockedWallet) {
    throw new Error("Partner credit wallet missing");
  }

  const amount = Math.max(1, Math.trunc(params.amountEtb));
  const newBalance = lockedWallet.balanceEtb + amount;
  const now = new Date();
  const wasListed = lockedWallet.isCreditListed;
  const nextListed = wasListed ? newBalance > 0 : newBalance >= settings.relistingFloorEtb;
  const relisted = !wasListed && nextListed;

  const [updatedWallet] = await tx
    .update(partnerCreditWallets)
    .set({
      balanceEtb: newBalance,
      totalTopupEtb: lockedWallet.totalTopupEtb + amount,
      isCreditListed: nextListed,
      delistedAlertedAt: nextListed ? null : lockedWallet.delistedAlertedAt,
      lowCreditAlertedAt:
        newBalance > settings.lowCreditThresholdEtb ? null : lockedWallet.lowCreditAlertedAt,
      updatedAt: now,
    })
    .where(eq(partnerCreditWallets.id, lockedWallet.id))
    .returning();

  await tx.insert(partnerCreditLedger).values({
    walletId: lockedWallet.id,
    partnerType: params.partnerType,
    partnerId: params.partnerId,
    entryType: "topup",
    amountEtb: amount,
    balanceAfterEtb: newBalance,
    idempotencyKey,
    referenceType: "payment_transaction",
    referenceId: params.paymentTransactionId,
    paymentTransactionId: params.paymentTransactionId,
    actorId: params.actorId ?? null,
    note: params.note?.trim() || `Verified credit top-up (+ETB ${amount.toLocaleString()})`,
  });

  return { wallet: updatedWallet, relisted };
}

export async function adjustOrReverseCreditByAdmin(input: {
  callerId: string;
  partnerType: PartnerType;
  partnerId: string;
  entryType: "admin_reversal" | "admin_adjustment";
  amountEtb: number;
  referenceType?: string | null;
  referenceId?: string | null;
  note: string;
}): Promise<{ wallet: PartnerCreditWallet; ledgerEntry: PartnerCreditLedgerRow }> {
  const db = getDb();
  const [caller] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, input.callerId))
    .limit(1);

  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: only super_admin or ops_admin can reverse or adjust credits");
  }

  if (input.entryType !== "admin_reversal" && input.entryType !== "admin_adjustment") {
    throw new Error("entryType must be 'admin_reversal' or 'admin_adjustment'");
  }

  if (typeof input.amountEtb !== "number" || !Number.isInteger(input.amountEtb) || input.amountEtb === 0) {
    throw new Error("amountEtb must be a non-zero whole-Birr integer");
  }
  if (input.entryType === "admin_reversal" && input.amountEtb < 0) {
    throw new Error("admin_reversal amountEtb must be a positive integer");
  }

  const note = input.note?.trim();
  if (!note) {
    throw new Error("A clear reason/note is required for credit reversals or adjustments");
  }

  // Verify partner exists
  if (input.partnerType === "venue") {
    const [v] = await db.select({ id: venues.id }).from(venues).where(eq(venues.id, input.partnerId)).limit(1);
    if (!v) throw new Error("Venue not found");
  } else {
    const [v] = await db.select({ id: vendors.id }).from(vendors).where(eq(vendors.id, input.partnerId)).limit(1);
    if (!v) throw new Error("Vendor not found");
  }

  const result = await db.transaction(async (tx) => {
    const wallet = await ensurePartnerCreditWallet(input.partnerType, input.partnerId, false, tx);
    const settings = await loadSettings(tx);

    await tx.execute(
      sql`SELECT id FROM partner_credit_wallets WHERE id = ${wallet.id} FOR UPDATE`
    );

    const [lockedWallet] = await tx
      .select()
      .from(partnerCreditWallets)
      .where(eq(partnerCreditWallets.id, wallet.id))
      .limit(1);

    if (!lockedWallet) throw new Error("Wallet not found");

    const newBalance = lockedWallet.balanceEtb + input.amountEtb;
    const wasListed = lockedWallet.isCreditListed;
    const nextListed = wasListed ? newBalance > 0 : newBalance >= settings.relistingFloorEtb;
    const now = new Date();

    const [updatedWallet] = await tx
      .update(partnerCreditWallets)
      .set({
        balanceEtb: newBalance,
        isCreditListed: nextListed,
        delistedAlertedAt: nextListed ? null : newBalance <= 0 ? (lockedWallet.delistedAlertedAt ?? now) : lockedWallet.delistedAlertedAt,
        lowCreditAlertedAt:
          newBalance > settings.lowCreditThresholdEtb
            ? null
            : newBalance <= settings.lowCreditThresholdEtb
            ? (lockedWallet.lowCreditAlertedAt ?? now)
            : lockedWallet.lowCreditAlertedAt,
        updatedAt: now,
      })
      .where(eq(partnerCreditWallets.id, lockedWallet.id))
      .returning();

    const [ledgerEntry] = await tx
      .insert(partnerCreditLedger)
      .values({
        walletId: lockedWallet.id,
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        entryType: input.entryType,
        amountEtb: input.amountEtb,
        balanceAfterEtb: newBalance,
        idempotencyKey: `${input.entryType}:${input.partnerType}:${input.partnerId}:${crypto.randomUUID()}`,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        actorId: input.callerId,
        note,
      })
      .returning();

    return { wallet: updatedWallet, ledgerEntry };
  });

  await logAuditEvent({
    actorId: input.callerId,
    action: `credit.${input.entryType}`,
    targetType: input.partnerType,
    targetId: input.partnerId,
    metadata: {
      amountEtb: input.amountEtb,
      balanceAfterEtb: result.wallet.balanceEtb,
      isCreditListed: result.wallet.isCreditListed,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      note,
    },
  });

  return result;
}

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

export async function listCategoryMonetizationConfigs() {
  const db = getDb();
  return await db
    .select()
    .from(categoryMonetizationConfigs)
    .orderBy(asc(categoryMonetizationConfigs.partnerType), asc(categoryMonetizationConfigs.category));
}

export async function upsertCategoryMonetizationConfig(input: {
  callerId: string;
  partnerType: PartnerType;
  category: string;
  commissionType: CommissionType;
  commissionValue: number;
  minPriceFloorPct: number;
}) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller || caller.role !== "super_admin") {
    throw new Error("Unauthorized: super_admin required to configure category monetization");
  }

  const category = input.category?.trim();
  if (!category) throw new Error("category is required");
  if (input.commissionType !== "percentage" && input.commissionType !== "fixed") {
    throw new Error("Invalid commissionType");
  }
  if (!Number.isInteger(input.commissionValue) || input.commissionValue < 0) {
    throw new Error("commissionValue must be a non-negative integer");
  }
  if (input.commissionType === "percentage" && input.commissionValue > 100) {
    throw new Error("Percentage commission cannot exceed 100");
  }
  if (!Number.isInteger(input.minPriceFloorPct) || input.minPriceFloorPct < 1 || input.minPriceFloorPct > 100) {
    throw new Error("minPriceFloorPct must be an integer between 1 and 100");
  }

  const now = new Date();
  const [existing] = await db
    .select()
    .from(categoryMonetizationConfigs)
    .where(
      and(
        eq(categoryMonetizationConfigs.partnerType, input.partnerType),
        eq(categoryMonetizationConfigs.category, category)
      )
    )
    .limit(1);

  let row: CategoryMonetizationConfig;
  if (existing) {
    [row] = await db
      .update(categoryMonetizationConfigs)
      .set({
        commissionType: input.commissionType,
        commissionValue: input.commissionValue,
        minPriceFloorPct: input.minPriceFloorPct,
        updatedAt: now,
      })
      .where(eq(categoryMonetizationConfigs.id, existing.id))
      .returning();
  } else {
    [row] = await db
      .insert(categoryMonetizationConfigs)
      .values({
        partnerType: input.partnerType,
        category,
        commissionType: input.commissionType,
        commissionValue: input.commissionValue,
        minPriceFloorPct: input.minPriceFloorPct,
        updatedAt: now,
      })
      .returning();
  }

  revalidateCatalogTag(CATALOG_CACHE_TAGS.categoryConfigs);

  await logAuditEvent({
    actorId: input.callerId,
    action: "category_monetization.upserted",
    targetType: "category_monetization_config",
    targetId: row.id,
    metadata: {
      partnerType: row.partnerType,
      category: row.category,
      commissionType: row.commissionType,
      commissionValue: row.commissionValue,
      minPriceFloorPct: row.minPriceFloorPct,
    },
  });

  return row;
}

export async function deleteCategoryMonetizationConfig(callerId: string, configId: string) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller || caller.role !== "super_admin") {
    throw new Error("Unauthorized: super_admin required");
  }
  await db.delete(categoryMonetizationConfigs).where(eq(categoryMonetizationConfigs.id, configId));
  revalidateCatalogTag(CATALOG_CACHE_TAGS.categoryConfigs);
}
