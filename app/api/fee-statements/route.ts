import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { isPlatformOpsRole } from "@/lib/services/venue-staff-service";
import {
  createManualFeeStatement,
  generateVenueFeeStatement,
  listFeeStatementsForCaller,
} from "@/lib/services/monetization-service";

export async function GET(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const statements = await listFeeStatementsForCaller(auth.account.id);
    return NextResponse.json({ status: "ok", statements });
  } catch (err: any) {
    console.error("[/api/fee-statements]", err);
    return NextResponse.json(
      { error: "Failed to list fee statements" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  if (!isPlatformOpsRole(auth.account.role)) {
    return NextResponse.json(
      { error: "Forbidden: Operations or Super Admin access required" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const mode = body.mode === "manual" ? "manual" : "from_ledger";

    if (mode === "from_ledger") {
      if (!body.venueId) {
        return NextResponse.json(
          { error: "venueId is required to generate a statement from ledger" },
          { status: 400 }
        );
      }

      const statement = await generateVenueFeeStatement({
        callerId: auth.account.id,
        venueId: body.venueId,
        periodStart: body.periodStart ? new Date(body.periodStart) : undefined,
        periodEnd: body.periodEnd ? new Date(body.periodEnd) : undefined,
        notes: body.notes,
      });

      return NextResponse.json({ status: "ok", statement }, { status: 201 });
    }

    if (!body.partnerType || !body.partnerId) {
      return NextResponse.json(
        { error: "partnerType and partnerId are required for manual fee statement" },
        { status: 400 }
      );
    }

    const statement = await createManualFeeStatement({
      callerId: auth.account.id,
      partnerType: body.partnerType,
      partnerId: body.partnerId,
      totalAmountEtb: Number(body.totalAmountEtb),
      periodStart: body.periodStart ? new Date(body.periodStart) : new Date(),
      periodEnd: body.periodEnd ? new Date(body.periodEnd) : new Date(),
      notes: body.notes,
    });

    return NextResponse.json({ status: "ok", statement }, { status: 201 });
  } catch (err: any) {
    const msg = err.message || "Failed to create fee statement";
    const status = msg.includes("Unauthorized")
      ? 403
      : msg.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
