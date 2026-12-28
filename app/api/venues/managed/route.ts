import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { ensurePartnerCreditWallet } from "@/lib/services/credit-service";
import { getEffectivePartnerSubscription } from "@/lib/services/subscription-guard";
import {
  checkVenueAccess,
  isPlatformOpsRole,
  listAllVenuesForOps,
  listVenuesForAccount,
  listVenueStaff,
} from "@/lib/services/venue-staff-service";

/**
 * GET /api/venues/managed
 * Returns the venue(s) managed by the current authenticated caller (supports multi-venue groups
 * as well as super_admin / ops_admin concierge operators).
 * Accepts optional ?venueId=... to switch active venue context.
 */
export async function GET(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error || "Authentication required" }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const requestedVenueId = searchParams.get("venueId");

    if (isPlatformOpsRole(auth.account.role)) {
      let allVenues = await listAllVenuesForOps();
      if (auth.account.role === "ops_admin") {
        allVenues = allVenues.filter((v) => v.managementMode !== "self_managed");
      }
      if (allVenues.length === 0) {
        return NextResponse.json({
          status: "ok",
          venue: null,
          venues: [],
          isConciergeOperator: true,
        });
      }

      let venue = allVenues[0];
      if (requestedVenueId) {
        const match = allVenues.find((v) => v.id === requestedVenueId);
        if (!match && auth.account.role === "ops_admin") {
          return NextResponse.json(
            { error: "Forbidden: ops_admin cannot access self_managed or nonexistent venue" },
            { status: 403 }
          );
        }
        if (match) venue = match;
      }

      const [staff, effectiveSubscription, creditWallet] = await Promise.all([
        listVenueStaff(venue.id),
        getEffectivePartnerSubscription("venue", venue.id),
        ensurePartnerCreditWallet("venue", venue.id, false),
      ]);
      return NextResponse.json({
        status: "ok",
        venue,
        venues: allVenues,
        role: "owner",
        isPrimaryOwner: auth.account.role === "super_admin",
        isConciergeOperator: true,
        staff,
        effectiveSubscription,
        creditWallet,
      });
    }

    const allVenues = await listVenuesForAccount(auth.account.id);
    if (allVenues.length === 0) {
      return NextResponse.json({ status: "ok", venue: null, venues: [] });
    }

    let venue = allVenues[0];
    if (requestedVenueId) {
      const match = allVenues.find((v) => v.id === requestedVenueId);
      if (match) venue = match;
    }

    const [access, staff, effectiveSubscription, creditWallet] = await Promise.all([
      checkVenueAccess(venue.id, auth.account.id, "receptionist"),
      listVenueStaff(venue.id),
      getEffectivePartnerSubscription("venue", venue.id),
      ensurePartnerCreditWallet("venue", venue.id, false),
    ]);

    return NextResponse.json({
      status: "ok",
      venue,
      venues: allVenues,
      role: access.role || "manager",
      isPrimaryOwner: access.isPrimaryOwner,
      isConciergeOperator: false,
      staff,
      effectiveSubscription,
      creditWallet,
    });
  } catch (err) {
    console.error("[/api/venues/managed]", err);
    const message = "Failed to load managed venue";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
