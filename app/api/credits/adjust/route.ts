import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import type { PartnerType } from "@/lib/db/schema";
import { adjustOrReverseCreditByAdmin } from "@/lib/services/credit-service";

export async function POST(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const result = await adjustOrReverseCreditByAdmin({
      callerId: auth.account.id,
      partnerType: body.partnerType as PartnerType,
      partnerId: String(body.partnerId ?? ""),
      entryType: body.entryType === "admin_reversal" ? "admin_reversal" : "admin_adjustment",
      amountEtb: Number(body.amountEtb),
      referenceType: body.referenceType ?? null,
      referenceId: body.referenceId ?? null,
      note: String(body.note ?? ""),
    });

    return NextResponse.json({ status: "ok", ...result });
  } catch (err) {
    return apiErrorResponse(err, "Failed to adjust credit balance");
  }
}
