import { NextResponse } from "next/server";
import { verifyCredentials } from "@/lib/services/account-service";
import { createSession, serializeSessionCookie, isMobileClient } from "@/lib/auth/session";
import { checkRateLimit, getClientIp } from "@/lib/auth/rate-limit";
import { normalizeEthiopianPhone } from "@/lib/phone";

const LOGIN_WINDOW_MS = 15 * 60_000;
const LOGIN_LIMIT = 10;

/**
 * POST /api/auth/login
 *
 * Authenticates with phone + password, creates an active session,
 * and sets an HTTP-only session cookie.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { phone, password } = body;

    if (!phone || typeof phone !== "string" || !password || typeof password !== "string") {
      return NextResponse.json(
        { status: "error", error: "Phone and password are required" },
        { status: 400 }
      );
    }

    const ip = getClientIp(req);
    const phoneKey = normalizeEthiopianPhone(phone) ?? phone.trim();
    const rate = await checkRateLimit(`login:${ip}:${phoneKey}`, LOGIN_LIMIT, LOGIN_WINDOW_MS);
    if (!rate.allowed) {
      return NextResponse.json(
        { status: "error", error: "Too many sign-in attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    // 1. Verify credentials with timing-safe comparison
    const account = await verifyCredentials(phone, password);
    if (!account) {
      return NextResponse.json(
        { status: "error", error: "Invalid phone number or password" },
        { status: 401 }
      );
    }

    // 2. Create server-side session
    const userAgent = req.headers.get("user-agent") ?? undefined;
    const session = await createSession(account.id, { userAgent });

    // 3. Serialize cookie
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
        // Mobile app only: it stores this token and sends it as a Bearer token.
        ...(isMobileClient(req)
          ? { sessionToken: session.sessionToken, expiresAt: session.expiresAt }
          : {}),
      },
      {
        status: 200,
        headers: { "Set-Cookie": cookieHeader },
      }
    );
  } catch (error) {
    console.error("[/api/auth/login]", error);
    const message = "Authentication error";
    return NextResponse.json({ status: "error", error: message }, { status: 500 });
  }
}
