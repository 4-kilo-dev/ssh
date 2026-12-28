import { describe, expect, it } from "vitest";
import { activeSupportTickets, previewState } from "@/components/admin/preview-state";

describe("dashboard previews", () => {
  it("distinguishes loading, failure, empty and populated results", () => {
    expect(previewState(true, false, 0)).toBe("loading");
    expect(previewState(false, true, 0)).toBe("failed");
    expect(previewState(false, false, 0)).toBe("empty");
    expect(previewState(false, false, 326)).toBe("populated");
  });

  it("includes both open and in-progress tickets in the queue", () => {
    const tickets = ["resolved", "open", "open", "in_progress", "open"].map((status, id) => ({ id, status }));
    expect(activeSupportTickets(tickets).map((ticket) => ticket.id)).toEqual([1, 2, 3, 4]);
    expect(activeSupportTickets(tickets)).toEqual(tickets.filter((ticket) => ["open", "in_progress"].includes(ticket.status)));
  });
});
