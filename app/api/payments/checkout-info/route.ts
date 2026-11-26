import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getCheckoutInfoForBooking } from "@/lib/services/settlement-service";

export async function GET(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const bookingId = req.nextUrl.searchParams.get("bookingId");
  if (!bookingId) {
    return NextResponse.json({ error: "bookingId query param is required" }, { status: 400 });
  }

  try {
    const info = await getCheckoutInfoForBooking(bookingId, auth.account.id);
    return NextResponse.json({ status: "ok", ...info });
  } catch (err: any) {
    const msg = err.message || "Failed to load checkout info";
    const status = msg.includes("Forbidden")
      ? 403
      : msg.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
