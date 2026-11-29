import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getSessionTokenFromRequest } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { subscriptions } from "@/lib/db/schema";
import { getVenueById, updateVenue, deleteVenue } from "@/lib/services/venue-service";
import { getHallsByVenueId } from "@/lib/services/hall-service";
import { listVenuePackages } from "@/lib/services/package-service";
import { checkVenueAccess } from "@/lib/services/venue-staff-service";

type RouteParams = {
  params: Promise<{ id: string }>;
};

/**
 * GET /api/venues/[id]
 * Public endpoint for published venues; returns venue details, bookable halls, and active packages.
 * Draft, archived, or subscription-suspended venues are hidden unless requested by authorized venue/concierge staff.
 */
export async function GET(req: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const venue = await getVenueById(id);

    if (!venue) {
      return NextResponse.json({ error: "Venue not found" }, { status: 404 });
    }

    const [sub] = await getDb()
      .select({ status: subscriptions.status })
      .from(subscriptions)
      .where(and(eq(subscriptions.partnerType, "venue"), eq(subscriptions.partnerId, id)))
      .limit(1);

    const isSuspended = sub?.status === "suspended";

    if (venue.listingStatus !== "published" || isSuspended) {
      let authorized = false;
      if (getSessionTokenFromRequest(req)) {
        const auth = await authenticateSession(req);
        if (auth.account) {
          const access = await checkVenueAccess(id, auth.account.id, "receptionist");
          authorized = access.authorized;
        }
      }
      if (!authorized) {
        return NextResponse.json({ error: "Venue not found" }, { status: 404 });
      }
    }

    const [halls, packages] = await Promise.all([
      getHallsByVenueId(id),
      listVenuePackages(id),
    ]);
    return NextResponse.json({ status: "ok", venue, halls, packages });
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
    const updated = await updateVenue(id, auth.account.id, payload);

    return NextResponse.json({ status: "ok", venue: updated }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update venue";
    const status = message.includes("Unauthorized") ? 403 : message.includes("not found") ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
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
    const message = err instanceof Error ? err.message : "Failed to delete venue";
    const status = message.includes("Unauthorized") ? 403 : message.includes("not found") ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
