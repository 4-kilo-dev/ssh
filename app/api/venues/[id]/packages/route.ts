import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getSessionTokenFromRequest } from "@/lib/auth/session";
import { getVenueById } from "@/lib/services/venue-service";
import { checkVenueAccess } from "@/lib/services/venue-staff-service";
import { createVenuePackage, listVenuePackages } from "@/lib/services/package-service";

type RouteParams = {
  params: Promise<{ id: string }>;
};

/**
 * GET /api/venues/[id]/packages
 * Lists curated packages for a venue (active packages publicly; ?includeInactive=true for authorized staff).
 */
export async function GET(req: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const venue = await getVenueById(id);
    if (!venue) {
      return NextResponse.json({ error: "Venue not found" }, { status: 404 });
    }

    const includeInactive = new URL(req.url).searchParams.get("includeInactive") === "true";

    if (includeInactive) {
      const auth = await authenticateSession(req);
      if (!auth.account) {
        return NextResponse.json({ error: auth.error || "Authentication required" }, { status: auth.status });
      }
      const access = await checkVenueAccess(id, auth.account.id, "receptionist");
      if (!access.authorized) {
        return NextResponse.json(
          { error: "Forbidden: venue staff access required to view inactive packages" },
          { status: 403 }
        );
      }
      const packages = await listVenuePackages(id, { includeInactive: true });
      return NextResponse.json({ status: "ok", packages });
    }

    if (venue.listingStatus !== "published") {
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

    const packages = await listVenuePackages(id, { includeInactive: false });
    return NextResponse.json({ status: "ok", packages });
  } catch (err) {
    console.error("[/api/venues/[id]/packages]", err);
    const message = "Failed to list packages";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/venues/[id]/packages
 * Creates a package under this venue. Requires manager/owner or authorized concierge staff.
 */
export async function POST(req: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error || "Authentication required" }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const {
      name,
      description,
      hallId,
      pricingModel,
      priceEtb,
      minGuests,
      maxGuests,
      isActive,
      sortOrder,
    } = body;

    if (!name || priceEtb === undefined || priceEtb === null || priceEtb === "") {
      return NextResponse.json({ error: "name and priceEtb are required" }, { status: 400 });
    }

    const created = await createVenuePackage(auth.account.id, {
      venueId: id,
      hallId: hallId || null,
      name,
      description: description ?? null,
      pricingModel,
      priceEtb: Number(priceEtb),
      minGuests: minGuests !== undefined && minGuests !== "" && minGuests !== null ? Number(minGuests) : null,
      maxGuests: maxGuests !== undefined && maxGuests !== "" && maxGuests !== null ? Number(maxGuests) : null,
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      sortOrder: sortOrder !== undefined ? Number(sortOrder) : 0,
    });

    return NextResponse.json({ status: "ok", package: created }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create package";
    const status = message.includes("Unauthorized")
      ? 403
      : message.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
