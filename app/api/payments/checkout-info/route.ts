import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import {
  getCheckoutInfoForBooking,
  getCheckoutInfoForVendorInquiry,
} from "@/lib/services/settlement-service";

export async function GET(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const bookingId = req.nextUrl.searchParams.get("bookingId");
  const vendorInquiryId = req.nextUrl.searchParams.get("vendorInquiryId");

  if (!bookingId && !vendorInquiryId) {
    return NextResponse.json(
      { error: "bookingId or vendorInquiryId query param is required" },
      { status: 400 }
    );
  }

  try {
    const info = vendorInquiryId
      ? await getCheckoutInfoForVendorInquiry(
          vendorInquiryId,
          auth.account.id,
          auth.account.role
        )
      : await getCheckoutInfoForBooking(bookingId!, auth.account.id);
    return NextResponse.json({ status: "ok", ...info });
  } catch (err: any) {
    return apiErrorResponse(err, "Failed to load checkout info");
  }
}
