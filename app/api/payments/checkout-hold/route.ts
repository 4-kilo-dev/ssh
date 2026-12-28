import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { initiateVenueCheckoutHold } from "@/lib/services/booking-service";
import { initiateVendorCheckoutHold } from "@/lib/services/vendor-inquiry-service";

export async function POST(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const partnerType =
      body.partnerType === "vendor" || body.vendorInquiryId || body.vendorId
        ? "vendor"
        : "venue";

    if (partnerType === "vendor") {
      const result = await initiateVendorCheckoutHold({
        callerId: auth.account.id,
        vendorInquiryId: body.vendorInquiryId ?? null,
        vendorId: body.vendorId ?? null,
        eventDate: body.eventDate ?? null,
        detail: body.detail ?? null,
      });
      return NextResponse.json({ status: "ok", ...result }, { status: 201 });
    }

    const startTime = body.startTime ? new Date(body.startTime) : undefined;
    const endTime = body.endTime ? new Date(body.endTime) : undefined;
    if ((startTime && Number.isNaN(startTime.getTime())) || (endTime && Number.isNaN(endTime.getTime()))) {
      return NextResponse.json({ error: "Invalid startTime or endTime" }, { status: 400 });
    }

    const result = await initiateVenueCheckoutHold({
      callerId: auth.account.id,
      bookingId: body.bookingId ?? null,
      venueId: body.venueId ?? undefined,
      hallIds: Array.isArray(body.hallIds) ? body.hallIds : undefined,
      startTime,
      endTime,
      guestCount: body.guestCount !== undefined ? Number(body.guestCount) : undefined,
      packageId: body.packageId ?? null,
      inquiryConversationId: body.inquiryConversationId ?? null,
      notes: body.notes ?? undefined,
    });

    return NextResponse.json({ status: "ok", ...result }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, "Failed to initiate checkout hold");
  }
}
