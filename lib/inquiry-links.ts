/** Venue and vendor conversations share a page, but use different ID formats. */
export function venueInquiryThreadId(id: string): string {
  return `venue-${id}`;
}

export function inquiryHref(threadId: string): string {
  return `/my-inquiries/${encodeURIComponent(threadId)}`;
}

export function parseInquiryThreadId(threadId: string): { kind: "venue" | "vendor"; id: string } {
  return threadId.startsWith("venue-")
    ? { kind: "venue", id: threadId.slice(6) }
    : { kind: "vendor", id: threadId };
}

export function venueInquiryReceiptHref(id: string): string {
  const query = new URLSearchParams({ inquiry: venueInquiryThreadId(id) });
  return `/bookings/submitted?${query.toString()}`;
}
