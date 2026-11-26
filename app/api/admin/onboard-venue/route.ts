import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { isPlatformOpsRole, onboardPartnerVenue } from "@/lib/services/venue-staff-service";

/**
 * POST /api/admin/onboard-venue
 * Workflow A & Concierge Onboarding:
 * Super Admin or Ops Admin onboards a new partner venue.
 * In 'concierge_managed' mode, managerPhone is optional and venue defaults to 'draft'.
 */
export async function POST(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error || "Authentication required" }, { status: auth.status });
    }

    if (!isPlatformOpsRole(auth.account.role)) {
      return NextResponse.json(
        { error: "Forbidden: Operations or Super Admin access required" },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const {
      venueName,
      area,
      type,
      description,
      contactPhone,
      contactEmail,
      policies,
      managementMode,
      listingStatus,
      startingPriceEtb,
      depositType,
      depositValue,
      managerName,
      managerPhone,
      managerTitle,
    } = body;

    if (!venueName || !area || !type) {
      return NextResponse.json(
        { error: "venueName, area, and type are required" },
        { status: 400 }
      );
    }

    if (
      managementMode !== "concierge_managed" &&
      (!managerPhone || typeof managerPhone !== "string" || !managerPhone.trim())
    ) {
      return NextResponse.json(
        { error: "Manager mobile phone number is required unless managementMode is concierge_managed" },
        { status: 400 }
      );
    }

    const result = await onboardPartnerVenue({
      venueName,
      area,
      type,
      description,
      contactPhone,
      contactEmail,
      policies,
      managementMode,
      listingStatus,
      startingPriceEtb: startingPriceEtb !== undefined ? Number(startingPriceEtb) : undefined,
      depositType,
      depositValue: depositValue !== undefined ? Number(depositValue) : undefined,
      managerName: managerName || "Lead Venue Manager",
      managerPhone: typeof managerPhone === "string" ? managerPhone : undefined,
      managerTitle,
      callerId: auth.account.id,
      callerRole: auth.account.role,
    });

    return NextResponse.json({ status: "ok", ...result }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to onboard partner venue";
    const status = message.includes("Unauthorized") || message.includes("Forbidden") ? 403 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
