import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { isPlatformOpsRole } from "@/lib/services/venue-staff-service";
import {
  getPlatformSettings,
  getPublicSettlementConfig,
  updatePlatformSettings,
} from "@/lib/services/settlement-service";

export async function GET(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    if (isPlatformOpsRole(auth.account.role)) {
      const settings = await getPlatformSettings();
      return NextResponse.json({ status: "ok", settings, fullAccess: true });
    }

    const publicConfig = await getPublicSettlementConfig();
    return NextResponse.json({ status: "ok", settings: publicConfig, fullAccess: false });
  } catch (err: any) {
    console.error("[/api/admin/settlement-settings]", err);
    return NextResponse.json(
      { error: "Failed to load settlement settings" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (auth.account.role !== "super_admin") {
    return NextResponse.json(
      { error: "Forbidden: super_admin required to modify platform settlement settings" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const numericFields = [
      "defaultCommissionValue",
      "annualVenueSubscriptionEtb",
      "annualVendorSubscriptionEtb",
      "premiumBoostPriceEtb",
      "premiumBoostDurationDays",
      "initialVenueCreditEtb",
      "initialVendorCreditEtb",
      "relistingFloorEtb",
      "lowCreditThresholdEtb",
      "minCreditTopupEtb",
      "venueMinPriceFloorPct",
      "vendorMinPriceFloorPct",
      "checkoutHoldMinutes",
      "paymentVerificationSlaHours",
      "onboardingGraceDays",
    ] as const;

    const payload: Record<string, any> = { ...body };
    for (const f of numericFields) {
      if (payload[f] !== undefined && payload[f] !== "") {
        payload[f] = Number(payload[f]);
      }
    }

    const settings = await updatePlatformSettings(auth.account.id, payload);
    return NextResponse.json({ status: "ok", settings });
  } catch (err: any) {
    const msg = err.message || "Failed to update platform settings";
    const status = msg.includes("Unauthorized") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
