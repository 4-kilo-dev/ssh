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
import { publishDataChanged } from "../../realtime/notify";
import { CATALOG_CACHE_TAGS, revalidateCatalogTag, withCatalogCache } from "@/lib/cache-tags";
import {
  ALLOWED_COMMISSION_BASIS,
  ALLOWED_COMMISSION_TYPES,
  ALLOWED_SETTLEMENT_MODES,
  validateBoundedInt,
  validateNonNegativeInt,
  validatePositiveInt,
} from "./helpers";

export async function getPlatformSettings(): Promise<PlatformSettings> {
  const row = await withCatalogCache(
    async () => {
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
    },
    ["platform-settings-default"],
    [CATALOG_CACHE_TAGS.platformSettings],
    120
  );

  return {
    ...row,
    updatedAt: new Date(row.updatedAt),
  };
}

export interface PublicSettlementConfig {
  defaultSettlementMode: SettlementMode;
  defaultCommissionType: CommissionType;
  defaultCommissionValue: number;
  annualVenueSubscriptionEtb: number;
  annualVendorSubscriptionEtb: number;
  premiumBoostPriceEtb: number;
  premiumBoostDurationDays: number;
  initialVenueCreditEtb: number;
  initialVendorCreditEtb: number;
  relistingFloorEtb: number;
  lowCreditThresholdEtb: number;
  minCreditTopupEtb: number;
  venueMinPriceFloorPct: number;
  vendorMinPriceFloorPct: number;
  checkoutHoldMinutes: number;
  paymentVerificationSlaHours: number;
  onboardingGraceDays: number;
  platformTelebirrMerchantCode: string;
  platformTelebirrPhone: string;
  platformCbeAccountNumber: string;
  platformCbeAccountHolder: string;
}

export async function getPublicSettlementConfig(): Promise<PublicSettlementConfig> {
  const s = await getPlatformSettings();
  return {
    defaultSettlementMode: s.defaultSettlementMode,
    defaultCommissionType: s.defaultCommissionType,
    defaultCommissionValue: s.defaultCommissionValue,
    annualVenueSubscriptionEtb: s.annualVenueSubscriptionEtb,
    annualVendorSubscriptionEtb: s.annualVendorSubscriptionEtb,
    premiumBoostPriceEtb: s.premiumBoostPriceEtb,
    premiumBoostDurationDays: s.premiumBoostDurationDays,
    initialVenueCreditEtb: s.initialVenueCreditEtb,
    initialVendorCreditEtb: s.initialVendorCreditEtb,
    relistingFloorEtb: s.relistingFloorEtb,
    lowCreditThresholdEtb: s.lowCreditThresholdEtb,
    minCreditTopupEtb: s.minCreditTopupEtb,
    venueMinPriceFloorPct: s.venueMinPriceFloorPct,
    vendorMinPriceFloorPct: s.vendorMinPriceFloorPct,
    checkoutHoldMinutes: s.checkoutHoldMinutes,
    paymentVerificationSlaHours: s.paymentVerificationSlaHours,
    onboardingGraceDays: s.onboardingGraceDays,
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
  initialVenueCreditEtb?: number;
  initialVendorCreditEtb?: number;
  relistingFloorEtb?: number;
  lowCreditThresholdEtb?: number;
  minCreditTopupEtb?: number;
  venueMinPriceFloorPct?: number;
  vendorMinPriceFloorPct?: number;
  checkoutHoldMinutes?: number;
  paymentVerificationSlaHours?: number;
  onboardingGraceDays?: number;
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

  if (updates.initialVenueCreditEtb !== undefined) {
    patch.initialVenueCreditEtb = validateNonNegativeInt(
      updates.initialVenueCreditEtb,
      "initialVenueCreditEtb"
    );
  }
  if (updates.initialVendorCreditEtb !== undefined) {
    patch.initialVendorCreditEtb = validateNonNegativeInt(
      updates.initialVendorCreditEtb,
      "initialVendorCreditEtb"
    );
  }
  if (updates.relistingFloorEtb !== undefined) {
    const val = validatePositiveInt(updates.relistingFloorEtb, "relistingFloorEtb");
    if (val <= 2000) {
      throw new Error("relistingFloorEtb must be strictly above 2000 ETB");
    }
    patch.relistingFloorEtb = val;
  }
  if (updates.lowCreditThresholdEtb !== undefined) {
    patch.lowCreditThresholdEtb = validateNonNegativeInt(
      updates.lowCreditThresholdEtb,
      "lowCreditThresholdEtb"
    );
  }
  if (updates.minCreditTopupEtb !== undefined) {
    patch.minCreditTopupEtb = validatePositiveInt(
      updates.minCreditTopupEtb,
      "minCreditTopupEtb"
    );
  }
  if (updates.venueMinPriceFloorPct !== undefined) {
    patch.venueMinPriceFloorPct = validateBoundedInt(
      updates.venueMinPriceFloorPct,
      "venueMinPriceFloorPct",
      1,
      100
    );
  }
  if (updates.vendorMinPriceFloorPct !== undefined) {
    patch.vendorMinPriceFloorPct = validateBoundedInt(
      updates.vendorMinPriceFloorPct,
      "vendorMinPriceFloorPct",
      1,
      100
    );
  }
  if (updates.checkoutHoldMinutes !== undefined) {
    patch.checkoutHoldMinutes = validateBoundedInt(
      updates.checkoutHoldMinutes,
      "checkoutHoldMinutes",
      1,
      60
    );
  }
  if (updates.paymentVerificationSlaHours !== undefined) {
    patch.paymentVerificationSlaHours = validateBoundedInt(
      updates.paymentVerificationSlaHours,
      "paymentVerificationSlaHours",
      1,
      168
    );
  }
  if (updates.onboardingGraceDays !== undefined) {
    patch.onboardingGraceDays = validateBoundedInt(
      updates.onboardingGraceDays,
      "onboardingGraceDays",
      0,
      730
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

  revalidateCatalogTag(CATALOG_CACHE_TAGS.platformSettings);

  await logAuditEvent({
    actorId: callerId,
    action: "platform.settings_updated",
    targetType: "platform_settings",
    targetId: "default",
    metadata: { fields: Object.keys(updates) },
  });

  publishDataChanged({
    domains: ["admin", "venues", "vendors"],
    includeAdmins: true,
    includePublic: true,
  }).catch(() => {});

  return updated;
}
