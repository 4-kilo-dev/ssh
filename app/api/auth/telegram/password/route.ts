import { NextResponse } from "next/server";
import { getDb } from "@/lib/db/client";
import { accounts } from "@/lib/db/schema";
import { createAccount, hasCredentials, setPassword } from "@/lib/services/account-service";
import { createSession, serializeSessionCookie } from "@/lib/auth/session";
import { verifyTelegramInitData } from "@/lib/auth/telegram";
import { checkRateLimit, getClientIp } from "@/lib/auth/rate-limit";
import { eq } from "drizzle-orm";

const TG_PASS_WINDOW_MS = 15 * 60_000;
const TG_PASS_LIMIT = 20;

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rate = await checkRateLimit(`tg-pass:${ip}`, TG_PASS_LIMIT, TG_PASS_WINDOW_MS);
    if (!rate.allowed) {
      return NextResponse.json(
        { status: "error", error: "Too many attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json().catch(() => ({}));
    const user = verifyTelegramInitData(typeof body?.initData === "string" ? body.initData : "");
    const password = typeof body?.password === "string" ? body.password : "";
    if (password.length < 8) return NextResponse.json({ status: "error", error: "Password must be at least 8 characters" }, { status: 400 });
    const telegramId = String(user.id);
    const name = [user.first_name, user.last_name].filter(Boolean).join(" ").trim() || "Telegram user";
    const db = getDb();
    let [account] = await db.select().from(accounts).where(eq(accounts.telegramId, telegramId)).limit(1);
    if (!account) account = await createAccount({ name, phone: `telegram:${telegramId}`, role: "user", telegramId });
    if (await hasCredentials(account.id)) return NextResponse.json({ status: "error", error: "Your password is already set. Use Continue with Telegram." }, { status: 409 });
    await setPassword(account.id, password);
    const session = await createSession(account.id, { userAgent: req.headers.get("user-agent") ?? "Telegram Mini App" });
    const response = NextResponse.json({ status: "ok", account: { id: account.id, name: account.name, role: account.role, telegramId: account.telegramId } });
    response.headers.set("Set-Cookie", serializeSessionCookie(session.sessionToken, session.expiresAt));
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to create password";
    return NextResponse.json({ status: "error", error: message }, { status: message.includes("not configured") ? 503 : 400 });
  }
}
