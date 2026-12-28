export interface RequestBooking {
  inquiryConversationId?: string | null;
  status: string;
  holdStage?: string | null;
}

export function venueRequestStage(
  decision: string | null | undefined,
  booking?: RequestBooking | null,
  hasQuote = false
): { label: string; next: string } {
  if (booking?.status === "confirmed") {
    if (booking.holdStage === "confirmed_unpaid") {
      return {
        label: "Confirmed (awaiting deposit)",
        next: "The venue confirmed the slot; complete deposit payment to finalize.",
      };
    }
    return { label: "Reservation confirmed", next: "Venue and customer can review the booking." };
  }
  if (booking?.holdStage === "pending_verification") return { label: "Deposit awaiting verification", next: "The venue reviews the payment." };
  if (booking?.holdStage === "checkout_hold") return { label: "Temporary checkout hold", next: "The customer completes the deposit payment." };
  if (decision === "declined") return { label: "Request declined", next: "The customer can discuss another date." };
  if (decision === "accepted") return { label: "Request accepted", next: hasQuote ? "The customer reviews the quote and proceeds to payment." : "The venue can send a quote, or the customer can continue to checkout." };
  if (hasQuote) return { label: "Quote sent", next: "The customer reviews the quote." };
  return { label: "Inquiry received", next: "The venue reviews the request and sends a quote or decision." };
}

export function pendingVenueConversations(
  conversations: { id: string; bookingDecision: string }[],
  bookings: RequestBooking[]
) {
  const linked = new Set(bookings.filter((b) => b.status === "confirmed")
    .map((b) => b.inquiryConversationId).filter(Boolean));
  return conversations.filter((c) => !linked.has(c.id) && (c.bookingDecision === "pending" || c.bookingDecision === "accepted"));
}

export function countPendingVenueRequests(
  conversations: { id: string; bookingDecision: string }[], bookings: RequestBooking[]
): number {
  const requested = bookings.filter((b) => b.status === "requested");
  const linked = new Set(requested.map((b) => b.inquiryConversationId));
  return requested.length + pendingVenueConversations(conversations, bookings).filter((c) => !linked.has(c.id)).length;
}
