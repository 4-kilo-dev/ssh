import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getDb } from "@/lib/db/client";
import { accounts } from "@/lib/db/schema";
import { normalizeEthiopianPhone } from "@/lib/phone";
import { createVendor } from "@/lib/services/vendor-service";
import { createNotification } from "@/lib/services/notification-service";

export async function POST(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const category = typeof body?.category === "string" ? body.category.trim() : "";
    const description = typeof body?.description === "string" ? body.description.trim() : "";
    const area = typeof body?.area === "string" ? body.area.trim() : "";
    const phoneRaw = typeof body?.phone === "string" ? body.phone.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const startingPriceRaw = Number(body?.startingPriceEtb ?? body?.startingPrice);
    const services = Array.isArray(body?.services)
      ? body.services.map((s: unknown) => (typeof s === "string" ? s.trim() : "")).filter(Boolean)
      : [];
    const media = Array.isArray(body?.media)
      ? body.media.map((s: unknown) => (typeof s === "string" ? s.trim() : "")).filter(Boolean)
      : [];
    const videos = Array.isArray(body?.videos)
      ? body.videos.map((s: unknown) => (typeof s === "string" ? s.trim() : "")).filter(Boolean)
      : [];

    if (!name) return NextResponse.json({ error: "Business name is required" }, { status: 400 });
    if (!category) return NextResponse.json({ error: "Category is required" }, { status: 400 });
    if (!description) return NextResponse.json({ error: "Description is required" }, { status: 400 });
    if (!area) return NextResponse.json({ error: "Service area is required" }, { status: 400 });
    if (services.length === 0) {
      return NextResponse.json({ error: "List at least one service offered" }, { status: 400 });
    }
    if (!Number.isFinite(startingPriceRaw) || startingPriceRaw <= 0) {
      return NextResponse.json({ error: "Starting price must be a positive ETB amount" }, { status: 400 });
    }
    const normalizedPhone = normalizeEthiopianPhone(phoneRaw);
    if (!normalizedPhone) {
      return NextResponse.json({ error: "Enter a valid Ethiopian phone number" }, { status: 400 });
    }

    const db = getDb();
    if (auth.account.role === "user") {
      await db
        .update(accounts)
        .set({ role: "vendor", updatedAt: new Date() })
        .where(eq(accounts.id, auth.account.id));
    }

    const startingPriceEtb = Math.round(startingPriceRaw);
    const vendor = await createVendor({
      ownerId: auth.account.id,
      name,
      category,
      description,
      area,
      phone: normalizedPhone,
      email: email || null,
      startingPriceEtb,
      priceRange: `ETB ${startingPriceEtb.toLocaleString()}+`,
      services,
      media,
      videos,
      status: "pending",
      applicationStatus: "pending",
    });

    // Notify super_admins about the new vendor application (best-effort)
    const admins = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.role, "super_admin"));
    for (const admin of admins) {
      await createNotification({
        accountId: admin.id,
        kind: "vendor",
        title: "New vendor application",
        body: `${vendor.name} (${vendor.category}, ${vendor.area ?? "Addis Ababa"}) applied for listing review.`,
        href: "/admin?tab=vendors",
      });
    }

    return NextResponse.json({ status: "ok", vendor }, { status: 201 });
  } catch (err) {
    console.error("[/api/vendors/apply]", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
