import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { checkRateLimit, getClientIp } from "@/lib/auth/rate-limit";
import {
  createSession,
  isMobileClient,
  serializeSessionCookie,
} from "@/lib/auth/session";
import { normalizeEthiopianPhone } from "@/lib/phone";
import {
  resetPasswordWithLinkToken,
  resetPasswordWithOtp,
  validatePasswordResetLinkToken,
} from "@/lib/services/password-reset-service";

const RESET_WINDOW_MS = 15 * 60_000;
const RESET_LIMIT = 10;

export async function GET(req: Request) {
  try {
    const token = new URL(req.url).searchParams.get("token") || "";
    const result = await validatePasswordResetLinkToken(token);
    if (!result.valid) {
      return NextResponse.json(
        { valid: false, error: result.reason ?? "Invalid or expired reset link" },
        { status: 400 }
      );
    }
    return NextResponse.json({
      valid: true,
      account: result.account,
    });
  } catch (err) {
    return apiErrorResponse(err, "Unable to verify reset link");
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";

    const ip = getClientIp(req);
    const targetKey = token
      ? `token:${token.slice(0, 16)}`
      : `phone:${normalizeEthiopianPhone(phone) ?? phone}`;
    const rate = await checkRateLimit(
      `reset-password:${ip}:${targetKey}`,
      RESET_LIMIT,
      RESET_WINDOW_MS
    );

    if (!rate.allowed) {
      return NextResponse.json(
        { status: "error", error: "Too many reset attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const account = token
      ? await resetPasswordWithLinkToken({ token, newPassword })
      : await resetPasswordWithOtp({ phone, code, newPassword });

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
    return apiErrorResponse(err, "Failed to reset password");
  }
}
