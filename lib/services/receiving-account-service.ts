import { and, desc, eq, ne } from "drizzle-orm";
import { getDb } from "../db/client";
import {
  accounts,
  partnerReceivingAccounts,
  vendors,
  venuePayoutAccounts,
  venues,
  type PartnerReceivingAccount,
  type PartnerType,
  type PayoutAccountProvider,
} from "../db/schema";
import { logAuditEvent } from "./audit-service";
import { ALLOWED_PAYOUT_ACCOUNT_PROVIDERS } from "./settlement/helpers";
import { assertPartnerSubscriptionUnlocked } from "./subscription-guard";
import { checkVenueAccess, isPlatformOpsRole } from "./venue-staff-service";

export const PROVIDER_DISPLAY_LABELS: Record<PayoutAccountProvider, string> = {
  cbe: "Commercial Bank of Ethiopia (CBE)",
  telebirr: "Telebirr",
  awash: "Awash Bank",
  abyssinia: "Bank of Abyssinia",
  dashen: "Dashen Bank",
  other_bank: "Other Ethiopian Bank",
};

async function assertPartnerExistsAndCanManage(
  partnerType: PartnerType,
  partnerId: string,
  callerId: string
) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller) {
    throw new Error("Caller account not found");
  }

  const isOps = isPlatformOpsRole(caller.role);

  if (partnerType === "venue") {
    const [v] = await db.select({ id: venues.id }).from(venues).where(eq(venues.id, partnerId)).limit(1);
    if (!v) throw new Error("Venue not found");
    // Receiving accounts decide where customers send money, so changing them needs
    // owner-tier access, matching venue payout accounts (settlement/payout-accounts.ts).
    const access = await checkVenueAccess(partnerId, callerId, "owner");
    if (!access.authorized) {
      throw new Error("Unauthorized: only venue owners or concierge staff can manage receiving accounts");
    }
  } else {
    const [v] = await db.select().from(vendors).where(eq(vendors.id, partnerId)).limit(1);
    if (!v) throw new Error("Vendor not found");
    if (v.ownerId !== callerId && !isOps) {
      throw new Error("Unauthorized: only vendor owner or platform ops can manage receiving accounts");
    }
  }

  await assertPartnerSubscriptionUnlocked(partnerType, partnerId, caller.role);
  return caller;
}

export async function listPartnerReceivingAccounts(
  partnerType: PartnerType,
  partnerId: string,
  includeInactive = false
): Promise<PartnerReceivingAccount[]> {
  const db = getDb();
  const conds = [
    eq(partnerReceivingAccounts.partnerType, partnerType),
    eq(partnerReceivingAccounts.partnerId, partnerId),
  ];
  if (!includeInactive) {
    conds.push(eq(partnerReceivingAccounts.isActive, true));
  }

  const rows = await db
    .select()
    .from(partnerReceivingAccounts)
    .where(and(...conds))
    .orderBy(desc(partnerReceivingAccounts.isPrimary), desc(partnerReceivingAccounts.createdAt));

  if (rows.length > 0 || partnerType !== "venue") {
    return rows;
  }

  // Fallback for legacy venue_payout_accounts
  const legacy = await db
    .select()
    .from(venuePayoutAccounts)
    .where(eq(venuePayoutAccounts.venueId, partnerId))
    .orderBy(desc(venuePayoutAccounts.isPrimary), desc(venuePayoutAccounts.createdAt));

  return legacy.map((l) => ({
    id: l.id,
    partnerType: "venue" as const,
    partnerId: l.venueId,
    provider: l.provider,
    bankName: PROVIDER_DISPLAY_LABELS[l.provider] ?? l.provider,
    accountHolderName: l.accountHolderName,
    accountNumber: l.accountNumber,
    isPrimary: l.isPrimary,
    isActive: true,
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
  }));
}

export async function hasActiveReceivingAccount(
  partnerType: PartnerType,
  partnerId: string
): Promise<boolean> {
  const accountsList = await listPartnerReceivingAccounts(partnerType, partnerId, false);
  return accountsList.length > 0;
}

export interface CreateReceivingAccountInput {
  partnerType: PartnerType;
  partnerId: string;
  callerId: string;
  provider: PayoutAccountProvider;
  bankName?: string | null;
  accountHolderName: string;
  accountNumber: string;
  isPrimary?: boolean;
}

