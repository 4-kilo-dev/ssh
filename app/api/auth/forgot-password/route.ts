import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { checkRateLimit, getClientIp } from "@/lib/auth/rate-limit";
import { normalizeEthiopianPhone } from "@/lib/phone";
import { requestPasswordResetOtp } from "@/lib/services/password-reset-service";

const FORGOT_WINDOW_MS = 15 * 60_000;
const FORGOT_PHONE_LIMIT = 3;
const FORGOT_IP_LIMIT = 10;

const GENERIC_MESSAGE =
  "If an account with a linked Telegram exists for this phone number, a 6-digit reset code has been sent to your Telegram chat.";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawPhone = typeof body?.phone === "string" ? body.phone.trim() : "";

    if (!rawPhone) {
      return NextResponse.json(
        { status: "error", error: "Phone number is required" },
        { status: 400 }
      );
    }

    const ip = getClientIp(req);
    const phoneKey = normalizeEthiopianPhone(rawPhone) ?? rawPhone;
    const phoneRate = await checkRateLimit(
      `forgot-password:${ip}:${phoneKey}`,
      FORGOT_PHONE_LIMIT,
      FORGOT_WINDOW_MS
    );
    const ipRate = await checkRateLimit(
      `forgot-password-ip:${ip}`,
      FORGOT_IP_LIMIT,
      FORGOT_WINDOW_MS
    );

    if (!phoneRate.allowed || !ipRate.allowed) {
      const retryAfter = Math.max(phoneRate.retryAfterSeconds, ipRate.retryAfterSeconds);
      return NextResponse.json(
        { status: "error", error: "Too many reset requests. Please try again later." },
        { status: 429, headers: { "Retry-After": String(retryAfter) } }
      );
    }

    await requestPasswordResetOtp(rawPhone);

    return NextResponse.json({
      status: "ok",
      message: GENERIC_MESSAGE,
    });
  } catch (err) {
    return apiErrorResponse(err, "Unable to process password reset request");
  }
}
