import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { authenticateSession } from "@/lib/auth/require-auth";
import { renegotiateBookingTotal } from "@/lib/services/booking-service";

export async function PATCH(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await props.params;

  let body: { newAgreedTotalEtb?: number; reason?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (body.newAgreedTotalEtb === undefined || body.newAgreedTotalEtb === null) {
    return NextResponse.json(
      { error: "newAgreedTotalEtb is required" },
      { status: 400 }
    );
  }

  try {
    const updated = await renegotiateBookingTotal({
      bookingId: id,
      callerId: auth.account.id,
      newAgreedTotalEtb: Number(body.newAgreedTotalEtb),
      reason: typeof body.reason === "string" ? body.reason : undefined,
    });
    return NextResponse.json(updated, { status: 200 });
  } catch (err: any) {
    return apiErrorResponse(err, "Failed to update agreed total");
  }
}
