import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import {
  getVendorInquiry,
  updateVendorInquiry,
} from "@/lib/services/vendor-inquiry-service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;
  try {
    const inquiry = await getVendorInquiry({
      id,
      caller: { id: auth.account.id, role: auth.account.role },
    });
    if (!inquiry) {
      return NextResponse.json({ error: "Inquiry not found" }, { status: 404 });
    }
    return NextResponse.json({ inquiry });
  } catch (err: any) {
    if (err?.message?.includes("Not authorized")) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    console.error("[/api/vendor-inquiries/[id] GET]", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;
  try {
    const body = await req.json().catch(() => ({}));
    const inquiry = await updateVendorInquiry({
      id,
      caller: { id: auth.account.id, role: auth.account.role },
      status: body?.status,
      response: typeof body?.response === "string" ? body.response : null,
    });
    return NextResponse.json({ inquiry });
  } catch (err: any) {
    const msg = err?.message || "";
    if (msg.includes("Not authorized")) {
      return NextResponse.json({ error: msg }, { status: 403 });
    }
    if (msg.includes("not found")) {
      return NextResponse.json({ error: msg }, { status: 404 });
    }
    if (msg.includes("Invalid") || msg.includes("required")) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    console.error("[/api/vendor-inquiries/[id] PATCH]", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
