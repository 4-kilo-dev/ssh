import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { checkVenueAccess } from "@/lib/services/venue-staff-service";
import {
  createVenuePayoutAccount,
  listVenuePayoutAccounts,
  resolveVenueSettlementConfig,
} from "@/lib/services/settlement-service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;
  try {
    const access = await checkVenueAccess(id, auth.account.id, "manager");
    if (!access.authorized) {
      return NextResponse.json(
        { error: "Forbidden: venue manager or concierge access required" },
        { status: 403 }
      );
    }

    const [accounts, config] = await Promise.all([
      listVenuePayoutAccounts(id),
      resolveVenueSettlementConfig(id),
    ]);

    return NextResponse.json({
      status: "ok",
      payoutAccounts: accounts,
      settlementConfig: config,
    });
  } catch (err: any) {
    const msg = err.message || "Failed to load payout accounts";
    return NextResponse.json({ error: msg }, { status: msg.includes("not found") ? 404 : 400 });
  }
}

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
    const created = await createVenuePayoutAccount({
      venueId: id,
      callerId: auth.account.id,
      provider: body.provider,
      accountHolderName: body.accountHolderName,
      accountNumber: body.accountNumber,
      merchantCode: body.merchantCode ?? null,
      gatewayProvider: body.gatewayProvider,
      gatewaySubaccountId: body.gatewaySubaccountId,
      isPrimary: body.isPrimary,
      verified: body.verified,
    });

    return NextResponse.json({ status: "ok", payoutAccount: created }, { status: 201 });
  } catch (err: any) {
    const msg = err.message || "Failed to create payout account";
    const status = msg.includes("Unauthorized")
      ? 403
      : msg.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
