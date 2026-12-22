import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { venueInquiryReceiptHref, venueInquiryThreadId, inquiryHref } from "@/lib/inquiry-links";

const navigation = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(navigation.query) }));
vi.mock("@/lib/nav", () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) =>
    React.createElement("a", { href }, children),
  useRouter: () => ({}),
}));
vi.mock("@/lib/store", () => ({ useDemo: () => ({ locale: "en", venues: [] }) }));
vi.mock("@/components/SessionProvider", () => ({ useSession: () => ({ account: null }) }));
vi.mock("@/components/core/VenueDetails", () => ({ readHallFree: () => false }));

import { BookingSubmitted } from "@/components/core/BookingFlow";

describe("booking request receipt", () => {
  it("shows confirmation and the history chat link on the initial render and refresh", () => {
    const id = "123e4567-e89b-42d3-a456-426614174000";
    navigation.query = new URL(venueInquiryReceiptHref(id), "https://example.test").search;
    const historyHref = inquiryHref(venueInquiryThreadId(id));
    for (let render = 0; render < 2; render++) {
      const html = renderToStaticMarkup(React.createElement(BookingSubmitted));
      expect(html).toContain("Booking request sent");
      expect(html).toContain(`href="${historyHref}"`);
      expect(html).toContain('href="/my-inquiries"');
    }
  });

  it("does not claim success for an invalid receipt reference", () => {
    navigation.query = "?inquiry=invalid";
    const html = renderToStaticMarkup(React.createElement(BookingSubmitted));
    expect(html).toContain("Receipt unavailable");
    expect(html).not.toContain("Booking request sent");
  });
});
