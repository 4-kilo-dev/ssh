import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { listNotificationsForAccount } from "@/lib/services/notification-service";

export async function GET(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const limitParam = new URL(req.url).searchParams.get("limit");
    const limit = limitParam ? parseInt(limitParam, 10) : 50;
    const data = await listNotificationsForAccount(
      auth.account.id,
      Number.isFinite(limit) ? limit : 50
    );
    return NextResponse.json(data);
  } catch (err) {
    console.error("[/api/notifications]", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
