import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import {
  getVendorInquiryDetail,
  updateVendorInquiry,
} from "@/lib/services/vendor-inquiry-service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;
  try {
    const detail = await getVendorInquiryDetail({
      id,
      caller: { id: auth.account.id, role: auth.account.role },
    });
    if (!detail) {
      return NextResponse.json({ error: "Inquiry not found" }, { status: 404 });
    }
    return NextResponse.json(detail);
  } catch (err: any) {
    return apiErrorResponse(err, "Failed to get vendor inquiry");
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;
  try {
    const body = await req.json().catch(() => ({}));
    const inquiry = await updateVendorInquiry({
      id,
      caller: { id: auth.account.id, role: auth.account.role },
      status: body?.status,
      response: typeof body?.response === "string" ? body.response : null,
      agreedTotalEtb:
        body?.agreedTotalEtb !== undefined &&
        body?.agreedTotalEtb !== null &&
        body?.agreedTotalEtb !== ""
          ? Number(body.agreedTotalEtb)
          : null,
    });
    return NextResponse.json({ inquiry });
  } catch (err: any) {
    return apiErrorResponse(err, "Failed to update vendor inquiry");
  }
}
