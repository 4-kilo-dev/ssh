import { and, eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { getPlatformSettings } from "./settlement/settings";
import {
  accounts,
  platformSettings,
  subscriptions,
  type PartnerType,
  type Subscription,
  type SubscriptionStatus,
} from "../db/schema";

export class SubscriptionLockedError extends Error {
  readonly code = "SUBSCRIPTION_LOCKED";
  readonly statusCode = 403;
  readonly partnerType: PartnerType;
  readonly partnerId: string;
  readonly effectiveStatus: SubscriptionStatus;
  readonly annualFeeEtb: number;

  constructor(params: {
    partnerType: PartnerType;
    partnerId: string;
    effectiveStatus: SubscriptionStatus;
    annualFeeEtb: number;
  }) {
    super(
      `SUBSCRIPTION_LOCKED: Your annual subscription (${params.effectiveStatus}) must be paid (ETB ${params.annualFeeEtb.toLocaleString()}) to access platform tools and listing visibility.`
    );
    this.name = "SubscriptionLockedError";
    this.partnerType = params.partnerType;
    this.partnerId = params.partnerId;
    this.effectiveStatus = params.effectiveStatus;
    this.annualFeeEtb = params.annualFeeEtb;
  }
}

export function isSubscriptionLockedError(err: unknown): err is SubscriptionLockedError {
  return (
    err instanceof SubscriptionLockedError ||
    (err instanceof Error && err.message.startsWith("SUBSCRIPTION_LOCKED:"))
  );
}

type DbOrTx = Pick<ReturnType<typeof getDb>, "select" | "insert" | "update">;

async function getSettingsRow(executor: DbOrTx) {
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
  return created;
}

export async function ensurePartnerOnboardingSubscription(
  partnerType: PartnerType,
  partnerId: string,
  tx?: DbOrTx
): Promise<Subscription> {
  const executor = tx ?? getDb();
  const [existing] = await executor
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.partnerType, partnerType), eq(subscriptions.partnerId, partnerId)))
    .limit(1);

  if (existing) return existing;

  const settings = tx ? await getSettingsRow(executor) : await getPlatformSettings();
  const annualFeeEtb =
    partnerType === "venue"
      ? (settings?.annualVenueSubscriptionEtb ?? 12000)
      : (settings?.annualVendorSubscriptionEtb ?? 6000);
  const graceDays = settings?.onboardingGraceDays ?? 120;
  const now = new Date();
  const periodEnd = new Date(now.getTime() + graceDays * 24 * 3600 * 1000);

  await executor
    .insert(subscriptions)
    .values({
      partnerType,
      partnerId,
      status: graceDays > 0 ? "onboarding_grace" : "past_due",
      annualFeeEtb,
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
    })
    .onConflictDoNothing();

  const [created] = await executor
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.partnerType, partnerType), eq(subscriptions.partnerId, partnerId)))
    .limit(1);

  if (!created) {
    throw new Error("Failed to initialize partner onboarding subscription");
  }
  return created;
}

export async function getEffectivePartnerSubscription(
  partnerType: PartnerType,
  partnerId: string
): Promise<{
  subscription: Subscription | null;
  effectiveStatus: SubscriptionStatus | "none";
  isLocked: boolean;
  annualFeeEtb: number;
}> {
  const db = getDb();
  const [[sub], settings] = await Promise.all([
    db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.partnerType, partnerType), eq(subscriptions.partnerId, partnerId)))
      .limit(1),
    getPlatformSettings(),
  ]);
  const defaultFee =
    partnerType === "venue"
      ? (settings?.annualVenueSubscriptionEtb ?? 12000)
      : (settings?.annualVendorSubscriptionEtb ?? 6000);

  if (!sub) {
    return {
      subscription: null,
      effectiveStatus: "none",
      isLocked: false,
      annualFeeEtb: defaultFee,
    };
  }

  let current = sub;
  const now = new Date();

  if (
    (current.status === "active" || current.status === "onboarding_grace") &&
    current.currentPeriodEnd.getTime() < now.getTime()
  ) {
    const [updated] = await db
      .update(subscriptions)
      .set({ status: "past_due", updatedAt: now })
      .where(eq(subscriptions.id, current.id))
      .returning();
    if (updated) {
      current = updated;
    } else {
      current = { ...current, status: "past_due" };
    }
  }

  const isLocked = current.status === "past_due" || current.status === "suspended";
  return {
    subscription: current,
    effectiveStatus: current.status,
    isLocked,
    annualFeeEtb: current.annualFeeEtb || defaultFee,
  };
}

export async function assertPartnerSubscriptionUnlocked(
  partnerType: PartnerType,
  partnerId: string,
  callerRole?: string | null
): Promise<void> {
  if (callerRole === "super_admin" || callerRole === "ops_admin") {
    return;
  }

  const state = await getEffectivePartnerSubscription(partnerType, partnerId);
  if (state.isLocked) {
    throw new SubscriptionLockedError({
      partnerType,
      partnerId,
      effectiveStatus: state.effectiveStatus as SubscriptionStatus,
      annualFeeEtb: state.annualFeeEtb,
    });
  }
}

export async function assertPartnerSubscriptionUnlockedForAccount(
  partnerType: PartnerType,
  partnerId: string,
  callerId: string
): Promise<void> {
  const db = getDb();
  const [caller] = await db
    .select({ role: accounts.role })
    .from(accounts)
    .where(eq(accounts.id, callerId))
    .limit(1);
  await assertPartnerSubscriptionUnlocked(partnerType, partnerId, caller?.role);
}
