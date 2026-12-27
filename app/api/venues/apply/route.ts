import { NextRequest, NextResponse } from "next/server";
import { inArray } from "drizzle-orm";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getSessionTokenFromRequest } from "@/lib/auth/session";
import { checkRateLimit, getClientIp } from "@/lib/auth/rate-limit";
import { getDb } from "@/lib/db/client";
import { accounts } from "@/lib/db/schema";
import { normalizeEthiopianPhone } from "@/lib/phone";
import { logAuditEvent } from "@/lib/services/audit-service";
import { createNotification } from "@/lib/services/notification-service";
import { createTicket } from "@/lib/services/ticket-service";
import { publishDataChanged } from "@/lib/realtime/notify";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await checkRateLimit(`venue-apply:${ip}`, 8, 15 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many applications submitted. Please wait a few minutes and try again." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json().catch(() => ({}));
    const venueName = typeof body?.venueName === "string" ? body.venueName.trim() : "";
    const area = typeof body?.area === "string" ? body.area.trim() : "";
    const type = typeof body?.type === "string" ? body.type.trim() : "";
    const managerName = typeof body?.managerName === "string" ? body.managerName.trim() : "";
    const phoneRaw = typeof body?.phone === "string" ? body.phone.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const notes =
      typeof body?.description === "string"
        ? body.description.trim()
        : typeof body?.notes === "string"
        ? body.notes.trim()
        : "";

    const rawCapacity = body?.capacity !== undefined && body?.capacity !== "" ? Number(body.capacity) : null;
    const rawPrice =
      body?.startingPriceEtb !== undefined && body?.startingPriceEtb !== ""
        ? Number(body.startingPriceEtb)
        : null;

    if (!venueName) {
      return NextResponse.json({ error: "Venue name is required" }, { status: 400 });
    }
    if (!area) {
      return NextResponse.json({ error: "Area in Addis Ababa is required" }, { status: 400 });
    }
    if (!type) {
      return NextResponse.json({ error: "Venue type is required" }, { status: 400 });
    }
    if (!managerName) {
      return NextResponse.json({ error: "Manager full name is required" }, { status: 400 });
    }

    const normalizedPhone = normalizeEthiopianPhone(phoneRaw);
    if (!normalizedPhone) {
      return NextResponse.json(
        { error: "Enter a valid Ethiopian phone number" },
        { status: 400 }
      );
    }

    if (email && !EMAIL_RE.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address" },
        { status: 400 }
      );
    }

    const capacity =
      rawCapacity !== null && Number.isFinite(rawCapacity) && rawCapacity > 0
        ? Math.round(rawCapacity)
        : null;
    const startingPriceEtb =
      rawPrice !== null && Number.isFinite(rawPrice) && rawPrice > 0
        ? Math.round(rawPrice)
        : null;

    let callerId: string | null = null;
    if (getSessionTokenFromRequest(req)) {
      const auth = await authenticateSession(req);
      if (auth.account) callerId = auth.account.id;
    }

    const summaryLines = [
      `Venue: ${venueName}`,
      `Type: ${type}`,
      `Area: ${area}`,
      `Manager: ${managerName}`,
      `Phone: ${normalizedPhone}`,
      email ? `Email: ${email}` : null,
      capacity ? `Max Capacity: ${capacity.toLocaleString()} guests` : null,
      startingPriceEtb ? `Starting Price: ETB ${startingPriceEtb.toLocaleString()}` : null,
      notes ? `\nDetails:\n${notes}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    await logAuditEvent({
      actorId: callerId,
      action: "venue_application.submitted",
      targetType: "venue_application",
      targetId: "public",
      metadata: {
        venueName,
        area,
        type,
        managerName,
        phone: normalizedPhone,
        email: email || null,
        capacity,
        startingPriceEtb,
        notes: notes || null,
      },
    });

    let ticket: { id: string } | null = null;
    if (callerId) {
      ticket = await createTicket({
        authorId: callerId,
        category: "venue_application",
        subject: `Venue manager application: ${venueName}`,
        message: summaryLines,
      });
    }

    const admins = await getDb()
      .select({ id: accounts.id })
      .from(accounts)
      .where(inArray(accounts.role, ["super_admin", "ops_admin"]));

    for (const admin of admins) {
      await createNotification({
        accountId: admin.id,
        kind: "booking",
        title: "New venue manager application",
        body: `${venueName} (${type}, ${area}) — ${managerName}, ${normalizedPhone}`,
        href: ticket ? "/admin?tab=tickets" : "/admin?tab=onboard",
      });
    }

    publishDataChanged({
      domains: ["notifications", "tickets", "admin"],
      includeAdmins: true,
    }).catch(() => {});

    return NextResponse.json(
      {
        status: "ok",
        application: {
          venueName,
          area,
          type,
          managerName,
          phone: normalizedPhone,
          ticketId: ticket?.id ?? null,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[/api/venues/apply POST]", err);
    return NextResponse.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}
