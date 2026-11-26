import { NextRequest, NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { setVenueBoostByAdmin } from "@/lib/services/monetization-service";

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
      { error: "Forbidden: super_admin required to grant or remove venue boost directly" },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  try {
    const body = await req.json();
    const { boostStatus, boostScore, durationDays } = body;

    if (boostStatus !== "standard" && boostStatus !== "boosted") {
      return NextResponse.json(
        { error: "Invalid boostStatus: must be 'standard' or 'boosted'" },
        { status: 400 }
      );
    }

    const venue = await setVenueBoostByAdmin({
      venueId: id,
      callerId: auth.account.id,
      boostStatus,
      boostScore: typeof boostScore === "number" ? boostScore : undefined,
      durationDays:
        durationDays === null
          ? null
          : typeof durationDays === "number"
          ? durationDays
          : undefined,
    });

    return NextResponse.json({ status: "ok", venue });
  } catch (err: any) {
    const msg = err.message || "Failed to update venue boost";
    const status = msg.includes("Unauthorized")
      ? 403
      : msg.includes("not found")
      ? 404
      : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
