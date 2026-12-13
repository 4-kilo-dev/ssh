import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { authenticateSession } from "@/lib/auth/require-auth";
import {
  createPartnerFaq,
  FAQ_UUID_RE,
  listPartnerFaqs,
} from "@/lib/services/faq-service";
import { getVenueById } from "@/lib/services/venue-service";
import { checkVenueAccess } from "@/lib/services/venue-staff-service";

type RouteParams = {
  params: Promise<{ id: string }>;
};

export async function GET(req: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const manage = new URL(req.url).searchParams.get("manage") === "true";

    if (manage) {
      const auth = await authenticateSession(req);
      if (!auth.account) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }
      if (!FAQ_UUID_RE.test(id)) {
        return NextResponse.json({ error: "Venue not found" }, { status: 404 });
      }
      const venue = await getVenueById(id);
      if (!venue) {
        return NextResponse.json({ error: "Venue not found" }, { status: 404 });
      }
      const access = await checkVenueAccess(id, auth.account.id, "receptionist", true);
      if (!access.authorized) {
        return NextResponse.json(
          { error: "Forbidden: venue staff access required" },
          { status: 403 }
        );
      }
      const faqs = await listPartnerFaqs("venue", id, { includeInactive: true });
      return NextResponse.json({ faqs });
    }

    const faqs = await listPartnerFaqs("venue", id, { includeInactive: false });
    return NextResponse.json({ faqs });
  } catch (err) {
    return apiErrorResponse(err, "Failed to load venue FAQs");
  }
}

export async function POST(req: Request, { params }: RouteParams) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));

    const faq = await createPartnerFaq({
      partnerType: "venue",
      partnerId: id,
      callerId: auth.account.id,
      question: body?.question,
      answer: body?.answer,
      isActive: typeof body?.isActive === "boolean" ? body.isActive : undefined,
      sortOrder: typeof body?.sortOrder === "number" ? body.sortOrder : undefined,
    });

    return NextResponse.json({ faq }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, "Failed to create venue FAQ");
  }
}
