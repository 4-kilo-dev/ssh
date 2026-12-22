import { describe, expect, it } from "vitest";
import { countPendingVenueRequests, pendingVenueConversations, venueRequestStage } from "@/lib/venue-request-stage";

describe("venue request tracking", () => {
  it("shows inquiry, quote, acceptance, deposit and reservation stages", () => {
    expect(venueRequestStage("pending").label).toBe("Inquiry received");
    expect(venueRequestStage("pending", null, true).label).toBe("Quote sent");
    expect(venueRequestStage("accepted").label).toBe("Request accepted");
    expect(venueRequestStage("accepted", { status: "requested", holdStage: "checkout_hold" }).label).toBe("Temporary checkout hold");
    expect(venueRequestStage("accepted", { status: "requested", holdStage: "pending_verification" }).label).toBe("Deposit awaiting verification");
    expect(venueRequestStage("accepted", { status: "confirmed" }).label).toBe("Reservation confirmed");
  });

  it("counts conversations before checkout and avoids counting linked bookings twice", () => {
    const conversations = ["a", "b", "c", "d"].map((id) => ({ id, bookingDecision: "pending" }));
    const bookings = [{ inquiryConversationId: "b", status: "requested" }, { inquiryConversationId: "c", status: "confirmed" }];
    expect(countPendingVenueRequests(conversations, bookings)).toBe(3);
    expect(pendingVenueConversations(conversations, bookings).map((c) => c.id)).toEqual(["a", "b", "d"]);
  });
});
