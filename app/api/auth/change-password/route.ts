import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { authenticateSession } from "@/lib/auth/require-auth";
import {
  createSession,
  isMobileClient,
  serializeSessionCookie,
} from "@/lib/auth/session";
import { changeAccountPassword } from "@/lib/services/password-reset-service";

const CHANGE_WINDOW_MS = 15 * 60_000;
const CHANGE_LIMIT = 10;

export async function POST(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json(
        { status: "error", error: auth.error },
        { status: auth.status }
      );
    }

    const rate = await checkRateLimit(
      `change-password:${auth.account.id}`,
      CHANGE_LIMIT,
      CHANGE_WINDOW_MS
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { status: "error", error: "Too many password change attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json().catch(() => ({}));
    const currentPassword =
      typeof body?.currentPassword === "string" ? body.currentPassword : "";
    const newPassword =
      typeof body?.newPassword === "string" ? body.newPassword : "";

    const account = await changeAccountPassword({
      accountId: auth.account.id,
      currentPassword,
      newPassword,
    });

    const userAgent = req.headers.get("user-agent") ?? undefined;
    const session = await createSession(account.id, { userAgent });
    const cookieHeader = serializeSessionCookie(session.sessionToken, session.expiresAt);

    return NextResponse.json(
      {
        status: "ok",
        account: {
          id: account.id,
          name: account.name,
          phone: account.phone,
          role: account.role,
          telegramId: account.telegramId,
        },
        ...(isMobileClient(req)
          ? { sessionToken: session.sessionToken, expiresAt: session.expiresAt }
          : {}),
      },
      {
        status: 200,
        headers: { "Set-Cookie": cookieHeader },
      }
    );
  } catch (err) {
    return apiErrorResponse(err, "Failed to change password");
  }
}
