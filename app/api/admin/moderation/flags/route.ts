import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import {
  listModerationFlags,
  reviewModerationFlag,
} from "@/lib/services/chat-moderation-service";

export async function GET(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") || undefined;
    const flags = await listModerationFlags(auth.account.id, status);
    return NextResponse.json({ status: "ok", flags });
  } catch (err) {
    return apiErrorResponse(err, "Failed to load moderation flags");
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const body = await req.json().catch(() => ({}));
    const result = await reviewModerationFlag({
      callerId: auth.account.id,
      flagId: String(body.flagId ?? ""),
      status: body.status === "false_positive" ? "false_positive" : "confirmed_violation",
      reviewNote: body.reviewNote,
      allowlistPhrase: body.allowlistPhrase,
    });
    return NextResponse.json({ status: "ok", ...result });
  } catch (err) {
    return apiErrorResponse(err, "Failed to review moderation flag");
  }
}
