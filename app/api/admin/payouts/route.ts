import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { isPlatformOpsRole } from "@/lib/services/venue-staff-service";
import { listVenuePayoutsForAdmin } from "@/lib/services/settlement-service";

export async function GET(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  if (!isPlatformOpsRole(auth.account.role)) {
    return NextResponse.json(
      { error: "Forbidden: Operations or Super Admin access required" },
      { status: 403 }
    );
  }

  try {
    const status = req.nextUrl.searchParams.get("status") ?? undefined;
    const venueId = req.nextUrl.searchParams.get("venueId") ?? undefined;
    const payouts = await listVenuePayoutsForAdmin(auth.account.id, { status, venueId });
    return NextResponse.json({ status: "ok", payouts });
  } catch (err: any) {
    console.error("[/api/admin/payouts]", err);
    return NextResponse.json(
      { error: "Failed to load payouts" },
      { status: 500 }
    );
  }
}
