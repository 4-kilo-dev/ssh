import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { listAllChatsForAdmin } from "@/lib/services/chat-moderation-service";

export async function GET(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { searchParams } = new URL(req.url);
    const flaggedOnly = searchParams.get("flaggedOnly") === "true";
    const typeParam = searchParams.get("threadType");
    const threadType =
      typeParam === "venue" || typeParam === "vendor" ? typeParam : undefined;
    const threads = await listAllChatsForAdmin(auth.account.id, {
      flaggedOnly,
      threadType,
    });
    return NextResponse.json({ status: "ok", threads });
  } catch (err) {
    return apiErrorResponse(err, "Failed to load admin chats");
  }
}
