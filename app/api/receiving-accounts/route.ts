import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { getDb } from "@/lib/db/client";
import { vendors, type PartnerType, type PayoutAccountProvider } from "@/lib/db/schema";
import {
  createPartnerReceivingAccount,
  listPartnerReceivingAccounts,
} from "@/lib/services/receiving-account-service";
import { listVenuesForAccount } from "@/lib/services/venue-staff-service";

export async function GET(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    let partnerType = searchParams.get("partnerType") as PartnerType | null;
    let partnerId = searchParams.get("partnerId");
    const includeInactive = searchParams.get("includeInactive") === "true";

    if (!partnerId || !partnerType) {
      if (auth.account.role === "venue_manager") {
        const managed = await listVenuesForAccount(auth.account.id);
        if (managed.length === 0) return NextResponse.json({ status: "ok", accounts: [] });
        partnerType = "venue";
        partnerId = partnerId || managed[0].id;
      } else if (auth.account.role === "vendor") {
        const owned = await getDb()
          .select({ id: vendors.id })
          .from(vendors)
          .where(eq(vendors.ownerId, auth.account.id));
        if (owned.length === 0) return NextResponse.json({ status: "ok", accounts: [] });
        partnerType = "vendor";
        partnerId = partnerId || owned[0].id;
      } else {
        return NextResponse.json(
          { error: "partnerType and partnerId query parameters are required" },
          { status: 400 }
        );
      }
    }

    const accounts = await listPartnerReceivingAccounts(partnerType, partnerId, includeInactive);
    return NextResponse.json({ status: "ok", accounts });
  } catch (err) {
    return apiErrorResponse(err, "Failed to load receiving accounts");
  }
}

export async function POST(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    let partnerType = body.partnerType as PartnerType | undefined;
    let partnerId = body.partnerId as string | undefined;

    if (!partnerId || !partnerType) {
      if (auth.account.role === "venue_manager") {
        const managed = await listVenuesForAccount(auth.account.id);
        if (managed.length > 0) {
          partnerType = "venue";
          partnerId = partnerId || managed[0].id;
        }
      } else if (auth.account.role === "vendor") {
        const owned = await getDb()
          .select({ id: vendors.id })
          .from(vendors)
          .where(eq(vendors.ownerId, auth.account.id));
        if (owned.length > 0) {
          partnerType = "vendor";
          partnerId = partnerId || owned[0].id;
        }
      }
    }

    if (!partnerType || !partnerId) {
      return NextResponse.json(
        { error: "partnerType and partnerId are required" },
        { status: 400 }
      );
    }

    const created = await createPartnerReceivingAccount({
      partnerType,
      partnerId,
      callerId: auth.account.id,
      provider: body.provider as PayoutAccountProvider,
      bankName: body.bankName,
      accountHolderName: body.accountHolderName,
      accountNumber: body.accountNumber,
      isPrimary: body.isPrimary,
    });

    return NextResponse.json({ status: "ok", account: created }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, "Failed to create receiving account");
  }
}
