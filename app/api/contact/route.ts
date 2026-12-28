import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getSessionTokenFromRequest } from "@/lib/auth/session";
import { checkRateLimit, getClientIp } from "@/lib/auth/rate-limit";
import { getDb } from "@/lib/db/client";
import { accounts } from "@/lib/db/schema";
import { logAuditEvent } from "@/lib/services/audit-service";
import { createNotification } from "@/lib/services/notification-service";
import { createTicket } from "@/lib/services/ticket-service";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await checkRateLimit(`contact:${ip}`, 10, 15 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many messages sent. Please wait a few minutes before trying again." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json().catch(() => ({}));
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const message = typeof body?.message === "string" ? body.message.trim() : "";

    if (!name) {
      return NextResponse.json({ error: "Please enter your name" }, { status: 400 });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Please enter a valid email address" }, { status: 400 });
    }
    if (!message) {
      return NextResponse.json({ error: "Please enter a message" }, { status: 400 });
    }

    let callerId: string | null = null;
    if (getSessionTokenFromRequest(req)) {
      const auth = await authenticateSession(req);
      if (auth.account) callerId = auth.account.id;
    }

    if (callerId) {
      await createTicket({
        authorId: callerId,
        category: "general",
        subject: `Contact message from ${name}`,
        message: email ? `Email: ${email}\n\n${message}` : message,
      });
    } else {
      await logAuditEvent({
        actorId: null,
        action: "contact.submitted",
        targetType: "contact",
        targetId: "public",
        metadata: { name, email: email || null, message },
      });
    }

    const admins = await getDb()
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.role, "super_admin"));
    for (const admin of admins) {
      await createNotification({
        accountId: admin.id,
        kind: "inquiry",
        title: `Contact form: ${name}`,
        body: `${email ? `(${email}) ` : ""}${message.slice(0, 140)}`,
        href: "/admin?tab=tickets",
      });
    }

    return NextResponse.json({ status: "ok" }, { status: 201 });
  } catch (err) {
    console.error("[/api/contact POST]", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
