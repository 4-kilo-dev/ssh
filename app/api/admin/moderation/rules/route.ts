import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import type { ModerationRuleAction, ModerationRuleType } from "@/lib/db/schema";
import {
  createModerationRule,
  listModerationRules,
} from "@/lib/services/chat-moderation-service";

export async function GET(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const rules = await listModerationRules(auth.account.id);
    return NextResponse.json({ status: "ok", rules });
  } catch (err) {
    return apiErrorResponse(err, "Failed to load moderation rules");
  }
}

export async function POST(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const body = await req.json().catch(() => ({}));
    const rule = await createModerationRule({
      callerId: auth.account.id,
      name: String(body.name ?? ""),
      ruleType: (body.ruleType ?? "keyword") as ModerationRuleType,
      pattern: String(body.pattern ?? ""),
      action: (body.action ?? "warn_and_flag") as ModerationRuleAction,
      description: body.description ?? null,
    });
    return NextResponse.json({ status: "ok", rule }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, "Failed to create moderation rule");
  }
}
