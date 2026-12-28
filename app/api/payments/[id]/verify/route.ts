import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { verifyPaymentTransaction } from "@/lib/services/settlement-service";

export async function POST(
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
    const action =
      body.action === "reject" ? "reject" : body.action === "approve" ? "approve" : null;
    if (!action) {
      return NextResponse.json(
        { error: "action must be 'approve' or 'reject'" },
        { status: 400 }
      );
    }

    const payment = await verifyPaymentTransaction({
      paymentId: id,
      callerId: auth.account.id,
      action,
      rejectionReason: body.rejectionReason,
      overrideReason: body.overrideReason,
    });

    return NextResponse.json({ status: "ok", payment });
  } catch (err: any) {
    return apiErrorResponse(err, "Failed to verify payment");
  }
}
