import { eq } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  platformSettings,
  type CommissionBasis,
  type CommissionType,
  type PlatformSettings,
  type SettlementMode,
} from "../../db/schema";
import { logAuditEvent } from "../audit-service";
import {
  ALLOWED_COMMISSION_BASIS,
  ALLOWED_COMMISSION_TYPES,
  ALLOWED_SETTLEMENT_MODES,
  validateNonNegativeInt,
  validatePositiveInt,
} from "./helpers";

export async function getPlatformSettings(): Promise<PlatformSettings> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.id, "default"))
    .limit(1);

  if (existing) {
    return existing;
  }

  await db
    .insert(platformSettings)
    .values({ id: "default" })
    .onConflictDoNothing();

  const [created] = await db
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.id, "default"))
    .limit(1);

  if (!created) {
    throw new Error("Failed to initialize default platform settings");
  }
  return created;
}

export interface PublicSettlementConfig {
  defaultSettlementMode: SettlementMode;
  annualVenueSubscriptionEtb: number;
  annualVendorSubscriptionEtb: number;
  premiumBoostPriceEtb: number;
  premiumBoostDurationDays: number;
  platformTelebirrMerchantCode: string;
  platformTelebirrPhone: string;
  platformCbeAccountNumber: string;
  platformCbeAccountHolder: string;
}

export async function getPublicSettlementConfig(): Promise<PublicSettlementConfig> {
  const s = await getPlatformSettings();
  return {
    defaultSettlementMode: s.defaultSettlementMode,
    annualVenueSubscriptionEtb: s.annualVenueSubscriptionEtb,
    annualVendorSubscriptionEtb: s.annualVendorSubscriptionEtb,
    premiumBoostPriceEtb: s.premiumBoostPriceEtb,
    premiumBoostDurationDays: s.premiumBoostDurationDays,
    platformTelebirrMerchantCode: s.platformTelebirrMerchantCode,
    platformTelebirrPhone: s.platformTelebirrPhone,
    platformCbeAccountNumber: s.platformCbeAccountNumber,
    platformCbeAccountHolder: s.platformCbeAccountHolder,
  };
}

export interface UpdatePlatformSettingsInput {
  defaultSettlementMode?: SettlementMode;
  defaultCommissionType?: CommissionType;
  defaultCommissionValue?: number;
  defaultCommissionBasis?: CommissionBasis;
  annualVenueSubscriptionEtb?: number;
  annualVendorSubscriptionEtb?: number;
  premiumBoostPriceEtb?: number;
  premiumBoostDurationDays?: number;
  platformTelebirrMerchantCode?: string;
  platformTelebirrPhone?: string;
  platformCbeAccountNumber?: string;
  platformCbeAccountHolder?: string;
}

export async function updatePlatformSettings(
  callerId: string,
  updates: UpdatePlatformSettingsInput
): Promise<PlatformSettings> {
  const db = getDb();
  const [caller] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, callerId))
    .limit(1);

  if (!caller || caller.role !== "super_admin") {
    throw new Error("Unauthorized: super_admin required to modify platform settlement settings");
  }

  const current = await getPlatformSettings();
  const patch: Partial<typeof platformSettings.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (updates.defaultSettlementMode !== undefined) {
    if (!ALLOWED_SETTLEMENT_MODES.has(updates.defaultSettlementMode)) {
      throw new Error("Invalid defaultSettlementMode");
    }
    patch.defaultSettlementMode = updates.defaultSettlementMode;
  }

  if (updates.defaultCommissionType !== undefined) {
    if (!ALLOWED_COMMISSION_TYPES.has(updates.defaultCommissionType)) {
      throw new Error("Invalid defaultCommissionType");
    }
    patch.defaultCommissionType = updates.defaultCommissionType;
  }

  if (updates.defaultCommissionValue !== undefined) {
    patch.defaultCommissionValue = validateNonNegativeInt(
      updates.defaultCommissionValue,
      "defaultCommissionValue"
    );
  }

  const effectiveType = patch.defaultCommissionType ?? current.defaultCommissionType;
  const effectiveValue = patch.defaultCommissionValue ?? current.defaultCommissionValue;
  if (effectiveType === "percentage" && effectiveValue > 100) {
    throw new Error("Percentage commission value cannot exceed 100");
  }

  if (updates.defaultCommissionBasis !== undefined) {
    if (!ALLOWED_COMMISSION_BASIS.has(updates.defaultCommissionBasis)) {
      throw new Error("Invalid defaultCommissionBasis");
    }
    patch.defaultCommissionBasis = updates.defaultCommissionBasis;
  }

  if (updates.annualVenueSubscriptionEtb !== undefined) {
    patch.annualVenueSubscriptionEtb = validateNonNegativeInt(
      updates.annualVenueSubscriptionEtb,
      "annualVenueSubscriptionEtb"
    );
  }
  if (updates.annualVendorSubscriptionEtb !== undefined) {
    patch.annualVendorSubscriptionEtb = validateNonNegativeInt(
      updates.annualVendorSubscriptionEtb,
      "annualVendorSubscriptionEtb"
    );
  }
  if (updates.premiumBoostPriceEtb !== undefined) {
    patch.premiumBoostPriceEtb = validateNonNegativeInt(
      updates.premiumBoostPriceEtb,
      "premiumBoostPriceEtb"
    );
  }
  if (updates.premiumBoostDurationDays !== undefined) {
    patch.premiumBoostDurationDays = validatePositiveInt(
      updates.premiumBoostDurationDays,
      "premiumBoostDurationDays"
    );
  }

  if (typeof updates.platformTelebirrMerchantCode === "string") {
    const val = updates.platformTelebirrMerchantCode.trim();
    if (!val) throw new Error("platformTelebirrMerchantCode cannot be empty");
    patch.platformTelebirrMerchantCode = val;
  }
  if (typeof updates.platformTelebirrPhone === "string") {
    const val = updates.platformTelebirrPhone.trim();
    if (!val) throw new Error("platformTelebirrPhone cannot be empty");
    patch.platformTelebirrPhone = val;
  }
  if (typeof updates.platformCbeAccountNumber === "string") {
    const val = updates.platformCbeAccountNumber.trim();
    if (!val) throw new Error("platformCbeAccountNumber cannot be empty");
    patch.platformCbeAccountNumber = val;
  }
  if (typeof updates.platformCbeAccountHolder === "string") {
    const val = updates.platformCbeAccountHolder.trim();
    if (!val) throw new Error("platformCbeAccountHolder cannot be empty");
    patch.platformCbeAccountHolder = val;
  }

  const [updated] = await db
    .update(platformSettings)
    .set(patch)
    .where(eq(platformSettings.id, "default"))
    .returning();

  await logAuditEvent({
    actorId: callerId,
    action: "platform.settings_updated",
    targetType: "platform_settings",
    targetId: "default",
    metadata: { fields: Object.keys(updates) },
  });

  return updated;
}
