import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { updateFeeStatementByAdmin } from "@/lib/services/monetization-service";

export async function PATCH(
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
    const updated = await updateFeeStatementByAdmin({
      callerId: auth.account.id,
      statementId: id,
      status: body.status,
      notes: body.notes,
    });
    return NextResponse.json({ status: "ok", statement: updated });
  } catch (err: any) {
    const msg = err.message || "Failed to update fee statement";
    const status = msg.includes("Unauthorized")
      ? 403
      : msg.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
