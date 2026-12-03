import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import {
  deletePartnerReceivingAccount,
  updatePartnerReceivingAccount,
} from "@/lib/services/receiving-account-service";

type RouteParams = {
  params: Promise<{ id: string }>;
};

export async function PATCH(req: Request, { params }: RouteParams) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await params;
    const body = await req.json().catch(() => ({}));

    const updated = await updatePartnerReceivingAccount({
      accountId: id,
      callerId: auth.account.id,
      provider: body.provider,
      bankName: body.bankName,
      accountHolderName: body.accountHolderName,
      accountNumber: body.accountNumber,
      isPrimary: body.isPrimary,
      isActive: body.isActive,
    });

    return NextResponse.json({ status: "ok", account: updated });
  } catch (err) {
    return apiErrorResponse(err, "Failed to update receiving account");
  }
}

export async function DELETE(req: Request, { params }: RouteParams) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await params;
    await deletePartnerReceivingAccount(id, auth.account.id);
    return NextResponse.json({ status: "ok", success: true });
  } catch (err) {
    return apiErrorResponse(err, "Failed to delete receiving account");
  }
}
