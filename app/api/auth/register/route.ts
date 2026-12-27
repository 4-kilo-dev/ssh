import { NextResponse } from "next/server";
import { createAccountWithPassword, getAccountByPhone } from "@/lib/services/account-service";
import { createSession, serializeSessionCookie, isMobileClient } from "@/lib/auth/session";
import { checkRateLimit, getClientIp } from "@/lib/auth/rate-limit";
import { normalizeEthiopianPhone } from "@/lib/phone";

const REGISTER_WINDOW_MS = 15 * 60_000;
const REGISTER_PHONE_LIMIT = 10;
const REGISTER_IP_LIMIT = 30;

/**
 * POST /api/auth/register
 *
 * Self sign-up for customers (role "user") with name + phone + password.
 * Venue managers, vendors and admins are still created by staff.
 * Creates a session right away so the person is signed in after sign-up.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { name, phone, password } = body ?? {};

    const trimmedName = typeof name === "string" ? name.trim() : "";
    if (!trimmedName || trimmedName.length > 80) {
      return NextResponse.json(
        { status: "error", error: "Please enter your name (up to 80 characters)" },
        { status: 400 }
      );
    }

    const normalizedPhone = typeof phone === "string" ? normalizeEthiopianPhone(phone) : null;
    if (!normalizedPhone) {
      return NextResponse.json(
        { status: "error", error: "Please enter a valid Ethiopian mobile number, e.g. 0911 223344" },
        { status: 400 }
      );
    }

    if (typeof password !== "string" || password.length < 8) {
      return NextResponse.json(
        { status: "error", error: "Password must be at least 8 characters" },
        { status: 400 }
      );
    }

    const ip = getClientIp(req);
    const phoneRate = await checkRateLimit(
      `register:${ip}:${normalizedPhone}`,
      REGISTER_PHONE_LIMIT,
      REGISTER_WINDOW_MS
    );
    const ipRate = await checkRateLimit(`register-ip:${ip}`, REGISTER_IP_LIMIT, REGISTER_WINDOW_MS);
    if (!phoneRate.allowed || !ipRate.allowed) {
      const retryAfter = Math.max(phoneRate.retryAfterSeconds, ipRate.retryAfterSeconds);
      return NextResponse.json(
        { status: "error", error: "Too many sign-up attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(retryAfter) } }
      );
    }

    const existing = await getAccountByPhone(normalizedPhone);
    if (existing) {
      return NextResponse.json(
        { status: "error", error: "An account with this phone number already exists. Please sign in." },
        { status: 409 }
      );
    }

    let account;
    try {
      account = await createAccountWithPassword({
        name: trimmedName,
        phone: normalizedPhone,
        role: "user",
        password,
      });
    } catch (err: any) {
      // Unique violation if two sign-ups race for the same phone
      if (err?.code === "23505") {
        return NextResponse.json(
          { status: "error", error: "An account with this phone number already exists. Please sign in." },
          { status: 409 }
        );
      }
      throw err;
    }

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
      { status: 201, headers: { "Set-Cookie": cookieHeader } }
    );
  } catch (error) {
    console.error("[/api/auth/register]", error);
    const message = "Sign-up failed";
    return NextResponse.json({ status: "error", error: message }, { status: 500 });
  }
}
