import { NextResponse } from "next/server";
import { validateOnboardingToken, consumeOnboardingToken } from "@/lib/auth/tokens";
import { setPassword, getAccountById, hasCredentials } from "@/lib/services/account-service";
import {
  createSession,
  revokeAllAccountSessions,
  serializeSessionCookie,
  isMobileClient,
} from "@/lib/auth/session";
import { checkRateLimit, getClientIp } from "@/lib/auth/rate-limit";

const ONBOARD_WINDOW_MS = 15 * 60_000;
const ONBOARD_LIMIT = 10;

/**
 * POST /api/auth/onboard/set-password
 *
 * Consumes a one-time onboarding token, sets the account password,
 * creates an active session, and sets an HTTP-only session cookie.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { token, password } = body;

    if (!token || typeof token !== "string") {
      return NextResponse.json({ status: "error", error: "Token is required" }, { status: 400 });
    }

    if (!password || typeof password !== "string" || password.length < 8) {
      return NextResponse.json(
        { status: "error", error: "Password must be at least 8 characters" },
        { status: 400 }
      );
    }

    const ip = getClientIp(req);
    const rate = await checkRateLimit(`onboard:${ip}:${token.slice(0, 16)}`, ONBOARD_LIMIT, ONBOARD_WINDOW_MS);
    if (!rate.allowed) {
      return NextResponse.json(
        { status: "error", error: "Too many password setup attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    // 1. Validate onboarding token and verify target account before consuming
    const check = await validateOnboardingToken(token);
    if (!check.valid || !check.accountId) {
      return NextResponse.json(
        { status: "error", error: check.reason ?? "Invalid onboarding token" },
        { status: 400 }
      );
    }

    const account = await getAccountById(check.accountId);
    if (!account) {
      return NextResponse.json({ status: "error", error: "Account not found" }, { status: 404 });
    }
    if (!account.isActive) {
      return NextResponse.json({ status: "error", error: "Account is inactive" }, { status: 403 });
    }

    // Onboarding tokens only set an account's FIRST password. Every legitimate issuer
    // (staff add/invite, admin partner onboarding, ops staff provisioning) issues them only
    // for accounts without credentials. Password changes for existing accounts go through
    // the separate reset flows (/api/auth/reset-password with OTP or admin reset link).
    // Refusing here stops a stray onboarding token from overwriting a password (C1).
    if (await hasCredentials(account.id)) {
      return NextResponse.json(
        {
          status: "error",
          error: "This account already has a password. Sign in, or use Forgot Password to reset it.",
        },
        { status: 409 }
      );
    }

    // 2. Atomically consume token (enforces single-use and expiration)
    await consumeOnboardingToken(token);

    // 3. Set the password hash and revoke any prior sessions
    await setPassword(account.id, password);
    await revokeAllAccountSessions(account.id);

    // 4. Create resilient server session
    const userAgent = req.headers.get("user-agent") ?? undefined;
    const session = await createSession(account.id, { userAgent });

    // 5. Serialize HTTP-only cookie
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
    const message = error instanceof Error ? error.message : "Failed to set password";
    return NextResponse.json({ status: "error", error: message }, { status: 400 });
  }
}
