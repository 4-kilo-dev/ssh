import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/admin/AdminResetLinkButton", () => ({
  AdminPhoneResetCard: () => null,
  AdminResetLinkButton: () => null,
}));

import { AdminOverviewTab } from "@/components/admin/AdminOverviewTab";

const base = {
  account: null, isSuperAdmin: true, overview: null, superAdminMetrics: null,
  opsMetrics: null, venuesDirectory: [], venuesLoading: false, tickets: [],
  ticketsLoading: false, ticketsError: false, auditLogs: [], auditLoading: false,
  auditError: false, updatingTicketId: null, switchTab: () => {}, onUpdateTicket: () => {},
};

describe("dashboard preview rendering", () => {
  it("renders loading and failure without claiming the queue is clear", () => {
    const loading = renderToStaticMarkup(<AdminOverviewTab {...base} ticketsLoading auditLoading />);
    expect(loading).toContain("Loading active tickets");
    expect(loading).toContain("Loading activity");
    expect(loading).not.toContain("Support queue is all clear");
    const failed = renderToStaticMarkup(<AdminOverviewTab {...base} ticketsError auditError />);
    expect(failed).toContain("Unable to load the support queue");
    expect(failed).toContain("Unable to load recent activity");
    expect(failed).not.toContain("No activity recorded yet");
  });

  it("renders empty and populated previews separately", () => {
    const empty = renderToStaticMarkup(<AdminOverviewTab {...base} />);
    expect(empty).toContain("Support queue is all clear");
    expect(empty).toContain("No activity recorded yet");
    const tickets = (["open", "open", "open", "in_progress", "resolved"] as const).map((status, id) => ({
      id: String(id), status, subject: `Ticket ${id}`, message: "Help needed", category: "booking", createdAt: "2026-12-01",
      authorId: "1", adminNotes: null, resolvedAt: null, updatedAt: "2026-12-01",
    }));
    const auditLogs = [{ id: "1", action: "booking.created", targetType: "booking", targetId: "123456", createdAt: "2026-12-01", actorId: "1", metadata: {} }];
    const populated = renderToStaticMarkup(<AdminOverviewTab {...base} tickets={tickets} auditLogs={auditLogs} />);
    expect(populated).toContain("Ticket 0");
    expect(populated).toContain("booking.created");
    expect(populated).not.toContain("Support queue is all clear");
  });
});
