import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import {
  listSubscriptionsForCaller,
  upsertPartnerSubscriptionByAdmin,
} from "@/lib/services/monetization-service";

export async function GET(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const result = await listSubscriptionsForCaller(auth.account.id);
    return NextResponse.json({ status: "ok", ...result });
  } catch (err: any) {
    console.error("[/api/subscriptions]", err);
    return NextResponse.json(
      { error: "Failed to load subscriptions" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    if (!body.partnerType || !body.partnerId || !body.status) {
      return NextResponse.json(
        { error: "partnerType, partnerId, and status are required" },
        { status: 400 }
      );
    }

    const subscription = await upsertPartnerSubscriptionByAdmin({
      callerId: auth.account.id,
      partnerType: body.partnerType,
      partnerId: body.partnerId,
      status: body.status,
      annualFeeEtb:
        body.annualFeeEtb !== undefined && body.annualFeeEtb !== ""
          ? Number(body.annualFeeEtb)
          : undefined,
      periodDays:
        body.periodDays !== undefined && body.periodDays !== ""
          ? Number(body.periodDays)
          : undefined,
      notes: body.notes,
    });

    return NextResponse.json({ status: "ok", subscription });
  } catch (err: any) {
    const msg = err.message || "Failed to update subscription";
    const status = msg.includes("Unauthorized")
      ? 403
      : msg.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
