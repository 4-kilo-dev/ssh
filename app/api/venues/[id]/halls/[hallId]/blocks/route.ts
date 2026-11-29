import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getHallById } from "@/lib/services/hall-service";
import { checkVenueAccess } from "@/lib/services/venue-staff-service";
import {
  createSlotBlock,
  getSlotBlocksByHall,
} from "@/lib/services/slot-block-service";

type RouteParams = {
  params: Promise<{ id: string; hallId: string }>;
};

/**
 * GET /api/venues/[id]/halls/[hallId]/blocks
 * Lists active slot blocks for a hall (restricted to venue staff and super_admin).
 */
export async function GET(req: Request, { params }: RouteParams) {
  try {
    const { id, hallId } = await params;
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const hall = await getHallById(hallId);
    if (!hall || hall.venueId !== id) {
      return NextResponse.json({ error: "Hall not found" }, { status: 404 });
    }

    const access = await checkVenueAccess(id, auth.account.id, "receptionist");
    if (!access.authorized) {
      return NextResponse.json(
        { error: "Unauthorized: only venue staff can view slot blocks" },
        { status: 403 }
      );
    }

    const blocks = await getSlotBlocksByHall(hallId);
    return NextResponse.json({ status: "ok", blocks });
  } catch (err) {
    console.error("[/api/venues/[id]/halls/[hallId]/blocks]", err);
    const message = "Failed to list slot blocks";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/venues/[id]/halls/[hallId]/blocks
 * Creates a manual off-platform slot block on a hall.
 * Requires authenticated venue manager/owner or super_admin.
 * Returns 409 Conflict on overlap.
 */
export async function POST(req: Request, { params }: RouteParams) {
  try {
    const { id, hallId } = await params;
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const hall = await getHallById(hallId);
    if (!hall || hall.venueId !== id) {
      return NextResponse.json({ error: "Hall not found" }, { status: 404 });
    }

    const body = await req.json();
    const { startTime, endTime, reason } = body;

    if (!startTime || !endTime) {
      return NextResponse.json(
        { error: "startTime and endTime are required" },
        { status: 400 }
      );
    }

    const start = new Date(startTime);
    const end = new Date(endTime);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      return NextResponse.json(
        { error: "Invalid date format for startTime or endTime" },
        { status: 400 }
      );
    }

    const block = await createSlotBlock({
      managerId: auth.account.id,
      hallId,
      startTime: start,
      endTime: end,
      reason,
    });

    return NextResponse.json({ status: "ok", block }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create slot block";
    let status = 400;
    if (message.includes("Unauthorized")) {
      status = 403;
    } else if (
      message.includes("Double-booking") ||
      message.includes("exclusion") ||
      message.includes("overlapping")
    ) {
      status = 409;
    }
    return NextResponse.json({ error: message }, { status });
  }
}
