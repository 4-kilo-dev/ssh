import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { testModerationSample } from "@/lib/services/chat-moderation-service";

export async function POST(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const body = await req.json().catch(() => ({}));
    const result = await testModerationSample({
      callerId: auth.account.id,
      sampleText: String(body.sampleText ?? ""),
      draftRuleType: body.draftRuleType,
      draftPattern: body.draftPattern,
      draftAction: body.draftAction,
    });
    return NextResponse.json({ status: "ok", result });
  } catch (err) {
    return apiErrorResponse(err, "Failed to test moderation sample");
  }
}
