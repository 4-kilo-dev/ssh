import crypto from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  partnerCreditLedger,
  partnerCreditWallets,
  vendors,
  venues,
  type CreditLedgerEntryType,
  type PartnerCreditLedgerRow,
  type PartnerCreditWallet,
  type PartnerType,
} from "../../db/schema";
import { logAuditEvent } from "../audit-service";
import { isPlatformOpsRole } from "../venue-staff-service";
import type { CreditAlertEvent } from "./alerts";
import { loadSettings, resolvePartnerMonetizationConfig, type DbOrTx } from "./monetization-config";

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

function scopeSuffix(scope?: string | null): string {
  return scope ? `:${scope}` : "";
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
    /** Distinguishes repeatable adjustments (renegotiations) from retried requests. */
    idempotencyScope?: string | null;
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

  const idempotencyKey = `deal_debit:${params.dealType}:${params.dealId}:${targetTotal}${scopeSuffix(params.idempotencyScope)}`;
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

/**
 * Credits back percentage-based commission when an agreed deal total is
 * renegotiated downward below the previously commissioned base.
 * Fixed per-deal commissions do not change with the total and are not credited back.
 */
export async function creditBackCommissionForRenegotiation(
  tx: DbOrTx,
  params: {
    partnerType: PartnerType;
    partnerId: string;
    dealType: "booking" | "vendor_inquiry";
    dealId: string;
    targetTotalEtb: number;
    previousCommissionedEtb: number;
    idempotencyScope?: string | null;
    paymentTransactionId?: string | null;
    actorId?: string | null;
    note?: string | null;
  }
): Promise<{
  creditedBackEtb: number;
  newCommissionedEtb: number;
  wallet: PartnerCreditWallet;
  relisted: boolean;
}> {
  const wallet = await ensurePartnerCreditWallet(params.partnerType, params.partnerId, false, tx);
  const config = await resolvePartnerMonetizationConfig(params.partnerType, params.partnerId, tx);

  const prevCommissioned = Math.max(0, Math.trunc(params.previousCommissionedEtb));
  const targetTotal = Math.max(0, Math.trunc(params.targetTotalEtb));

  if (targetTotal >= prevCommissioned) {
    return {
      creditedBackEtb: 0,
      newCommissionedEtb: prevCommissioned,
      wallet,
      relisted: false,
    };
  }

  if (config.commissionType === "fixed") {
    return {
      creditedBackEtb: 0,
      newCommissionedEtb: targetTotal,
      wallet,
      relisted: false,
    };
  }

  const deltaReductionEtb = prevCommissioned - targetTotal;
  const creditBackEtb = Math.round(
    (deltaReductionEtb * Math.min(100, Math.max(0, config.commissionValue))) / 100
  );

  if (creditBackEtb <= 0) {
    return {
      creditedBackEtb: 0,
      newCommissionedEtb: targetTotal,
      wallet,
      relisted: false,
    };
  }

  const idempotencyKey = `deal_renegotiation_credit:${params.dealType}:${params.dealId}:${prevCommissioned}->${targetTotal}${scopeSuffix(params.idempotencyScope)}`;
  const [alreadyRecorded] = await tx
    .select({ id: partnerCreditLedger.id })
    .from(partnerCreditLedger)
    .where(eq(partnerCreditLedger.idempotencyKey, idempotencyKey))
    .limit(1);

  if (alreadyRecorded) {
    return {
      creditedBackEtb: 0,
      newCommissionedEtb: targetTotal,
      wallet,
      relisted: false,
    };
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

  const newBalance = lockedWallet.balanceEtb + creditBackEtb;
  const newTotalDeducted = Math.max(0, lockedWallet.totalCommissionDeductedEtb - creditBackEtb);
  const relistThreshold = Math.max(1, config.settings.relistingFloorEtb);
  const relisted = !lockedWallet.isCreditListed && newBalance >= relistThreshold;
  const now = new Date();

  const [updatedWallet] = await tx
    .update(partnerCreditWallets)
    .set({
      balanceEtb: newBalance,
      totalCommissionDeductedEtb: newTotalDeducted,
      isCreditListed: lockedWallet.isCreditListed || relisted,
      ...(relisted ? { delistedAlertedAt: null, lowCreditAlertedAt: null } : {}),
      updatedAt: now,
    })
    .where(eq(partnerCreditWallets.id, lockedWallet.id))
    .returning();

  await tx.insert(partnerCreditLedger).values({
    walletId: lockedWallet.id,
    partnerType: params.partnerType,
    partnerId: params.partnerId,
    entryType: "renegotiation_credit",
    amountEtb: creditBackEtb,
    balanceAfterEtb: newBalance,
    grossBaseEtb: -deltaReductionEtb,
    commissionRateValue: config.commissionValue,
    idempotencyKey,
    referenceType: params.dealType,
    referenceId: params.dealId,
    paymentTransactionId: params.paymentTransactionId ?? null,
    actorId: params.actorId ?? null,
    note:
      params.note?.trim() ||
      `Commission credit-back (${config.commissionValue}%) after total lowered by ETB ${deltaReductionEtb.toLocaleString()}`,
  });

  return {
    creditedBackEtb: creditBackEtb,
    newCommissionedEtb: targetTotal,
    wallet: updatedWallet,
    relisted,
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
        delistedAlertedAt: nextListed
          ? null
          : newBalance <= 0
            ? (lockedWallet.delistedAlertedAt ?? now)
            : lockedWallet.delistedAlertedAt,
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
