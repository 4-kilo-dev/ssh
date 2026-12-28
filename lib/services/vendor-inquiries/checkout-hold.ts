import { eq } from "drizzle-orm";
import { getDb } from "../../db/client";
import { vendorInquiries, vendors, type VendorInquiry } from "../../db/schema";
import { resolvePartnerMonetizationConfig } from "../credit-service";
import { listPartnerReceivingAccounts } from "../receiving-account-service";
import { getPlatformSettings } from "../settlement/settings";
import { assertVendorPubliclyOpen, hydrateVendorInquiries } from "./hydration";
import { createVendorInquiry } from "./mutations";

export async function initiateVendorCheckoutHold(input: {
  callerId: string;
  vendorInquiryId?: string | null;
  vendorId?: string | null;
  eventDate?: string | null;
  detail?: string | null;
}) {
  const db = getDb();
  const settings = await getPlatformSettings();
  const holdMinutes = settings.checkoutHoldMinutes ?? 30;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + holdMinutes * 60_000);

  let inquiryRow: VendorInquiry | null = null;
  if (input.vendorInquiryId) {
    const [found] = await db
      .select()
      .from(vendorInquiries)
      .where(eq(vendorInquiries.id, input.vendorInquiryId))
      .limit(1);
    if (!found) throw new Error("Vendor inquiry not found");
    if (found.customerId !== input.callerId) {
      const [v] = await db
        .select({ ownerId: vendors.ownerId })
        .from(vendors)
        .where(eq(vendors.id, found.vendorId))
        .limit(1);
      if (v?.ownerId !== input.callerId) {
        throw new Error("Forbidden: not authorized for this vendor inquiry");
      }
    }
    inquiryRow = found;
  }

  const targetVendorId = inquiryRow?.vendorId ?? input.vendorId;
  if (!targetVendorId) {
    throw new Error("vendorInquiryId or vendorId is required");
  }

  const [vendor] = await db
    .select()
    .from(vendors)
    .where(eq(vendors.id, targetVendorId))
    .limit(1);
  if (!vendor || vendor.status !== "active" || vendor.applicationStatus !== "approved") {
    throw new Error("Vendor is not currently active for payments");
  }

  await assertVendorPubliclyOpen(vendor.id);

  const receivingAccounts = await listPartnerReceivingAccounts("vendor", vendor.id, false);
  if (receivingAccounts.length === 0) {
    throw new Error("This vendor has not configured a receiving bank or Telebirr account yet");
  }

  if (!inquiryRow) {
    const created = await createVendorInquiry({
      customerId: input.callerId,
      vendorId: vendor.id,
      eventDate: input.eventDate,
      detail: input.detail?.trim() || "Direct payment checkout started",
    });
    const [fresh] = await db
      .select()
      .from(vendorInquiries)
      .where(eq(vendorInquiries.id, created.id))
      .limit(1);
    inquiryRow = fresh;
  }

  const [updated] = await db
    .update(vendorInquiries)
    .set({
      checkoutHoldExpiresAt: expiresAt,
      updatedAt: now,
    })
    .where(eq(vendorInquiries.id, inquiryRow.id))
    .returning();

  const config = await resolvePartnerMonetizationConfig("vendor", vendor.id);
  const referencePriceEtb = Math.max(
    updated.quotedTotalEtb ?? 0,
    vendor.startingPriceEtb ?? 0
  );
  const minAgreedTotalEtb =
    referencePriceEtb > 0
      ? Math.ceil((referencePriceEtb * config.minPriceFloorPct) / 100)
      : 1;

  const [hydrated] = await hydrateVendorInquiries([updated], {
    id: input.callerId,
    role: "user",
  });

  return {
    partnerType: "vendor" as const,
    holdMinutes,
    holdExpiresAt: updated.checkoutHoldExpiresAt,
    inquiry: hydrated,
    receivingAccounts,
    priceFloor: {
      referencePriceEtb,
      minPriceFloorPct: config.minPriceFloorPct,
      minAgreedTotalEtb,
      commissionType: config.commissionType,
      commissionValue: config.commissionValue,
    },
  };
}
