import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getDb } from "@/lib/db/client";
import { venues } from "@/lib/db/schema";
import {
  createBooking,
  listBookingsByCustomer,
  listBookingsByVenue,
  listBookingsByVenueIds,
} from "@/lib/services/booking-service";
import {
  checkVenueAccess,
  isPlatformOpsRole,
  listVenuesForAccount,
} from "@/lib/services/venue-staff-service";
import { attachBookingDetails } from "@/lib/services/list-details-service";
import { createNotification } from "@/lib/services/notification-service";
import { getVenueById } from "@/lib/services/venue-service";

export async function POST(req: Request) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const { venueId, hallIds, startTime, endTime, guestCount, packageId, inquiryConversationId, notes } = body;

    if (!venueId || !hallIds || !startTime || !endTime) {
      return NextResponse.json(
        { error: "venueId, hallIds, startTime, and endTime are required" },
        { status: 400 }
      );
    }

    const startDate = new Date(startTime);
    const endDate = new Date(endTime);

    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      return NextResponse.json(
        { error: "Invalid date format for startTime or endTime" },
        { status: 400 }
      );
    }

    const parsedGuestCount =
      guestCount !== undefined && guestCount !== null && guestCount !== ""
        ? Number(guestCount)
        : undefined;

    const booking = await createBooking({
      venueId,
      customerId: auth.account.id,
      hallIds,
      startTime: startDate,
      endTime: endDate,
      guestCount: parsedGuestCount,
      packageId: typeof packageId === "string" ? packageId : null,
      inquiryConversationId:
        typeof inquiryConversationId === "string" && inquiryConversationId.trim()
          ? inquiryConversationId.trim()
          : null,
      notes,
    });

    const targetVenue = await getVenueById(venueId).catch(() => null);
    if (targetVenue?.managerId) {
      await createNotification({
        accountId: targetVenue.managerId,
        kind: "booking",
        title: `New booking request — ${targetVenue.name}`,
        body: `${auth.account.name} requested a booking for ${guestCount || 0} guests.`,
        href: `/manager/venue?venueId=${venueId}`,
      });
    }

    return NextResponse.json(booking, { status: 201 });
  } catch (err: any) {
    return apiErrorResponse(err, "Failed to create booking");
  }
}

export async function GET(req: Request) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const venueIdParam = new URL(req.url).searchParams.get("venueId");

    if (isPlatformOpsRole(auth.account.role) && venueIdParam) {
      if (auth.account.role === "ops_admin") {
        const access = await checkVenueAccess(venueIdParam, auth.account.id, "receptionist");
        if (!access.authorized) {
          return NextResponse.json(
            { error: "Forbidden: ops_admin cannot access self_managed venue bookings" },
            { status: 403 }
          );
        }
      }
      const list = await listBookingsByVenue(venueIdParam);
      return NextResponse.json(await attachBookingDetails(list, { includeCustomer: true }));
    }

    if (auth.account.role === "ops_admin") {
      const conciergeVenues = await getDb()
        .select({ id: venues.id })
        .from(venues)
        .where(eq(venues.managementMode, "concierge_managed"));
      if (conciergeVenues.length === 0) {
        return NextResponse.json([]);
      }
      const list = await listBookingsByVenueIds(conciergeVenues.map((v) => v.id));
      return NextResponse.json(await attachBookingDetails(list, { includeCustomer: true }));
    }

    if (auth.account.role === "venue_manager") {
      const managed = await listVenuesForAccount(auth.account.id);
      if (managed.length === 0) {
        return NextResponse.json([]);
      }

      if (venueIdParam) {
        if (!managed.some((v) => v.id === venueIdParam)) {
          return NextResponse.json(
            { error: "Forbidden: you do not have access to this venue's bookings" },
            { status: 403 }
          );
        }
        const list = await listBookingsByVenue(venueIdParam);
        return NextResponse.json(await attachBookingDetails(list, { includeCustomer: true }));
      }

      const list = await listBookingsByVenueIds(managed.map((v) => v.id));
      return NextResponse.json(await attachBookingDetails(list, { includeCustomer: true }));
    }

    // Default: customer list
    const list = await listBookingsByCustomer(auth.account.id);
    return NextResponse.json(await attachBookingDetails(list, { includeCustomer: false }));
  } catch (err: any) {
    console.error("[/api/bookings]", err);
    return NextResponse.json(
      { error: "Failed to list bookings" },
      { status: 500 }
    );
  }
}
