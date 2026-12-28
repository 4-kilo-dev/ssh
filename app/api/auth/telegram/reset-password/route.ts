import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { checkRateLimit, getClientIp } from "@/lib/auth/rate-limit";
import { createSession, serializeSessionCookie } from "@/lib/auth/session";
import { resetPasswordViaTelegramInitData } from "@/lib/services/password-reset-service";

const TG_RESET_WINDOW_MS = 15 * 60_000;
const TG_RESET_LIMIT = 10;

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rate = await checkRateLimit(`tg-reset:${ip}`, TG_RESET_LIMIT, TG_RESET_WINDOW_MS);
    if (!rate.allowed) {
      return NextResponse.json(
        { status: "error", error: "Too many attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json().catch(() => ({}));
    const initData = typeof body?.initData === "string" ? body.initData : "";
    const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";

    const account = await resetPasswordViaTelegramInitData({ initData, newPassword });

    const session = await createSession(account.id, {
      userAgent: req.headers.get("user-agent") ?? "Telegram Mini App",
    });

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
      },
      {
        status: 200,
        headers: {
          "Set-Cookie": serializeSessionCookie(session.sessionToken, session.expiresAt),
        },
      }
    );
  } catch (err) {
    return apiErrorResponse(err, "Unable to update password via Telegram");
  }
}
