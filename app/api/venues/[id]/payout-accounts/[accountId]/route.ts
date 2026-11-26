import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import {
  deleteVenuePayoutAccount,
  updateVenuePayoutAccount,
} from "@/lib/services/settlement-service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; accountId: string }> }
) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id, accountId } = await context.params;
  try {
    const body = await req.json();
    const updated = await updateVenuePayoutAccount({
      venueId: id,
      accountId,
      callerId: auth.account.id,
      provider: body.provider,
      accountHolderName: body.accountHolderName,
      accountNumber: body.accountNumber,
      merchantCode: body.merchantCode,
      gatewayProvider: body.gatewayProvider,
      gatewaySubaccountId: body.gatewaySubaccountId,
      isPrimary: body.isPrimary,
      verified: body.verified,
    });

    return NextResponse.json({ status: "ok", payoutAccount: updated });
  } catch (err: any) {
    const msg = err.message || "Failed to update payout account";
    const status = msg.includes("Unauthorized")
      ? 403
      : msg.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; accountId: string }> }
) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id, accountId } = await context.params;
  try {
    await deleteVenuePayoutAccount(id, accountId, auth.account.id);
    return NextResponse.json({ status: "ok", success: true });
  } catch (err: any) {
    const msg = err.message || "Failed to delete payout account";
    const status = msg.includes("Unauthorized")
      ? 403
      : msg.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
