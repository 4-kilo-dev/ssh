import { NextResponse } from "next/server";

const GONE_BODY = { error: "Retired under the unified prepaid credit model" };

export async function GET() {
  return NextResponse.json(GONE_BODY, { status: 410 });
}
