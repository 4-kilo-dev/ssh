import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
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
    const body = await req.json();
    const action = body.action === "reject" ? "reject" : body.action === "approve" ? "approve" : null;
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
    });

    return NextResponse.json({ status: "ok", payment });
  } catch (err: any) {
    const msg = err.message || "Failed to verify payment";
    const status = msg.includes("Unauthorized")
      ? 403
      : msg.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
