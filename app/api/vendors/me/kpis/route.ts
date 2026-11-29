import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getVendorKpisForOwner } from "@/lib/services/kpi/partner-customer-kpis";

export async function GET(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const vendorId = req.nextUrl.searchParams.get("vendorId");

  try {
    const data = await getVendorKpisForOwner(auth.account.id, vendorId);
    return NextResponse.json({ status: "ok", ...data });
  } catch (err: any) {
    const msg = err.message || "Failed to load vendor KPIs";
    const status = msg.includes("Forbidden") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
