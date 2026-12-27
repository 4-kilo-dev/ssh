import { and, eq } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  vendors,
  type CommissionBasis,
  type CommissionType,
  type PartnerType,
  type PaymentProvider,
  type PayoutAccountProvider,
  type SettlementMode,
} from "../../db/schema";
import { checkVenueAccess, isPlatformOpsRole } from "../venue-staff-service";

export const ALLOWED_SETTLEMENT_MODES = new Set<SettlementMode>([
  "platform_collected",
  "direct_to_venue",
  "gateway_split",
]);

export const ALLOWED_COMMISSION_TYPES = new Set<CommissionType>(["percentage", "fixed"]);
export const ALLOWED_COMMISSION_BASIS = new Set<CommissionBasis>(["payment", "subtotal"]);

export const ALLOWED_PROVIDERS = new Set<PaymentProvider>([
  "telebirr",
  "cbe",
  "bank_transfer",
  "gateway_split",
  "awash",
  "abyssinia",
  "dashen",
  "other_bank",
]);

export const ALLOWED_PAYOUT_ACCOUNT_PROVIDERS = new Set<PayoutAccountProvider>([
  "cbe",
  "telebirr",
  "awash",
  "abyssinia",
  "dashen",
  "other_bank",
]);

export function getBaseAppUrl(): string {
  return (process.env.TELEGRAM_WEBAPP_URL || "https://yabota.et").replace(/\/+$/, "");
}

export function getWebhookSecret(): string {
  const configured = process.env.PAYMENT_WEBHOOK_SECRET || process.env.AUTH_SECRET;
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") {
    throw new Error("PAYMENT_WEBHOOK_SECRET must be configured in production");
  }
  return "yabota-dev-webhook-secret";
}

export function validateNonNegativeInt(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error(`${field} must be a non-negative whole-Birr integer`);
  }
  return value;
}

export function validatePositiveInt(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new Error(`${field} must be a positive whole-Birr integer`);
  }
  return value;
}

export function validateBoundedInt(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${field} must be a whole integer between ${min} and ${max}`);
  }
  return value;
}

export async function authorizePartnerBillingAccess(
  partnerType: PartnerType,
  partnerId: string,
  callerId: string
): Promise<boolean> {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller) return false;
  if (isPlatformOpsRole(caller.role)) return true;

  if (partnerType === "venue") {
    const access = await checkVenueAccess(partnerId, callerId, "manager");
    return access.authorized;
  }

  const [vendor] = await db
    .select()
    .from(vendors)
    .where(and(eq(vendors.id, partnerId)))
    .limit(1);
  return Boolean(vendor && vendor.ownerId === callerId);
}
