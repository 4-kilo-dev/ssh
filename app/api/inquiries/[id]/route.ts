import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { and, desc, eq, gte, inArray, or } from "drizzle-orm";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getDb } from "@/lib/db/client";
import { bookings, paymentTransactions } from "@/lib/db/schema";
import { resolvePartnerMonetizationConfig } from "@/lib/services/credit-service";
import {
  decideInquiryBooking,
  getConversationById,
  isContactUnlockingBooking,
  listConversationMessagesAuthorized,
  markConversationRead,
} from "@/lib/services/inquiry-service";
import { attachConversationDetails } from "@/lib/services/list-details-service";
import { listPartnerFaqs } from "@/lib/services/faq-service";
import { listPartnerReceivingAccounts } from "@/lib/services/receiving-account-service";
import { getVenueById } from "@/lib/services/venue-service";

export async function GET(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await props.params;

  try {
    const conversation = await getConversationById({
      conversationId: id,
      callerId: auth.account.id,
      callerAccount: auth.account,
    });

    if (!conversation) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    const db = getDb();

    const [
      messages,
      detailedList,
      venue,
      linkedBookings,
      receivingAccounts,
      monetization,
      faqs,
    ] = await Promise.all([
      listConversationMessagesAuthorized(id),
      attachConversationDetails([conversation], auth.account.id, {
        viewerRole: auth.account.role,
      }),
      getVenueById(conversation.venueId),
      db
        .select()
        .from(bookings)
        .where(
          and(
            eq(bookings.venueId, conversation.venueId),
            eq(bookings.customerId, conversation.customerId),
            // This thread's bookings plus upcoming confirmed ones (inherited
            // contact); filtering in SQL avoids dropping rows to a LIMIT.
            or(
              eq(bookings.inquiryConversationId, id),
              and(eq(bookings.status, "confirmed"), gte(bookings.endTime, new Date()))
            )
          )
        )
        .orderBy(desc(bookings.createdAt)),
      listPartnerReceivingAccounts("venue", conversation.venueId, false),
      resolvePartnerMonetizationConfig("venue", conversation.venueId),
      listPartnerFaqs("venue", conversation.venueId),
      markConversationRead({ conversationId: id, readerId: auth.account.id }),
    ]);

    const linkedToThread = linkedBookings.filter((b) => b.inquiryConversationId === id);
    const scopedBookings =
      conversation.bookingDecision === "declined" ? [] : linkedToThread;

    const linkedPayments = scopedBookings.length
      ? await db
          .select()
          .from(paymentTransactions)
          .where(inArray(paymentTransactions.bookingId, scopedBookings.map((b) => b.id)))
          .orderBy(desc(paymentTransactions.createdAt))
      : [];

    const nowMs = Date.now();
    const hasConfirmedBooking = scopedBookings.some((b) => isContactUnlockingBooking(b, nowMs));
    const eventCompleted =
      !hasConfirmedBooking &&
      scopedBookings.some(
        (b) => b.status === "confirmed" && new Date(b.endTime).getTime() < nowMs
      );
    const hasInheritedConfirmedBooking =
      !hasConfirmedBooking &&
      !eventCompleted &&
      conversation.bookingDecision !== "declined" &&
      linkedBookings.some((b) => b.inquiryConversationId !== id && isContactUnlockingBooking(b, nowMs));
    const isStaffOrAdmin =
      auth.account.role === "super_admin" ||
      auth.account.role === "ops_admin" ||
      conversation.customerId !== auth.account.id;

    return NextResponse.json({
      conversation: detailedList[0] ?? conversation,
      messages,
      linkedBookings: scopedBookings,
      linkedPayments,
      receivingAccounts,
      faqs,
      eventCompleted,
      contactInheritedFromPriorBooking: hasInheritedConfirmedBooking,
      priceFloor: {
        minPriceFloorPct: monetization.minPriceFloorPct,
        commissionType: monetization.commissionType,
        commissionValue: monetization.commissionValue,
      },
      venueContact:
        venue && (hasConfirmedBooking || hasInheritedConfirmedBooking || isStaffOrAdmin)
          ? {
              contactPhone: venue.contactPhone ?? null,
              contactEmail: venue.contactEmail ?? null,
            }
          : null,
    });
  } catch (err: any) {
    const msg = err.message || "Failed to get inquiry";
    if (
      msg.includes("authorized") ||
      msg.includes("Forbidden") ||
      msg.includes("permission") ||
      msg.includes("restricted")
    ) {
      return NextResponse.json({ error: msg }, { status: 403 });
    }
    if (msg.includes("not found")) {
      return NextResponse.json({ error: msg }, { status: 404 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateSession(req);
  if (!auth.account) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { id } = await props.params;
  try {
    const body = await req.json();
    if (body.decision !== "accepted" && body.decision !== "declined") {
      return NextResponse.json({ error: "decision must be accepted or declined" }, { status: 400 });
    }
    const conversation = await decideInquiryBooking({
      conversationId: id,
      managerId: auth.account.id,
      decision: body.decision,
      dateAlreadyBooked: body.decision === "declined" && body.dateAlreadyBooked === true,
    });
    return NextResponse.json(conversation);
  } catch (err: any) {
    return apiErrorResponse(err, "Failed to update inquiry decision");
  }
}
