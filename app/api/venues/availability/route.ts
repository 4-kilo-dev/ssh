import { NextResponse } from "next/server";
import { listVenues } from "@/lib/services/venue-service";
import { listFullyBookedVenueIds } from "@/lib/services/venue-calendar-service";

/**
 * GET /api/venues/availability?from=YYYY-MM-DD[&to=YYYY-MM-DD]
 *
 * Public: ids of published venues with no free hall/day part in the range,
 * so the directory date filter can hide them.
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const from = searchParams.get("from");
    if (!from) {
      return NextResponse.json({ error: "from is required" }, { status: 400 });
    }
    const to = searchParams.get("to") || from;
    const [start, end] = from <= to ? [from, to] : [to, from];

    const venues = await listVenues({ includeAllStatuses: false });
    const fullyBookedVenueIds = await listFullyBookedVenueIds(
      venues.map((v) => v.id),
      start,
      end
    );
    return NextResponse.json(
      { status: "ok", fullyBookedVenueIds },
      { headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load availability";
    const invalid = /Dates must|must be on or before|cannot be longer/.test(message);
    return NextResponse.json({ error: invalid ? message : "Failed to load availability" }, { status: invalid ? 400 : 500 });
  }
}
