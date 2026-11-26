import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getHallById, updateHall, deleteHall } from "@/lib/services/hall-service";

type RouteParams = {
  params: Promise<{ id: string; hallId: string }>;
};

/**
 * PUT /api/venues/[id]/halls/[hallId]
 * Updates a hall. Caller must be the owning manager/staff of the venue or super_admin.
 */
export async function PUT(req: Request, { params }: RouteParams) {
  try {
    const { id, hallId } = await params;
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const existing = await getHallById(hallId);
    if (!existing || existing.venueId !== id) {
      return NextResponse.json({ error: "Hall not found" }, { status: 404 });
    }

    const body = await req.json();
    const updated = await updateHall(hallId, auth.account.id, {
      name: body.name,
      capacity: body.capacity !== undefined ? Number(body.capacity) : undefined,
      setting: body.setting,
      notes: body.notes,
      pricePerDayEtb:
        body.pricePerDayEtb !== undefined && body.pricePerDayEtb !== "" && body.pricePerDayEtb !== null
          ? Number(body.pricePerDayEtb)
          : undefined,
      morningPriceEtb:
        body.morningPriceEtb !== undefined
          ? body.morningPriceEtb === null || body.morningPriceEtb === ""
            ? null
            : Number(body.morningPriceEtb)
          : undefined,
      eveningPriceEtb:
        body.eveningPriceEtb !== undefined
          ? body.eveningPriceEtb === null || body.eveningPriceEtb === ""
            ? null
            : Number(body.eveningPriceEtb)
          : undefined,
    });

    return NextResponse.json({ status: "ok", hall: updated }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update hall";
    const status = message.includes("Unauthorized") ? 403 : message.includes("not found") ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

/**
 * DELETE /api/venues/[id]/halls/[hallId]
 * Deletes a hall. Caller must be the owning manager/staff of the venue or super_admin.
 */
export async function DELETE(req: Request, { params }: RouteParams) {
  try {
    const { id, hallId } = await params;
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const existing = await getHallById(hallId);
    if (!existing || existing.venueId !== id) {
      return NextResponse.json({ error: "Hall not found" }, { status: 404 });
    }

    await deleteHall(hallId, auth.account.id);
    return NextResponse.json({ status: "ok", success: true }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete hall";
    const status = message.includes("Unauthorized") ? 403 : message.includes("not found") ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
