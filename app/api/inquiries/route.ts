import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { apiErrorResponse } from "@/lib/auth/http-error";
import {
  createConversation,
  listConversationsForAccount,
} from "@/lib/services/inquiry-service";
import { attachConversationDetails } from "@/lib/services/list-details-service";

export async function POST(req: Request) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const { venueId, subject, initialMessage, attachmentUrl, faqId, eventDate, eventStartTime, eventEndTime, guestCount, submissionId } = body;

    if (!venueId || !initialMessage) {
      return NextResponse.json(
        { error: "venueId and initialMessage are required" },
        { status: 400 }
      );
    }
    if (submissionId !== undefined && (typeof submissionId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(submissionId))) {
      return NextResponse.json({ error: "Invalid submission reference" }, { status: 400 });
    }

    const conv = await createConversation({
      venueId,
      customerId: auth.account.id,
      subject,
      initialMessage,
      attachmentUrl: attachmentUrl ?? null,
      faqId: typeof faqId === "string" ? faqId : null,
      eventDate: typeof eventDate === "string" ? eventDate : null,
      eventStartTime: typeof eventStartTime === "string" ? eventStartTime : null,
      eventEndTime: typeof eventEndTime === "string" ? eventEndTime : null,
      guestCount: Number.isFinite(Number(guestCount)) ? Number(guestCount) : 0,
      submissionId,
    });

    return NextResponse.json(conv, { status: 201 });
  } catch (err: any) {
    return apiErrorResponse(err, "Failed to create inquiry");
  }
}

export async function GET(req: Request) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const venueId = new URL(req.url).searchParams.get("venueId") ?? undefined;
    const convs = await listConversationsForAccount(auth.account.id, venueId, auth.account);
    return NextResponse.json(
      await attachConversationDetails(convs, auth.account.id, { viewerRole: auth.account.role })
    );
  } catch (err: any) {
    console.error("[/api/inquiries]", err);
    return NextResponse.json({ error: "Failed to list inquiries" }, { status: 500 });
  }
}
