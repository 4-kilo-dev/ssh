import { NextRequest, NextResponse } from "next/server";
import { processGatewaySplitWebhook } from "@/lib/services/settlement-service";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signatureHeader = req.headers.get("x-yabota-signature");

    const result = await processGatewaySplitWebhook({
      rawBody,
      signatureHeader,
    });

    return NextResponse.json({
      status: "ok",
      idempotent: result.idempotent,
      payment: result.payment,
    });
  } catch (err: any) {
    const msg = err.message || "Webhook verification failed";
    const status = msg.includes("signature")
      ? 401
      : msg.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
