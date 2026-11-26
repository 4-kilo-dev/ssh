import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { listPayoutsAndLedgerForVenue } from "@/lib/services/settlement-service";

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
    const data = await listPayoutsAndLedgerForVenue(id, auth.account.id);
    return NextResponse.json({ status: "ok", ...data });
  } catch (err: any) {
    const msg = err.message || "Failed to load venue payouts";
    const status = msg.includes("Forbidden")
      ? 403
      : msg.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
