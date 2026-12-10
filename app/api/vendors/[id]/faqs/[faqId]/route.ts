import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { authenticateSession } from "@/lib/auth/require-auth";
import { deletePartnerFaq, updatePartnerFaq } from "@/lib/services/faq-service";

type RouteParams = {
  params: Promise<{ id: string; faqId: string }>;
};

export async function PATCH(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id, faqId } = await params;
    const body = await req.json().catch(() => ({}));

    const faq = await updatePartnerFaq({
      faqId,
      partnerType: "vendor",
      partnerId: id,
      callerId: auth.account.id,
      question: body?.question,
      answer: body?.answer,
      isActive: body?.isActive,
      sortOrder: body?.sortOrder,
    });

    return NextResponse.json({ faq });
  } catch (err) {
    return apiErrorResponse(err, "Failed to update vendor FAQ");
  }
}

export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id, faqId } = await params;
    await deletePartnerFaq({
      faqId,
      partnerType: "vendor",
      partnerId: id,
      callerId: auth.account.id,
    });

    return NextResponse.json({ status: "deleted" });
  } catch (err) {
    return apiErrorResponse(err, "Failed to delete vendor FAQ");
  }
}
