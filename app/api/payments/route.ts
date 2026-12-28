import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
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
    const escalatedOnly = req.nextUrl.searchParams.get("escalatedOnly") === "true";

    const payments = await listPaymentsForCaller(auth.account.id, {
      status,
      purpose,
      venueId,
      escalatedOnly,
    });

    return NextResponse.json({ status: "ok", payments });
  } catch (err: any) {
    console.error("[/api/payments]", err);
    return NextResponse.json({ error: "Failed to load payments" }, { status: 500 });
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
      vendorInquiryId: body.vendorInquiryId ?? null,
      receivingAccountId: body.receivingAccountId ?? null,
      partnerType: body.partnerType ?? null,
      partnerId: body.partnerId ?? null,
      targetReferenceId: body.targetReferenceId ?? null,
      agreedTotalEtb:
        body.agreedTotalEtb !== undefined &&
        body.agreedTotalEtb !== "" &&
        body.agreedTotalEtb !== null
          ? Number(body.agreedTotalEtb)
          : undefined,
      amountEtb:
        body.amountEtb !== undefined && body.amountEtb !== "" && body.amountEtb !== null
          ? Number(body.amountEtb)
          : undefined,
      referenceCode: body.referenceCode,
      receiptImageUrl: body.receiptImageUrl ?? null,
      receiptNote: body.receiptNote,
    });

    return NextResponse.json({ status: "ok", ...result }, { status: 201 });
  } catch (err: any) {
    return apiErrorResponse(err, "Failed to submit payment");
  }
}
