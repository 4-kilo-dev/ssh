import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { disburseVenuePayout } from "@/lib/services/settlement-service";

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
    const status = body.status;
    if (status !== "processing" && status !== "paid" && status !== "cancelled") {
      return NextResponse.json(
        { error: "status must be 'processing', 'paid', or 'cancelled'" },
        { status: 400 }
      );
    }

    const payout = await disburseVenuePayout({
      payoutId: id,
      callerId: auth.account.id,
      status,
      transferProvider: body.transferProvider,
      transferReference: body.transferReference,
      notes: body.notes,
    });

    return NextResponse.json({ status: "ok", payout });
  } catch (err: any) {
    const msg = err.message || "Failed to update payout";
    const status = msg.includes("Unauthorized")
      ? 403
      : msg.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
