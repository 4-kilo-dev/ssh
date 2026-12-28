import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { sendMessage } from "@/lib/services/inquiry-service";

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
    const body = await req.json();
    const { content, attachmentUrl, quotedTotalEtb, quotedDepositEtb, faqId } = body;

    if (!content) {
      return NextResponse.json({ error: "Message content cannot be empty" }, { status: 400 });
    }

    const message = await sendMessage({
      conversationId: id,
      senderId: auth.account.id,
      content,
      attachmentUrl: attachmentUrl ?? null,
      quotedTotalEtb:
        quotedTotalEtb !== undefined && quotedTotalEtb !== null && quotedTotalEtb !== ""
          ? Number(quotedTotalEtb)
          : null,
      quotedDepositEtb:
        quotedDepositEtb !== undefined && quotedDepositEtb !== null && quotedDepositEtb !== ""
          ? Number(quotedDepositEtb)
          : null,
      faqId: typeof faqId === "string" ? faqId : null,
    });

    return NextResponse.json(message, { status: 201 });
  } catch (err: any) {
    return apiErrorResponse(err, "Failed to send message");
  }
}
