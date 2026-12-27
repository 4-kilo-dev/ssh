import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/realtime/client-bus", () => ({
  useRealtimeSubscription: () => {},
}));

vi.mock("@/components/LoadingSkeleton", () => ({
  LoadingSkeleton: ({ label }: { label?: string }) =>
    React.createElement("div", null, label ?? "Loading…"),
}));

import { AdminVendorsTab } from "@/components/admin/AdminVendorsTab";
import { AdminOnboardTab } from "@/components/admin/AdminOnboardTab";
import { AdminOpsStaffTab } from "@/components/admin/AdminOpsStaffTab";
import { AdminTicketsTab } from "@/components/admin/AdminTicketsTab";
import { AdminAuditTab } from "@/components/admin/AdminAuditTab";
import { AdminSettlementsTab } from "@/components/AdminSettlementsTab";

describe("Upgraded Admin sections UI", () => {
  it("renders AdminVendorsTab with bento wrapper, segmented filters, and plain-English labels", () => {
    const html = renderToStaticMarkup(
      <AdminVendorsTab isSuperAdmin onStatusMessage={() => {}} />
    );
    expect(html).toContain("adm-bento");
    expect(html).toContain("Vendors &amp; Applications");
    expect(html).toContain("adm-toggle-group");
    expect(html).not.toContain("Cut Type");
    expect(html).not.toContain("Cut val");
  });

  it("renders AdminOnboardTab with mode tiles and matte split panels", () => {
    const html = renderToStaticMarkup(
      <AdminOnboardTab
        onboardResult={null}
        copiedLink={false}
        setCopiedLink={() => {}}
        partnerManagementMode="concierge_managed"
        setPartnerManagementMode={() => {}}
        partnerListingStatus="draft"
        setPartnerListingStatus={() => {}}
        partnerVenueName=""
        setPartnerVenueName={() => {}}
        partnerArea="Bole"
        setPartnerArea={() => {}}
        partnerType="Hotel ballroom"
        setPartnerType={() => {}}
        partnerStartingPrice="0"
        setPartnerStartingPrice={() => {}}
        partnerDepositType="percentage"
        setPartnerDepositType={() => {}}
        partnerDepositValue="25"
        setPartnerDepositValue={() => {}}
        partnerContactPhone=""
        setPartnerContactPhone={() => {}}
        partnerDesc=""
        setPartnerDesc={() => {}}
        partnerManagerName=""
        setPartnerManagerName={() => {}}
        partnerManagerPhone=""
        setPartnerManagerPhone={() => {}}
        partnerManagerTitle=""
        setPartnerManagerTitle={() => {}}
        onboardingPartner={false}
        onSubmit={() => {}}
      />
    );
    expect(html).toContain("adm-bento");
    expect(html).toContain("Onboard Partner Venue");
    expect(html).toContain("adm-mode-grid");
    expect(html).toContain("Concierge Managed");
  });

  it("renders AdminOpsStaffTab with Recipe F table", () => {
    const html = renderToStaticMarkup(
      <AdminOpsStaffTab
        opsStaff={[
          { id: "1", name: "Selam Lead", phone: "0911223344", role: "ops_admin", isActive: true },
        ]}
        opsStaffLoading={false}
        opsName=""
        setOpsName={() => {}}
        opsPhone=""
        setOpsPhone={() => {}}
        opsTelegramId=""
        setOpsTelegramId={() => {}}
        opsSubmitting={false}
        opsInviteResult={null}
        onProvision={() => {}}
        onToggleActive={() => {}}
      />
    );
    expect(html).toContain("adm-bento");
    expect(html).toContain("Operations Staff");
    expect(html).toContain("adm-table");
    expect(html).toContain("Selam Lead");
    expect(html).toContain("Operations Admin");
  });

  it("renders AdminTicketsTab with search input, segmented filters, and preserves error alert", () => {
    const html = renderToStaticMarkup(
      <AdminTicketsTab
        tickets={[
          {
            id: "tk-12345678",
            authorId: "u1",
            category: "venue_verification",
            subject: "License check",
            message: "Uploaded renewed license",
            status: "open",
            adminNotes: null,
            resolvedAt: null,
            createdAt: "2026-12-01T10:00:00Z",
            updatedAt: "2026-12-01T10:00:00Z",
          },
        ]}
        ticketsLoading={false}
        ticketsError={false}
        ticketStatusFilter="all"
        openTicketsCount={1}
        inProgressTicketsCount={0}
        editingNotes={{}}
        setEditingNotes={() => {}}
        updatingTicketId={null}
        onSelectFilter={() => {}}
        onUpdateTicket={() => {}}
      />
    );
    expect(html).toContain("adm-bento");
    expect(html).toContain("Support Tickets");
    expect(html).toContain("Filter by subject, category, or message");
    expect(html).toContain("License check");

    const errorHtml = renderToStaticMarkup(
      <AdminTicketsTab
        tickets={[]}
        ticketsLoading={false}
        ticketsError
        ticketStatusFilter="all"
        openTicketsCount={0}
        inProgressTicketsCount={0}
        editingNotes={{}}
        setEditingNotes={() => {}}
        updatingTicketId={null}
        onSelectFilter={() => {}}
        onUpdateTicket={() => {}}
      />
    );
    expect(errorHtml).toContain("Unable to load support tickets. Refresh data to try again.");
  });

  it("renders AdminAuditTab with Recipe F table and pagination when >50 events", () => {
    const logs = Array.from({ length: 58 }, (_, i) => ({
      id: `log-${i + 1}`,
      actorId: "actor-12345678",
      action: "booking.created",
      targetType: "booking",
      targetId: `target-${i + 1}`,
      metadata: { index: i + 1 },
      createdAt: "2026-12-01T10:00:00Z",
    }));
    const html = renderToStaticMarkup(
      <AdminAuditTab
        auditLogs={logs}
        auditLoading={false}
        auditTargetFilter="all"
        onSelectTargetFilter={() => {}}
        onRefresh={() => {}}
      />
    );
    expect(html).toContain("adm-bento");
    expect(html).toContain("Activity Log");
    expect(html).toContain("adm-table");
    expect(html).toContain("Showing 1–50 of 58 events");
    expect(html).toContain("Page 1 of 2");
  });

  it("renders AdminSettlementsTab with segmented sub-section bar", () => {
    const html = renderToStaticMarkup(
      <AdminSettlementsTab
        accountRole="super_admin"
        venues={[]}
        onRefreshDirectory={() => {}}
        onStatusMessage={() => {}}
      />
    );
    expect(html).toContain("adm-bento");
    expect(html).toContain("Settlements &amp; Payouts");
    expect(html).toContain("Queues &amp; Approvals");
    expect(html).toContain("Moderation");
    expect(html).toContain("Pricing &amp; Overrides");
    expect(html).toContain("Subscriptions");
    expect(html).toContain("adm-settlements-body");
  });
});
