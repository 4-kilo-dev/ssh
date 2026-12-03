import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { disputePaymentTransaction } from "@/lib/services/settlement-service";

type RouteParams = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: RouteParams) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const payment = await disputePaymentTransaction({
      paymentId: id,
      callerId: auth.account.id,
      reason: String(body.reason ?? ""),
    });
    return NextResponse.json({ status: "ok", payment });
  } catch (err) {
    return apiErrorResponse(err, "Failed to submit payment dispute");
  }
}
