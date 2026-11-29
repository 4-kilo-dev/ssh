import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import {
  listPaymentsForCaller,
  submitPaymentTransaction,
} from "@/lib/services/settlement-service";

export async function GET(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const status = req.nextUrl.searchParams.get("status") ?? undefined;
    const purpose = req.nextUrl.searchParams.get("purpose") ?? undefined;
    const venueId = req.nextUrl.searchParams.get("venueId") ?? undefined;

    const payments = await listPaymentsForCaller(auth.account.id, {
      status,
      purpose,
      venueId,
    });

    return NextResponse.json({ status: "ok", payments });
  } catch (err: any) {
    console.error("[/api/payments]", err);
    return NextResponse.json(
      { error: "Failed to load payments" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const result = await submitPaymentTransaction({
      callerId: auth.account.id,
      purpose: body.purpose,
      provider: body.provider,
      bookingId: body.bookingId ?? null,
      partnerType: body.partnerType ?? null,
      partnerId: body.partnerId ?? null,
      targetReferenceId: body.targetReferenceId ?? null,
      amountEtb:
        body.amountEtb !== undefined && body.amountEtb !== "" && body.amountEtb !== null
          ? Number(body.amountEtb)
          : undefined,
      referenceCode: body.referenceCode,
      receiptNote: body.receiptNote,
    });

    return NextResponse.json({ status: "ok", ...result }, { status: 201 });
  } catch (err: any) {
    const msg = err.message || "Failed to submit payment";
    const status =
      msg.includes("Forbidden") || msg.includes("Unauthorized")
        ? 403
        : msg.includes("not found")
        ? 404
        : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
