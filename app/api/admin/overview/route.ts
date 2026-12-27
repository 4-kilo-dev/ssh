import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { isPlatformOpsRole } from "@/lib/services/venue-staff-service";
import { getAdminOverviewWithKpis } from "@/lib/services/kpi/admin-kpis";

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

  const data = await getAdminOverviewWithKpis(auth.account.role);
  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
    },
  });
}
