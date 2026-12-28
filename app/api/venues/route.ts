import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { authenticateSession } from "@/lib/auth/require-auth";
import { authenticateManager } from "@/lib/auth/require-manager";
import { createVenue, listVenues } from "@/lib/services/venue-service";
import { attachVenueStats } from "@/lib/services/list-details-service";
import { isPlatformOpsRole } from "@/lib/services/venue-staff-service";
import { CATALOG_CACHE_TAGS, withCatalogCache } from "@/lib/cache-tags";

/**
 * GET /api/venues
 * Public directory listing with optional query filters (area, type, search query).
 * Each venue also carries hallCount, maxCapacity, minPriceEtb, and active packages.
 * Optional ?guests=N keeps only venues with a hall that fits N guests.
 * Optional ?includeDrafts=true (restricted to super_admin / ops_admin) includes non-published venues.
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const area = searchParams.get("area") ?? undefined;
    const type = searchParams.get("type") ?? undefined;
    const query = searchParams.get("query") ?? undefined;
    const guests = Number(searchParams.get("guests") ?? 0);
    const includeDrafts = searchParams.get("includeDrafts") === "true";

    if (includeDrafts) {
      const auth = await authenticateSession(req);
      if (!auth.account) {
        return NextResponse.json({ error: auth.error || "Authentication required" }, { status: auth.status });
      }
      if (!isPlatformOpsRole(auth.account.role)) {
        return NextResponse.json({ error: "Forbidden: Operations admin access required" }, { status: 403 });
      }
    }

    const list = includeDrafts
      ? await attachVenueStats(await listVenues({ area, type, query, includeAllStatuses: true }))
      : await withCatalogCache(
          async () => attachVenueStats(await listVenues({ area, type, query, includeAllStatuses: false })),
          ["api-venues", area || "", type || "", query || ""],
          [CATALOG_CACHE_TAGS.venues],
          60
        );
    const venues =
      Number.isFinite(guests) && guests > 0 ? list.filter((v) => v.maxCapacity >= guests) : list;
    const publicVenues = venues.map((venue) => ({ ...venue, contactPhone: null, contactEmail: null }));
    return NextResponse.json(
      { status: "ok", venues: publicVenues },
      {
        headers: includeDrafts
          ? { "Cache-Control": "private, no-store" }
          : { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" },
      }
    );
  } catch (err) {
    console.error("[/api/venues]", err);
    const message = "Failed to list venues";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/venues
 * Creates a new venue. Caller must be an authenticated venue_manager.
 */
export async function POST(req: Request) {
  try {
    const auth = await authenticateManager(req);
    if (auth.status !== 200 || !auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json();
    const {
      name,
      area,
      type,
      description,
      contactPhone,
      contactEmail,
      policies,
      amenities,
      photos,
      managementMode,
      listingStatus,
      startingPriceEtb,
      depositType,
      depositValue,
    } = body;

    if (!name || !area || !type) {
      return NextResponse.json(
        { error: "name, area, and type are required" },
        { status: 400 }
      );
    }

    const venue = await createVenue({
      managerId: auth.account.id,
      name,
      area,
      type,
      description,
      contactPhone,
      contactEmail,
      policies,
      amenities,
      photos,
      managementMode,
      listingStatus,
      startingPriceEtb: startingPriceEtb !== undefined ? Number(startingPriceEtb) : undefined,
      depositType,
      depositValue: depositValue !== undefined ? Number(depositValue) : undefined,
    });

    return NextResponse.json({ status: "ok", venue }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, "Failed to create venue");
  }
}
