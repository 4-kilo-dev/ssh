import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import {
  createVendorInquiry,
  listVendorInquiries,
} from "@/lib/services/vendor-inquiry-service";

export async function POST(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { vendorId, eventDate, detail, attachmentUrl, faqId } = body ?? {};

    if (!vendorId || typeof vendorId !== "string") {
      return NextResponse.json({ error: "vendorId is required" }, { status: 400 });
    }
    if (!detail || typeof detail !== "string" || !detail.trim()) {
      return NextResponse.json({ error: "Inquiry details are required" }, { status: 400 });
    }

    const inquiry = await createVendorInquiry({
      customerId: auth.account.id,
      vendorId: vendorId.trim(),
      eventDate: typeof eventDate === "string" ? eventDate : null,
      detail,
      attachmentUrl: typeof attachmentUrl === "string" ? attachmentUrl : null,
      faqId: typeof faqId === "string" ? faqId : null,
    });

    return NextResponse.json({ inquiry }, { status: 201 });
  } catch (err: any) {
    return apiErrorResponse(err, "Failed to create vendor inquiry");
  }
}

export async function GET(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { searchParams } = new URL(req.url);
    const scope = searchParams.get("scope");
    const vendorId = searchParams.get("vendorId");
    const inquiries = await listVendorInquiries({
      caller: { id: auth.account.id, role: auth.account.role },
      scope,
      vendorId,
    });
    return NextResponse.json({ inquiries });
  } catch (err: any) {
    return apiErrorResponse(err, "Failed to list vendor inquiries");
  }
}
