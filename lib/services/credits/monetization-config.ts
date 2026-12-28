import { and, asc, eq } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  categoryMonetizationConfigs,
  platformSettings,
  vendors,
  venues,
  type CategoryMonetizationConfig,
  type CommissionType,
  type PartnerType,
  type PlatformSettings,
} from "../../db/schema";
import { CATALOG_CACHE_TAGS, revalidateCatalogTag, withCatalogCache } from "@/lib/cache-tags";
import { logAuditEvent } from "../audit-service";
import { getPlatformSettings } from "../settlement/settings";

export type DbOrTx = Pick<
  ReturnType<typeof getDb>,
  "select" | "insert" | "update" | "delete" | "execute"
>;

export async function loadSettings(executor: DbOrTx): Promise<PlatformSettings> {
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

async function getCachedCategoryConfigs(
  partnerType: PartnerType
): Promise<CategoryMonetizationConfig[]> {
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

export async function resolvePartnerMonetizationConfig(
  partnerType: PartnerType,
  partnerId: string,
  tx?: DbOrTx
): Promise<ResolvedPartnerMonetizationConfig> {
  const executor = tx ?? getDb();
  const settingsPromise = tx ? loadSettings(tx) : getPlatformSettings();

  if (partnerType === "venue") {
    const [settings, [venue]] = await Promise.all([
      settingsPromise,
      executor.select().from(venues).where(eq(venues.id, partnerId)).limit(1),
    ]);
    if (!venue) throw new Error("Venue not found");

    return buildMonetizationResolution(
      partnerType,
      venue.type,
      venue.commissionTypeOverride ?? null,
      venue.commissionValueOverride ?? null,
      venue.minPriceFloorPctOverride ?? null,
      settings,
      tx
    );
  } else {
    const [settings, [vendor]] = await Promise.all([
      settingsPromise,
      executor.select().from(vendors).where(eq(vendors.id, partnerId)).limit(1),
    ]);
    if (!vendor) throw new Error("Vendor not found");

    return buildMonetizationResolution(
      partnerType,
      vendor.category,
      vendor.commissionTypeOverride ?? null,
      vendor.commissionValueOverride ?? null,
      vendor.minPriceFloorPctOverride ?? null,
      settings,
      tx
    );
  }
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
  if (
    !Number.isInteger(input.minPriceFloorPct) ||
    input.minPriceFloorPct < 1 ||
    input.minPriceFloorPct > 100
  ) {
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
