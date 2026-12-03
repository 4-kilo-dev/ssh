import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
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
    return apiErrorResponse(err, "Failed to confirm booking");
  }
}
