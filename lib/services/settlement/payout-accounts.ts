import { and, desc, eq, ne } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  partnerReceivingAccounts,
  venuePayoutAccounts,
  venues,
  type PayoutAccountProvider,
  type VenuePayoutAccount,
} from "../../db/schema";
import { checkVenueAccess, isPlatformOpsRole } from "../venue-staff-service";
import { logAuditEvent } from "../audit-service";
import { ALLOWED_PAYOUT_ACCOUNT_PROVIDERS } from "./helpers";
import { PROVIDER_DISPLAY_LABELS } from "../receiving-account-service";

export async function listVenuePayoutAccounts(venueId: string): Promise<VenuePayoutAccount[]> {
  const db = getDb();
  return await db
    .select()
    .from(venuePayoutAccounts)
    .where(eq(venuePayoutAccounts.venueId, venueId))
    .orderBy(
      desc(venuePayoutAccounts.isPrimary),
      desc(venuePayoutAccounts.verified),
      desc(venuePayoutAccounts.createdAt)
    );
}

export interface CreateVenuePayoutAccountInput {
  venueId: string;
  callerId: string;
  provider: PayoutAccountProvider;
  accountHolderName: string;
  accountNumber: string;
  merchantCode?: string | null;
  gatewayProvider?: string | null;
  gatewaySubaccountId?: string | null;
  isPrimary?: boolean;
  verified?: boolean;
}

export async function createVenuePayoutAccount(
  input: CreateVenuePayoutAccountInput
): Promise<VenuePayoutAccount> {
  const db = getDb();
  const [venue] = await db.select().from(venues).where(eq(venues.id, input.venueId)).limit(1);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller) {
    throw new Error("Caller account not found");
  }

  const isOps = isPlatformOpsRole(caller.role);
  const access = await checkVenueAccess(input.venueId, input.callerId, "owner");
  if (!access.authorized) {
    throw new Error("Unauthorized: only venue owners or concierge staff can add payout accounts");
  }

  if (!ALLOWED_PAYOUT_ACCOUNT_PROVIDERS.has(input.provider)) {
    throw new Error(
      "Provider must be 'cbe', 'telebirr', 'awash', 'abyssinia', 'dashen', or 'other_bank'"
    );
  }

  const accountHolderName = input.accountHolderName?.trim();
  const accountNumber = input.accountNumber?.trim();
  if (!accountHolderName || !accountNumber) {
    throw new Error("accountHolderName and accountNumber are required");
  }

  if ((input.verified !== undefined || input.gatewaySubaccountId !== undefined || input.gatewayProvider !== undefined) && !isOps) {
    throw new Error("Unauthorized: only Yabota ops or super_admin can verify accounts or set gateway split subaccounts");
  }

  const isPrimary = input.isPrimary ?? true;
  const verified = isOps && input.verified === true;

  const created = await db.transaction(async (tx) => {
    if (isPrimary) {
      await tx
        .update(venuePayoutAccounts)
        .set({ isPrimary: false, updatedAt: new Date() })
        .where(eq(venuePayoutAccounts.venueId, input.venueId));
    }

    const [row] = await tx
      .insert(venuePayoutAccounts)
      .values({
        venueId: input.venueId,
        provider: input.provider,
        accountHolderName,
        accountNumber,
        merchantCode: input.merchantCode?.trim() || null,
        gatewayProvider: isOps ? input.gatewayProvider?.trim() || null : null,
        gatewaySubaccountId: isOps ? input.gatewaySubaccountId?.trim() || null : null,
        isPrimary,
        verified,
        verifiedById: verified ? input.callerId : null,
      })
      .returning();

    if (row.isPrimary) {
      await tx
        .update(partnerReceivingAccounts)
        .set({ isPrimary: false, updatedAt: new Date() })
        .where(
          and(
            eq(partnerReceivingAccounts.partnerType, "venue"),
            eq(partnerReceivingAccounts.partnerId, input.venueId),
            ne(partnerReceivingAccounts.id, row.id)
          )
        );
    }

    await tx
      .insert(partnerReceivingAccounts)
      .values({
        id: row.id,
        partnerType: "venue",
        partnerId: input.venueId,
        provider: row.provider,
        bankName: PROVIDER_DISPLAY_LABELS[row.provider] ?? row.provider,
        accountHolderName: row.accountHolderName,
        accountNumber: row.accountNumber,
        isPrimary: row.isPrimary,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: partnerReceivingAccounts.id,
        set: {
          provider: row.provider,
          bankName: PROVIDER_DISPLAY_LABELS[row.provider] ?? row.provider,
          accountHolderName: row.accountHolderName,
          accountNumber: row.accountNumber,
          isPrimary: row.isPrimary,
          updatedAt: new Date(),
        },
      });

    return row;
  });

  await logAuditEvent({
    actorId: input.callerId,
    action: "venue.payout_account_created",
    targetType: "venue_payout_account",
    targetId: created.id,
    metadata: {
      venueId: input.venueId,
      provider: created.provider,
      verified: created.verified,
      hasGatewaySubaccount: Boolean(created.gatewaySubaccountId),
    },
  });

  return created;
}

export interface UpdateVenuePayoutAccountInput {
  venueId: string;
  accountId: string;
  callerId: string;
  provider?: PayoutAccountProvider;
  accountHolderName?: string;
  accountNumber?: string;
  merchantCode?: string | null;
  gatewayProvider?: string | null;
  gatewaySubaccountId?: string | null;
  isPrimary?: boolean;
  verified?: boolean;
}

