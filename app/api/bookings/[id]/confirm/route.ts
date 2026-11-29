import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { confirmBooking } from "@/lib/services/booking-service";
import { createNotification } from "@/lib/services/notification-service";

export async function POST(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await props.params;

  try {
    const updated = await confirmBooking({
      bookingId: id,
      callerId: auth.account.id,
    });
    await createNotification({
      accountId: updated.customerId,
      kind: "booking",
      title: "Booking confirmed",
      body: "Your venue booking request has been confirmed.",
      href: `/my-bookings/${updated.id}`,
    });
    return NextResponse.json(updated, { status: 200 });
  } catch (err: any) {
    const msg = err.message || "Failed to confirm booking";
    if (msg.includes("not found")) {
      return NextResponse.json({ error: msg }, { status: 404 });
    }
    if (msg.includes("authorized") || msg.includes("Forbidden") || msg.includes("owner")) {
      return NextResponse.json({ error: msg }, { status: 403 });
    }
    if (msg.includes("cancelled")) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
