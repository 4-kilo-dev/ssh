import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { authenticateSession } from "@/lib/auth/require-auth";
import { cancelBooking } from "@/lib/services/booking-service";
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

  let reason: string | undefined;
  try {
    const body = await req.json();
    reason = body?.reason;
  } catch {
    // Body is optional
  }

  try {
    const updated = await cancelBooking({
      bookingId: id,
      callerId: auth.account.id,
      reason,
    });
    if (updated.customerId !== auth.account.id) {
      await createNotification({
        accountId: updated.customerId,
        kind: "booking",
        title: "Booking cancelled",
        body: reason ? `Your booking was cancelled: ${reason}` : "Your booking has been cancelled.",
        href: `/my-bookings/${updated.id}`,
      });
    }
    return NextResponse.json(updated, { status: 200 });
  } catch (err: any) {
    return apiErrorResponse(err, "Failed to cancel booking");
  }
}
