import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getSessionTokenFromRequest } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { partnerCreditWallets, vendorInquiries } from "@/lib/db/schema";
import { getEffectivePartnerSubscription } from "@/lib/services/subscription-guard";
import { getVendorById, updateVendor } from "@/lib/services/vendor-service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  try {
    const vendor = await getVendorById(id);
    if (!vendor) {
      return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
    }

    const db = getDb();
    const [effectiveSub, walletRows] = await Promise.all([
      getEffectivePartnerSubscription("vendor", id),
      db
        .select({
          balanceEtb: partnerCreditWallets.balanceEtb,
          isCreditListed: partnerCreditWallets.isCreditListed,
        })
        .from(partnerCreditWallets)
        .where(
          and(
            eq(partnerCreditWallets.partnerType, "vendor"),
            eq(partnerCreditWallets.partnerId, id)
          )
        )
        .limit(1),
    ]);

    const wallet = walletRows[0];
    const isCreditDelisted = Boolean(wallet && (!wallet.isCreditListed || wallet.balanceEtb <= 0));

    let callerAccountId: string | null = null;
    let isAuthorizedStaff = false;
    if (getSessionTokenFromRequest(req)) {
      const auth = await authenticateSession(req);
      if (auth.account) {
        callerAccountId = auth.account.id;
        isAuthorizedStaff =
          vendor.ownerId === auth.account.id ||
          auth.account.role === "super_admin" ||
          auth.account.role === "ops_admin";
      }
    }

    if (
      (vendor.status !== "active" ||
        vendor.applicationStatus !== "approved" ||
        effectiveSub.isLocked ||
        isCreditDelisted) &&
      !isAuthorizedStaff
    ) {
      return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
    }

    let canSeeContact = isAuthorizedStaff;
    if (!canSeeContact && callerAccountId) {
      const [confirmed] = await db
        .select({ id: vendorInquiries.id })
        .from(vendorInquiries)
        .where(
          and(
            eq(vendorInquiries.vendorId, id),
            eq(vendorInquiries.customerId, callerAccountId),
            eq(vendorInquiries.status, "confirmed")
          )
        )
        .limit(1);
      canSeeContact = Boolean(confirmed);
    }

    const safeVendor = canSeeContact
      ? vendor
      : { ...vendor, phone: null, email: null };

    return NextResponse.json({ vendor: safeVendor });
  } catch (err: any) {
    console.error("[/api/vendors/[id]]", err);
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
    const body = await req.json();
    const payload = { ...body };
    if (payload.commissionTypeOverride === "") {
      payload.commissionTypeOverride = null;
    }
    if (payload.commissionValueOverride === "") {
      payload.commissionValueOverride = null;
    } else if (
      payload.commissionValueOverride !== undefined &&
      payload.commissionValueOverride !== null
    ) {
      payload.commissionValueOverride = Number(payload.commissionValueOverride);
    }
    if (payload.minPriceFloorPctOverride === "") {
      payload.minPriceFloorPctOverride = null;
    } else if (
      payload.minPriceFloorPctOverride !== undefined &&
      payload.minPriceFloorPctOverride !== null
    ) {
      payload.minPriceFloorPctOverride = Number(payload.minPriceFloorPctOverride);
    }
    const updated = await updateVendor({
      vendorId: id,
      callerId: auth.account.id,
      ...payload,
    });

    return NextResponse.json({ vendor: updated });
  } catch (err: any) {
    return apiErrorResponse(err, "Failed to update vendor");
  }
}
