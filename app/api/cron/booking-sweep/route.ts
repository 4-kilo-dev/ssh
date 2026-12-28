import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { runBookingLifecycleSweep } from "@/lib/services/booking-service";
import { isPlatformOpsRole } from "@/lib/services/venue-staff-service";

async function isAuthorizedSweepCaller(req: Request): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get("authorization");
  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    return true;
  }

  const auth = await authenticateSession(req);
  if (auth.account && isPlatformOpsRole(auth.account.role)) {
    return true;
  }

  return false;
}

async function handleSweep(req: Request) {
  const authorized = await isAuthorizedSweepCaller(req);
  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runBookingLifecycleSweep();
    return NextResponse.json({ status: "ok", ...result }, { status: 200 });
  } catch (err) {
    console.error("[/api/cron/booking-sweep]", err);
    return NextResponse.json(
      { error: "Failed to run booking lifecycle sweep" },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  return handleSweep(req);
}

export async function POST(req: Request) {
  return handleSweep(req);
}
