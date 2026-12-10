import { describe, expect, it } from "vitest";
import { inferDomainsFromApiUrl } from "../../lib/realtime/client-bus";

describe("Realtime client bus URL domain inference", () => {
  it("maps booking, payment, venue, vendor, notification, saved, and admin API paths", () => {
    expect(inferDomainsFromApiUrl("/api/bookings/123/confirm")).toEqual([
      "bookings",
      "availability",
      "notifications",
    ]);
    expect(inferDomainsFromApiUrl("/api/payments/pay-1/verify")).toEqual([
      "payments",
      "bookings",
      "inquiries",
      "credits",
      "notifications",
      "admin",
    ]);
    expect(inferDomainsFromApiUrl("/api/venues/v-1/faqs")).toEqual([
      "venues",
      "availability",
      "admin",
    ]);
    expect(inferDomainsFromApiUrl("/api/vendors/vend-1?mine=true")).toEqual([
      "vendors",
      "admin",
    ]);
    expect(inferDomainsFromApiUrl("/api/notifications/read")).toEqual([
      "notifications",
    ]);
    expect(inferDomainsFromApiUrl("/api/saved")).toEqual(["saved"]);
    expect(inferDomainsFromApiUrl("/api/support/tickets")).toEqual([
      "tickets",
      "notifications",
      "admin",
    ]);
    expect(inferDomainsFromApiUrl("/api/inquiries/c-1/messages")).toEqual([
      "inquiries",
      "notifications",
    ]);
    expect(inferDomainsFromApiUrl("/api/admin/payouts/p-1/disburse")).toEqual([
      "admin",
      "venues",
      "vendors",
      "payments",
      "credits",
      "tickets",
      "bookings",
    ]);
  });

  it("returns empty array for non-API paths", () => {
    expect(inferDomainsFromApiUrl("/venues/123")).toEqual([]);
  });
});
