import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import type { CommissionType, PartnerType } from "@/lib/db/schema";
import {
  deleteCategoryMonetizationConfig,
  listCategoryMonetizationConfigs,
  upsertCategoryMonetizationConfig,
} from "@/lib/services/credit-service";
import { isPlatformOpsRole } from "@/lib/services/venue-staff-service";

export async function GET(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (!isPlatformOpsRole(auth.account.role)) {
      return NextResponse.json(
        { error: "Forbidden: Operations or Super Admin access required" },
        { status: 403 }
      );
    }
    const configs = await listCategoryMonetizationConfigs();
    return NextResponse.json({ status: "ok", configs });
  } catch (err) {
    return apiErrorResponse(err, "Failed to load category monetization configs");
  }
}

export async function PUT(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const body = await req.json().catch(() => ({}));
    const config = await upsertCategoryMonetizationConfig({
      callerId: auth.account.id,
      partnerType: body.partnerType as PartnerType,
      category: String(body.category ?? ""),
      commissionType: (body.commissionType ?? "percentage") as CommissionType,
      commissionValue: Number(body.commissionValue),
      minPriceFloorPct: Number(body.minPriceFloorPct),
    });
    return NextResponse.json({ status: "ok", config });
  } catch (err) {
    return apiErrorResponse(err, "Failed to save category monetization config");
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id") || "";
    if (!id) {
      return NextResponse.json({ error: "id parameter is required" }, { status: 400 });
    }
    await deleteCategoryMonetizationConfig(auth.account.id, id);
    return NextResponse.json({ status: "ok", success: true });
  } catch (err) {
    return apiErrorResponse(err, "Failed to delete category monetization config");
  }
}
