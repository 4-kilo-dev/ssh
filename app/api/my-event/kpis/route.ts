import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getCustomerEventKpis } from "@/lib/services/kpi/partner-customer-kpis";

export async function GET(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const kpis = await getCustomerEventKpis(auth.account.id);
    return NextResponse.json({ status: "ok", kpis });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to load event KPIs" },
      { status: 400 }
    );
  }
}
