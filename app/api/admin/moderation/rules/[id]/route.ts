import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import {
  deleteModerationRule,
  updateModerationRule,
} from "@/lib/services/chat-moderation-service";

type RouteParams = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: RouteParams) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const rule = await updateModerationRule({
      callerId: auth.account.id,
      ruleId: id,
      name: body.name,
      pattern: body.pattern,
      action: body.action,
      description: body.description,
      isActive: body.isActive,
    });
    return NextResponse.json({ status: "ok", rule });
  } catch (err) {
    return apiErrorResponse(err, "Failed to update moderation rule");
  }
}

export async function DELETE(req: Request, { params }: RouteParams) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await params;
    await deleteModerationRule(auth.account.id, id);
    return NextResponse.json({ status: "ok", success: true });
  } catch (err) {
    return apiErrorResponse(err, "Failed to delete moderation rule");
  }
}
