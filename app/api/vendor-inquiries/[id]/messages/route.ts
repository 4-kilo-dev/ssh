import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { sendVendorInquiryMessage } from "@/lib/services/vendor-inquiry-service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));

    const result = await sendVendorInquiryMessage({
      inquiryId: id,
      sender: auth.account,
      content: String(body.content ?? ""),
      attachmentUrl: body.attachmentUrl ?? null,
      quotedTotalEtb:
        body.quotedTotalEtb !== undefined && body.quotedTotalEtb !== null && body.quotedTotalEtb !== ""
          ? Number(body.quotedTotalEtb)
          : null,
      quotedDepositEtb:
        body.quotedDepositEtb !== undefined && body.quotedDepositEtb !== null && body.quotedDepositEtb !== ""
          ? Number(body.quotedDepositEtb)
          : null,
      faqId: typeof body.faqId === "string" ? body.faqId : null,
    });

    return NextResponse.json({ status: "ok", ...result }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, "Failed to send message");
  }
}
