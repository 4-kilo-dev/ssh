import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import type { PartnerType } from "@/lib/db/schema";
import {
  getCreditWalletAndLedgerForPartner,
  listCreditsForCaller,
} from "@/lib/services/credit-service";

export async function GET(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const partnerType = searchParams.get("partnerType") as PartnerType | null;
    const partnerId = searchParams.get("partnerId");

    if (partnerType && partnerId) {
      const detail = await getCreditWalletAndLedgerForPartner(
        partnerType,
        partnerId,
        auth.account.id
      );
      return NextResponse.json({ status: "ok", ...detail });
    }

    const list = await listCreditsForCaller(auth.account.id);
    return NextResponse.json({ status: "ok", ...list });
  } catch (err) {
    return apiErrorResponse(err, "Failed to load credit wallet");
  }
}
