import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getSessionTokenFromRequest } from "@/lib/auth/session";
import { getSavedForAccount, setSavedItem } from "@/lib/services/saved-service";

export async function GET(req: NextRequest) {
  if (!getSessionTokenFromRequest(req)) {
    return NextResponse.json({ venues: [], vendors: [], venueItems: [], vendorItems: [] });
  }

  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ venues: [], vendors: [], venueItems: [], vendorItems: [] });
  }

  try {
    const data = await getSavedForAccount(auth.account.id);
    return NextResponse.json(data);
  } catch (err) {
    console.error("[/api/saved GET]", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { type, id, saved } = body ?? {};
    if (type !== "venue" && type !== "vendor") {
      return NextResponse.json({ error: "type must be 'venue' or 'vendor'" }, { status: 400 });
    }
    if (typeof id !== "string" || !id.trim()) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }
    if (typeof saved !== "boolean") {
      return NextResponse.json({ error: "saved boolean is required" }, { status: 400 });
    }

    const updated = await setSavedItem({
      accountId: auth.account.id,
      type,
      id: id.trim(),
      saved,
    });
    return NextResponse.json(updated);
  } catch (err: any) {
    const msg = err?.message || "";
    if (msg.includes("not found")) {
      return NextResponse.json({ error: msg }, { status: 404 });
    }
    if (msg.includes("Invalid")) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    console.error("[/api/saved POST]", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
