import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getVenueKpisForManager } from "@/lib/services/kpi/partner-customer-kpis";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;

  try {
    const kpis = await getVenueKpisForManager(id, auth.account.id);
    return NextResponse.json({ status: "ok", kpis });
  } catch (err: any) {
    const msg = err.message || "Failed to load venue KPIs";
    const status = msg.includes("Forbidden")
      ? 403
      : msg.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