export async function createPartnerReceivingAccount(
  input: CreateReceivingAccountInput
): Promise<PartnerReceivingAccount> {
  await assertPartnerExistsAndCanManage(input.partnerType, input.partnerId, input.callerId);

  if (!ALLOWED_PAYOUT_ACCOUNT_PROVIDERS.has(input.provider)) {
    throw new Error(
      "provider must be one of 'cbe', 'telebirr', 'awash', 'abyssinia', 'dashen', or 'other_bank'"
    );
  }

  const accountHolderName = input.accountHolderName?.trim();
  const accountNumber = input.accountNumber?.trim();
  if (!accountHolderName || !accountNumber) {
    throw new Error("accountHolderName and accountNumber are required");
  }

  const bankName =
    input.bankName?.trim() || PROVIDER_DISPLAY_LABELS[input.provider] || input.provider;
  const isPrimary = input.isPrimary ?? true;

  const db = getDb();
  const created = await db.transaction(async (tx) => {
    if (isPrimary) {
      await tx
        .update(partnerReceivingAccounts)
        .set({ isPrimary: false, updatedAt: new Date() })
        .where(
          and(
            eq(partnerReceivingAccounts.partnerType, input.partnerType),
            eq(partnerReceivingAccounts.partnerId, input.partnerId)
          )
        );
    }

    const [row] = await tx
      .insert(partnerReceivingAccounts)
      .values({
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        provider: input.provider,
        bankName,
        accountHolderName,
        accountNumber,
        isPrimary,
        isActive: true,
      })
      .returning();

    return row;
  });

  await logAuditEvent({
    actorId: input.callerId,
    action: "partner.receiving_account_created",
    targetType: input.partnerType,
    targetId: input.partnerId,
    metadata: {
      receivingAccountId: created.id,
      provider: created.provider,
      bankName: created.bankName,
      accountHolderName: created.accountHolderName,
      accountNumber: created.accountNumber,
      isPrimary: created.isPrimary,
    },
  });

  return created;
}

export interface UpdateReceivingAccountInput {
  accountId: string;
  callerId: string;
  provider?: PayoutAccountProvider;
  bankName?: string | null;
  accountHolderName?: string;
  accountNumber?: string;
  isPrimary?: boolean;
  isActive?: boolean;
}

export async function updatePartnerReceivingAccount(
  input: UpdateReceivingAccountInput
): Promise<PartnerReceivingAccount> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(partnerReceivingAccounts)
    .where(eq(partnerReceivingAccounts.id, input.accountId))
    .limit(1);

  if (!existing) {
    throw new Error("Receiving account not found");
  }

  await assertPartnerExistsAndCanManage(existing.partnerType, existing.partnerId, input.callerId);

  const patch: Partial<typeof partnerReceivingAccounts.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.provider !== undefined) {
    if (!ALLOWED_PAYOUT_ACCOUNT_PROVIDERS.has(input.provider)) {
      throw new Error("Invalid provider");
    }
    patch.provider = input.provider;
  }
  if (input.bankName !== undefined) {
    patch.bankName = input.bankName?.trim() || null;
  }
  if (typeof input.accountHolderName === "string") {
    const trimmed = input.accountHolderName.trim();
    if (!trimmed) throw new Error("accountHolderName cannot be empty");
    patch.accountHolderName = trimmed;
  }
  if (typeof input.accountNumber === "string") {
    const trimmed = input.accountNumber.trim();
    if (!trimmed) throw new Error("accountNumber cannot be empty");
    patch.accountNumber = trimmed;
  }
  if (input.isPrimary !== undefined) {
    patch.isPrimary = input.isPrimary;
  }
  if (input.isActive !== undefined) {
    patch.isActive = input.isActive;
  }

  const updated = await db.transaction(async (tx) => {
    if (input.isPrimary === true) {
      await tx
        .update(partnerReceivingAccounts)
        .set({ isPrimary: false, updatedAt: new Date() })
        .where(
          and(
            eq(partnerReceivingAccounts.partnerType, existing.partnerType),
            eq(partnerReceivingAccounts.partnerId, existing.partnerId),
            ne(partnerReceivingAccounts.id, existing.id)
          )
        );
    }

    const [row] = await tx
      .update(partnerReceivingAccounts)
      .set(patch)
      .where(eq(partnerReceivingAccounts.id, existing.id))
      .returning();

    return row;
  });

  const detailFields = ["provider", "bankName", "accountHolderName", "accountNumber"] as const;
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const field of detailFields) {
    if (patch[field] !== undefined && patch[field] !== existing[field]) {
      changes[field] = { from: existing[field], to: updated[field] };
    }
  }

  await logAuditEvent({
    actorId: input.callerId,
    action: "partner.receiving_account_updated",
    targetType: existing.partnerType,
    targetId: existing.partnerId,
    metadata: {
      receivingAccountId: updated.id,
      isActive: updated.isActive,
      isPrimary: updated.isPrimary,
      changes,
    },
  });

  return updated;
}

export async function deletePartnerReceivingAccount(accountId: string, callerId: string) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(partnerReceivingAccounts)
    .where(eq(partnerReceivingAccounts.id, accountId))
    .limit(1);

  if (!existing) {
    throw new Error("Receiving account not found");
  }

  await assertPartnerExistsAndCanManage(existing.partnerType, existing.partnerId, callerId);

  await db.delete(partnerReceivingAccounts).where(eq(partnerReceivingAccounts.id, accountId));

  await logAuditEvent({
    actorId: callerId,
    action: "partner.receiving_account_deleted",
    targetType: existing.partnerType,
    targetId: existing.partnerId,
    metadata: {
      receivingAccountId: accountId,
      provider: existing.provider,
      accountHolderName: existing.accountHolderName,
      accountNumber: existing.accountNumber,
    },
  });
}
