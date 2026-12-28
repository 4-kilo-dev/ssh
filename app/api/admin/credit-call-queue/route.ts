import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import type { PartnerType } from "@/lib/db/schema";
import {
  listCreditCallQueue,
  logWorkerCreditCall,
} from "@/lib/services/credit-service";

export async function GET(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const queue = await listCreditCallQueue(auth.account.id);
    return NextResponse.json({ status: "ok", ...queue });
  } catch (err) {
    return apiErrorResponse(err, "Failed to load credit call queue");
  }
}

export async function POST(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const body = await req.json().catch(() => ({}));
    const wallet = await logWorkerCreditCall({
      callerId: auth.account.id,
      partnerType: body.partnerType as PartnerType,
      partnerId: String(body.partnerId ?? ""),
      notes: String(body.notes ?? ""),
      sendReminder: Boolean(body.sendReminder),
    });
    return NextResponse.json({ status: "ok", wallet });
  } catch (err) {
    return apiErrorResponse(err, "Failed to log worker credit call");
  }
}
