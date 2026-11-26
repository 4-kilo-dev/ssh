import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getDb } from "@/lib/db/client";
import { paymentTransactions } from "@/lib/db/schema";
import {
  processGatewaySplitWebhook,
  signGatewayWebhookPayload,
} from "@/lib/services/settlement-service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_PAYMENT_SIMULATION !== "true"
  ) {
    return NextResponse.json(
      { error: "Split payment simulation is disabled in production" },
      { status: 403 }
    );
  }

  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  if (auth.account.role !== "super_admin") {
    return NextResponse.json(
      { error: "Forbidden: super_admin required to simulate split webhook" },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  try {
    const db = getDb();
    const [payment] = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.id, id))
      .limit(1);

    if (!payment) {
      return NextResponse.json({ error: "Payment transaction not found" }, { status: 404 });
    }
    if (payment.settlementMode !== "gateway_split") {
      return NextResponse.json(
        { error: "Only gateway_split intents can be settled with simulate-split" },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const event = body.event === "charge.failed" ? "charge.failed" : "charge.success";
    const payload = JSON.stringify({
      event,
      referenceCode: payment.referenceCode,
      providerTxnId: `SIM-GW-${payment.referenceCode}`,
      amountEtb: payment.amountEtb,
      subaccountId: payment.gatewaySubaccountId,
    });
    const sig = signGatewayWebhookPayload(payload);

    const result = await processGatewaySplitWebhook({
      rawBody: payload,
      signatureHeader: sig,
    });

    return NextResponse.json({
      status: "ok",
      idempotent: result.idempotent,
      payment: result.payment,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to simulate split webhook" },
      { status: 400 }
    );
  }
}
