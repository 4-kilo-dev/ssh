import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import {
  deleteVenuePackage,
  getVenuePackageById,
  updateVenuePackage,
} from "@/lib/services/package-service";

type RouteParams = {
  params: Promise<{ id: string; packageId: string }>;
};

/**
 * PUT /api/venues/[id]/packages/[packageId]
 * Updates a venue package. Requires manager/owner or authorized concierge staff.
 */
export async function PUT(req: Request, { params }: RouteParams) {
  try {
    const { id, packageId } = await params;
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error || "Authentication required" }, { status: auth.status });
    }

    const existing = await getVenuePackageById(packageId);
    if (!existing || existing.venueId !== id) {
      return NextResponse.json({ error: "Package not found" }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const updated = await updateVenuePackage(packageId, auth.account.id, {
      hallId: body.hallId,
      name: body.name,
      description: body.description,
      pricingModel: body.pricingModel,
      priceEtb: body.priceEtb !== undefined ? Number(body.priceEtb) : undefined,
      minGuests:
        body.minGuests !== undefined
          ? body.minGuests === null || body.minGuests === ""
            ? null
            : Number(body.minGuests)
          : undefined,
      maxGuests:
        body.maxGuests !== undefined
          ? body.maxGuests === null || body.maxGuests === ""
            ? null
            : Number(body.maxGuests)
          : undefined,
      isActive: body.isActive,
      sortOrder: body.sortOrder !== undefined ? Number(body.sortOrder) : undefined,
    });

    return NextResponse.json({ status: "ok", package: updated }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update package";
    const status = message.includes("Unauthorized")
      ? 403
      : message.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

/**
 * DELETE /api/venues/[id]/packages/[packageId]
 * Deletes a venue package. Requires manager/owner or authorized concierge staff.
 */
export async function DELETE(req: Request, { params }: RouteParams) {
  try {
    const { id, packageId } = await params;
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error || "Authentication required" }, { status: auth.status });
    }

    const existing = await getVenuePackageById(packageId);
    if (!existing || existing.venueId !== id) {
      return NextResponse.json({ error: "Package not found" }, { status: 404 });
    }

    await deleteVenuePackage(packageId, auth.account.id);
    return NextResponse.json({ status: "ok", success: true }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete package";
    const status = message.includes("Unauthorized")
      ? 403
      : message.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
