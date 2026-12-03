import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getSessionTokenFromRequest } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { bookings, partnerCreditWallets } from "@/lib/db/schema";
import { getVenueById, updateVenue, deleteVenue } from "@/lib/services/venue-service";
import { getHallsByVenueId } from "@/lib/services/hall-service";
import { listVenuePackages } from "@/lib/services/package-service";
import { getEffectivePartnerSubscription } from "@/lib/services/subscription-guard";
import { checkVenueAccess } from "@/lib/services/venue-staff-service";

type RouteParams = {
  params: Promise<{ id: string }>;
};

/**
 * GET /api/venues/[id]
 * Public endpoint for published venues; returns venue details, bookable halls, and active packages.
 * Draft, archived, credit-delisted, or subscription-locked venues are hidden unless requested by authorized venue/concierge staff.
 * Direct venue contact details are redacted unless caller is staff or holds a confirmed booking.
 */
export async function GET(req: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const venue = await getVenueById(id);

    if (!venue) {
      return NextResponse.json({ error: "Venue not found" }, { status: 404 });
    }

    const db = getDb();
    const [effectiveSub, walletRows] = await Promise.all([
      getEffectivePartnerSubscription("venue", id),
      db
        .select({
          balanceEtb: partnerCreditWallets.balanceEtb,
          isCreditListed: partnerCreditWallets.isCreditListed,
        })
        .from(partnerCreditWallets)
        .where(
          and(
            eq(partnerCreditWallets.partnerType, "venue"),
            eq(partnerCreditWallets.partnerId, id)
          )
        )
        .limit(1),
    ]);

    const wallet = walletRows[0];
    const isCreditDelisted = Boolean(wallet && (!wallet.isCreditListed || wallet.balanceEtb <= 0));

    let callerAccountId: string | null = null;
    let authorized = false;
    if (getSessionTokenFromRequest(req)) {
      const auth = await authenticateSession(req);
      if (auth.account) {
        callerAccountId = auth.account.id;
        const access = await checkVenueAccess(id, auth.account.id, "receptionist");
        authorized = access.authorized;
      }
    }

    if (
      (venue.listingStatus !== "published" || effectiveSub.isLocked || isCreditDelisted) &&
      !authorized
    ) {
      return NextResponse.json({ error: "Venue not found" }, { status: 404 });
    }

    let canSeeContact = authorized;
    if (!canSeeContact && callerAccountId) {
      const [confirmed] = await db
        .select({ id: bookings.id })
        .from(bookings)
        .where(
          and(
            eq(bookings.venueId, id),
            eq(bookings.customerId, callerAccountId),
            eq(bookings.status, "confirmed")
          )
        )
        .limit(1);
      canSeeContact = Boolean(confirmed);
    }

    const safeVenue = canSeeContact
      ? venue
      : { ...venue, contactPhone: null, contactEmail: null };

    const [halls, packages] = await Promise.all([
      getHallsByVenueId(id),
      listVenuePackages(id),
    ]);
    return NextResponse.json({ status: "ok", venue: safeVenue, halls, packages });
  } catch (err) {
    console.error("[/api/venues/[id]]", err);
    const message = "Failed to get venue";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * PUT /api/venues/[id]
 * Updates venue details. Caller must be the owning venue_manager.
 */
export async function PUT(req: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json();
    const payload = { ...body };
    if (payload.startingPriceEtb !== undefined && payload.startingPriceEtb !== "" && payload.startingPriceEtb !== null) {
      payload.startingPriceEtb = Number(payload.startingPriceEtb);
    }
    if (payload.depositValue !== undefined && payload.depositValue !== "" && payload.depositValue !== null) {
      payload.depositValue = Number(payload.depositValue);
    }
    if (payload.settlementMode === "") {
      payload.settlementMode = null;
    }
    if (payload.commissionTypeOverride === "") {
      payload.commissionTypeOverride = null;
    }
    if (payload.commissionValueOverride === "") {
      payload.commissionValueOverride = null;
    } else if (
      payload.commissionValueOverride !== undefined &&
      payload.commissionValueOverride !== null
    ) {
      payload.commissionValueOverride = Number(payload.commissionValueOverride);
    }
    if (payload.minPriceFloorPctOverride === "") {
      payload.minPriceFloorPctOverride = null;
    } else if (
      payload.minPriceFloorPctOverride !== undefined &&
      payload.minPriceFloorPctOverride !== null
    ) {
      payload.minPriceFloorPctOverride = Number(payload.minPriceFloorPctOverride);
    }
    const updated = await updateVenue(id, auth.account.id, payload);

    return NextResponse.json({ status: "ok", venue: updated }, { status: 200 });
  } catch (err) {
    return apiErrorResponse(err, "Failed to update venue");
  }
}

/**
 * DELETE /api/venues/[id]
 * Deletes venue and cascades to halls. Caller must be the owning venue_manager or super_admin.
 */
export async function DELETE(req: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    await deleteVenue(id, auth.account.id);
    return NextResponse.json({ status: "ok", success: true }, { status: 200 });
  } catch (err) {
    return apiErrorResponse(err, "Failed to delete venue");
  }
}
