import { describe, expect, it } from "vitest";
import { inquiryHref, parseInquiryThreadId, venueInquiryReceiptHref, venueInquiryThreadId } from "@/lib/inquiry-links";

describe("inquiry links", () => {
  const id = "123e4567-e89b-42d3-a456-426614174000";

  it("uses the history link for a venue request receipt", () => {
    const historyThread = venueInquiryThreadId(id);
    const receipt = new URL(venueInquiryReceiptHref(id), "https://example.test");
    const restoredThread = receipt.searchParams.get("inquiry")!;
    expect(restoredThread).toBe(historyThread);
    expect(inquiryHref(restoredThread)).toBe(inquiryHref(historyThread));
    expect(inquiryHref(historyThread)).toBe(`/my-inquiries/venue-${id}`);
    expect(parseInquiryThreadId(restoredThread)).toEqual({ kind: "venue", id });
  });

  it("keeps vendor links unchanged", () => {
    expect(inquiryHref(id)).toBe(`/my-inquiries/${id}`);
    expect(parseInquiryThreadId(id)).toEqual({ kind: "vendor", id });
  });
});