export async function updateVenuePayoutAccount(
  input: UpdateVenuePayoutAccountInput
): Promise<VenuePayoutAccount> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(venuePayoutAccounts)
    .where(
      and(
        eq(venuePayoutAccounts.id, input.accountId),
        eq(venuePayoutAccounts.venueId, input.venueId)
      )
    )
    .limit(1);

  if (!existing) {
    throw new Error("Payout account not found");
  }

  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller) {
    throw new Error("Caller account not found");
  }

  const isOps = isPlatformOpsRole(caller.role);
  const access = await checkVenueAccess(input.venueId, input.callerId, "owner");
  if (!access.authorized) {
    throw new Error("Unauthorized: only venue owners or concierge staff can update payout accounts");
  }

  if ((input.verified !== undefined || input.gatewaySubaccountId !== undefined || input.gatewayProvider !== undefined) && !isOps) {
    throw new Error("Unauthorized: only Yabota ops or super_admin can verify payout accounts or set gateway split subaccounts");
  }

  const patch: Partial<typeof venuePayoutAccounts.$inferInsert> = {
    updatedAt: new Date(),
  };

  let sensitiveDetailsChanged = false;

  if (input.provider !== undefined) {
    if (!ALLOWED_PAYOUT_ACCOUNT_PROVIDERS.has(input.provider)) {
      throw new Error("Provider must be 'cbe' or 'telebirr'");
    }
    patch.provider = input.provider;
    if (input.provider !== existing.provider) sensitiveDetailsChanged = true;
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
    if (trimmed !== existing.accountNumber) sensitiveDetailsChanged = true;
  }

  if (input.merchantCode !== undefined) {
    const trimmed = typeof input.merchantCode === "string" ? input.merchantCode.trim() : null;
    patch.merchantCode = trimmed || null;
    if ((trimmed || null) !== existing.merchantCode) sensitiveDetailsChanged = true;
  }

  if (isOps) {
    if (input.gatewayProvider !== undefined) {
      patch.gatewayProvider =
        typeof input.gatewayProvider === "string" ? input.gatewayProvider.trim() || null : null;
    }
    if (input.gatewaySubaccountId !== undefined) {
      patch.gatewaySubaccountId =
        typeof input.gatewaySubaccountId === "string"
          ? input.gatewaySubaccountId.trim() || null
          : null;
    }
    if (input.verified !== undefined) {
      patch.verified = input.verified;
      patch.verifiedById = input.verified ? input.callerId : null;
    }
  } else if (sensitiveDetailsChanged) {
    patch.verified = false;
    patch.verifiedById = null;
  }

  if (input.isPrimary !== undefined) {
    patch.isPrimary = input.isPrimary;
  }

  const updated = await db.transaction(async (tx) => {
    if (patch.isPrimary === true) {
      await tx
        .update(venuePayoutAccounts)
        .set({ isPrimary: false, updatedAt: new Date() })
        .where(
          and(
            eq(venuePayoutAccounts.venueId, input.venueId),
            ne(venuePayoutAccounts.id, input.accountId)
          )
        );
    }

    const [row] = await tx
      .update(venuePayoutAccounts)
      .set(patch)
      .where(eq(venuePayoutAccounts.id, input.accountId))
      .returning();

    if (row.isPrimary) {
      await tx
        .update(partnerReceivingAccounts)
        .set({ isPrimary: false, updatedAt: new Date() })
        .where(
          and(
            eq(partnerReceivingAccounts.partnerType, "venue"),
            eq(partnerReceivingAccounts.partnerId, input.venueId),
            ne(partnerReceivingAccounts.id, row.id)
          )
        );
    }

    await tx
      .insert(partnerReceivingAccounts)
      .values({
        id: row.id,
        partnerType: "venue",
        partnerId: input.venueId,
        provider: row.provider,
        bankName: PROVIDER_DISPLAY_LABELS[row.provider] ?? row.provider,
        accountHolderName: row.accountHolderName,
        accountNumber: row.accountNumber,
        isPrimary: row.isPrimary,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: partnerReceivingAccounts.id,
        set: {
          provider: row.provider,
          bankName: PROVIDER_DISPLAY_LABELS[row.provider] ?? row.provider,
          accountHolderName: row.accountHolderName,
          accountNumber: row.accountNumber,
          isPrimary: row.isPrimary,
          updatedAt: new Date(),
        },
      });

    return row;
  });

  await logAuditEvent({
    actorId: input.callerId,
    action: "venue.payout_account_updated",
    targetType: "venue_payout_account",
    targetId: updated.id,
    metadata: {
      venueId: input.venueId,
      verified: updated.verified,
      hasGatewaySubaccount: Boolean(updated.gatewaySubaccountId),
    },
  });

  return updated;
}

export async function deleteVenuePayoutAccount(
  venueId: string,
  accountId: string,
  callerId: string
): Promise<void> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(venuePayoutAccounts)
    .where(
      and(
        eq(venuePayoutAccounts.id, accountId),
        eq(venuePayoutAccounts.venueId, venueId)
      )
    )
    .limit(1);

  if (!existing) {
    throw new Error("Payout account not found");
  }

  const access = await checkVenueAccess(venueId, callerId, "owner");
  if (!access.authorized) {
    throw new Error("Unauthorized: only venue owners or super admin can delete payout accounts");
  }

  await db.delete(venuePayoutAccounts).where(eq(venuePayoutAccounts.id, accountId));
  await db.delete(partnerReceivingAccounts).where(eq(partnerReceivingAccounts.id, accountId));

  await logAuditEvent({
    actorId: callerId,
    action: "venue.payout_account_deleted",
    targetType: "venue_payout_account",
    targetId: accountId,
    metadata: { venueId },
  });
}
