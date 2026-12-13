import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { authenticateSession } from "@/lib/auth/require-auth";
import {
  createPartnerFaq,
  FAQ_UUID_RE,
  listPartnerFaqs,
} from "@/lib/services/faq-service";
import { getVendorById } from "@/lib/services/vendor-service";
import { isPlatformOpsRole } from "@/lib/services/venue-staff-service";

type RouteParams = {
  params: Promise<{ id: string }>;
};

export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const manage = new URL(req.url).searchParams.get("manage") === "true";

    if (manage) {
      const auth = await authenticateSession(req);
      if (!auth.account) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }
      if (!FAQ_UUID_RE.test(id)) {
        return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
      }
      const vendor = await getVendorById(id);
      if (!vendor) {
        return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
      }
      if (vendor.ownerId !== auth.account.id && !isPlatformOpsRole(auth.account.role)) {
        return NextResponse.json(
          { error: "Forbidden: vendor owner access required" },
          { status: 403 }
        );
      }
      const faqs = await listPartnerFaqs("vendor", id, { includeInactive: true });
      return NextResponse.json({ faqs });
    }

    const faqs = await listPartnerFaqs("vendor", id, { includeInactive: false });
    return NextResponse.json({ faqs });
  } catch (err) {
    return apiErrorResponse(err, "Failed to load vendor FAQs");
  }
}

export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));

    const faq = await createPartnerFaq({
      partnerType: "vendor",
      partnerId: id,
      callerId: auth.account.id,
      question: body?.question,
      answer: body?.answer,
      isActive: typeof body?.isActive === "boolean" ? body.isActive : undefined,
      sortOrder: typeof body?.sortOrder === "number" ? body.sortOrder : undefined,
    });

    return NextResponse.json({ faq }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, "Failed to create vendor FAQ");
  }
}
