import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { setVenueVerification } from "@/lib/services/monetization-service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  if (auth.account.role !== "super_admin") {
    return NextResponse.json(
      { error: "Forbidden: super_admin required to set venue verified badge" },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  try {
    const body = await req.json();
    if (typeof body.verified !== "boolean") {
      return NextResponse.json(
        { error: "verified boolean is required" },
        { status: 400 }
      );
    }

    const venue = await setVenueVerification({
      venueId: id,
      callerId: auth.account.id,
      verified: body.verified,
    });

    return NextResponse.json({ status: "ok", venue });
  } catch (err: any) {
    const msg = err.message || "Failed to update venue verification";
    const status = msg.includes("Unauthorized")
      ? 403
      : msg.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
