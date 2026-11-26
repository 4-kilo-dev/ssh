import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getBookingById } from "@/lib/services/booking-service";
import { getVenueById } from "@/lib/services/venue-service";
import { checkVenueAccess } from "@/lib/services/venue-staff-service";
import { attachBookingDetails } from "@/lib/services/list-details-service";

export async function GET(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await props.params;
  const booking = await getBookingById(id);

  if (!booking) {
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  }

  // Check authorization: customer, venue staff (via venue_members / ops_admin), or super_admin
  const venue = await getVenueById(booking.venueId);
  const isCustomer = booking.customerId === auth.account.id;
  const access = venue
    ? await checkVenueAccess(venue.id, auth.account.id, "receptionist", false)
    : { authorized: false };
  const isManager = access.authorized;
  const isOps =
    Boolean(venue) &&
    auth.account.role === "ops_admin" &&
    venue?.managementMode !== "self_managed";
  const isAdmin = auth.account.role === "super_admin";

  if (!isCustomer && !isManager && !isAdmin && !isOps) {
    return NextResponse.json(
      { error: "Forbidden: You do not have permission to view this booking" },
      { status: 403 }
    );
  }

  const [detailed] = await attachBookingDetails([booking], {
    includeCustomer: isManager || isAdmin || isOps,
  });
  return NextResponse.json(detailed);
}
