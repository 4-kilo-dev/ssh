import { NextResponse } from "next/server";
import { getHallById } from "@/lib/services/hall-service";
import { getVenueById } from "@/lib/services/venue-service";
import { checkVenueAccess } from "@/lib/services/venue-staff-service";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getSessionTokenFromRequest } from "@/lib/auth/session";
import {
  checkHallAvailability,
  getHallAvailabilityTimeline,
} from "@/lib/services/availability-service";

type RouteParams = {
  params: Promise<{ id: string; hallId: string }>;
};

/**
 * GET /api/venues/[id]/halls/[hallId]/availability
 * Derived availability for a hall. Venue staff see claim details (block reasons,
 * claim ids); everyone else sees only free/busy, and only for published venues,
 * matching /api/venues/[id]/availability.
 * Supports:
 * - date=YYYY-MM-DD -> returns hourly breakdown
 * - startTime=ISO&endTime=ISO -> returns { available: boolean, conflict: ... }
 */
export async function GET(req: Request, { params }: RouteParams) {
  try {
    const { id, hallId } = await params;
    const hall = await getHallById(hallId);
    if (!hall || hall.venueId !== id) {
      return NextResponse.json({ error: "Hall not found" }, { status: 404 });
    }

    let isStaff = false;
    if (getSessionTokenFromRequest(req)) {
      const auth = await authenticateSession(req);
      if (auth.account) {
        isStaff = (await checkVenueAccess(id, auth.account.id, "receptionist")).authorized;
      }
    }
    if (!isStaff) {
      const venue = await getVenueById(id);
      if (!venue || venue.listingStatus !== "published") {
        return NextResponse.json({ error: "Hall not found" }, { status: 404 });
      }
    }

    const { searchParams } = new URL(req.url);

    const dateParam = searchParams.get("date");
    if (dateParam) {
      const timeline = await getHallAvailabilityTimeline(hallId, dateParam);
      if (!isStaff) {
        timeline.slots = timeline.slots.map(({ reason: _reason, ...slot }) => slot);
      }
      return NextResponse.json({ status: "ok", timeline });
    }

    const startParam = searchParams.get("startTime");
    const endParam = searchParams.get("endTime");

    if (startParam && endParam) {
      const startTime = new Date(startParam);
      const endTime = new Date(endParam);

      if (isNaN(startTime.getTime()) || isNaN(endTime.getTime())) {
        return NextResponse.json(
          { error: "Invalid startTime or endTime format" },
          { status: 400 }
        );
      }

      const result = await checkHallAvailability(hallId, startTime, endTime);
      const conflict =
        result.conflict && !isStaff
          ? {
              claimType: result.conflict.claimType,
              startTime: result.conflict.startTime,
              endTime: result.conflict.endTime,
            }
          : result.conflict;
      return NextResponse.json({
        status: "ok",
        available: result.available,
        conflict,
      });
    }

    return NextResponse.json(
      { error: "Provide either ?date=YYYY-MM-DD or ?startTime=...&endTime=..." },
      { status: 400 }
    );
  } catch (err) {
    console.error("[/api/venues/[id]/halls/[hallId]/availability]", err);
    const message = "Failed to query availability";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
