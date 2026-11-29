import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import {
  createVendorInquiry,
  listVendorInquiries,
} from "@/lib/services/vendor-inquiry-service";

export async function POST(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { vendorId, eventDate, detail } = body ?? {};

    if (!vendorId || typeof vendorId !== "string") {
      return NextResponse.json({ error: "vendorId is required" }, { status: 400 });
    }
    if (!detail || typeof detail !== "string" || !detail.trim()) {
      return NextResponse.json({ error: "Inquiry details are required" }, { status: 400 });
    }

    const inquiry = await createVendorInquiry({
      customerId: auth.account.id,
      vendorId: vendorId.trim(),
      eventDate: typeof eventDate === "string" ? eventDate : null,
      detail,
    });

    return NextResponse.json({ inquiry }, { status: 201 });
  } catch (err: any) {
    const msg = err?.message || "";
    if (msg.includes("not found")) {
      return NextResponse.json({ error: msg }, { status: 404 });
    }
    if (msg.includes("required")) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    console.error("[/api/vendor-inquiries POST]", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { searchParams } = new URL(req.url);
    const scope = searchParams.get("scope");
    const vendorId = searchParams.get("vendorId");
    const inquiries = await listVendorInquiries({
      caller: { id: auth.account.id, role: auth.account.role },
      scope,
      vendorId,
    });
    return NextResponse.json({ inquiries });
  } catch (err: any) {
    if (err?.message?.includes("Not authorized")) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    console.error("[/api/vendor-inquiries GET]", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
