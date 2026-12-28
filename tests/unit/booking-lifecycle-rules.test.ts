import { describe, expect, it } from "vitest";
import { venueRequestStage } from "@/lib/venue-request-stage";

describe("booking lifecycle stage rules", () => {
  it("distinguishes confirmed_unpaid from deposit-backed confirmed bookings", () => {
    const unpaid = venueRequestStage("accepted", {
      status: "confirmed",
      holdStage: "confirmed_unpaid",
    });
    expect(unpaid.label).toBe("Confirmed (awaiting deposit)");
    expect(unpaid.next).toContain("deposit");

    const paid = venueRequestStage("accepted", {
      status: "confirmed",
      holdStage: "confirmed",
    });
    expect(paid.label).toBe("Reservation confirmed");
  });
});
