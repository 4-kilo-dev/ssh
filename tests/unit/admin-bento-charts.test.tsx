import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/admin/AdminResetLinkButton", () => ({
  AdminPhoneResetCard: () => null,
  AdminResetLinkButton: () => null,
}));

import { buildBookingTrend } from "@/lib/services/kpi/admin-kpis";
import { AdminOverviewTab } from "@/components/admin/AdminOverviewTab";
import { AdminVenuesTab } from "@/components/admin/AdminVenuesTab";
import { BookingTrendChart } from "@/components/admin/charts/BookingTrendChart";
import { SegmentedArcGauge } from "@/components/admin/charts/SegmentedArcGauge";
import { RevenueMixDonut } from "@/components/admin/charts/RevenueMixDonut";
import { TopPerformersCard } from "@/components/admin/charts/TopPerformersCard";
import { InsightHeroCard } from "@/components/admin/charts/InsightHeroCard";
import { SupplyAndRiskRow } from "@/components/admin/charts/SupplyAndRiskRow";
import type { OpsMetrics, OverviewData, SuperAdminMetrics, VenueDirectoryItem } from "@/components/admin/types";

describe("buildBookingTrend", () => {
  it("returns 6 monthly and 12 weekly buckets and sums confirmed ETB accurately", () => {
    const now = new Date("2026-12-27T12:00:00.000Z");
    const rows = [
      { status: "confirmed", subtotalEtb: 450_000, createdAt: new Date("2026-12-24T10:00:00.000Z") },
      { status: "requested", subtotalEtb: 200_000, createdAt: new Date("2026-12-23T10:00:00.000Z") },
      { status: "confirmed", subtotalEtb: 300_000, createdAt: new Date("2026-10-15T10:00:00.000Z") },
      { status: "cancelled", subtotalEtb: 150_000, createdAt: new Date("2026-12-02T10:00:00.000Z") },
      // Outside 6-month window
      { status: "confirmed", subtotalEtb: 999_000, createdAt: new Date("2025-01-01T10:00:00.000Z") },
    ];

    const trend = buildBookingTrend(rows, now);
    expect(trend.monthly).toHaveLength(6);
    expect(trend.weekly).toHaveLength(12);

    const decBucket = trend.monthly[5];
    expect(decBucket.key).toBe("2026-12");
    expect(decBucket.bookingCount).toBe(3);
    expect(decBucket.confirmedCount).toBe(1);
    expect(decBucket.confirmedValueEtb).toBe(450_000);

    const octBucket = trend.monthly[3];
    expect(octBucket.key).toBe("2026-10");
    expect(octBucket.bookingCount).toBe(1);
    expect(octBucket.confirmedCount).toBe(1);
    expect(octBucket.confirmedValueEtb).toBe(300_000);

    const totalWeeklyConfirmed = trend.weekly.reduce((s, b) => s + b.confirmedValueEtb, 0);
    expect(totalWeeklyConfirmed).toBe(750_000);
    const totalWeeklyCount = trend.weekly.reduce((s, b) => s + b.bookingCount, 0);
    expect(totalWeeklyCount).toBe(4);
  });

  it("computes multi-year yearly, continuous monthly, and per-year 52-week series including leap-year Dec 31", () => {
    const now = new Date("2026-12-27T12:00:00.000Z");
    const rows = [
      // 2024 leap year Dec 31 must fold cleanly into W52 (index 51)
      { status: "confirmed", subtotalEtb: 100_000, createdAt: new Date("2024-01-03T10:00:00.000Z") },
      { status: "confirmed", subtotalEtb: 200_000, createdAt: new Date("2024-12-31T10:00:00.000Z") },
      // 2025
      { status: "confirmed", subtotalEtb: 450_000, createdAt: new Date("2025-06-15T10:00:00.000Z") },
      { status: "cancelled", subtotalEtb: 90_000, createdAt: new Date("2025-06-20T10:00:00.000Z") },
      // 2026
      { status: "confirmed", subtotalEtb: 600_000, createdAt: new Date("2026-03-10T10:00:00.000Z") },
    ];

    const trend = buildBookingTrend(rows, now);
    expect(trend.availableYears).toEqual([2026, 2025, 2024]);
    expect(trend.yearly?.map((y) => y.key)).toEqual(["2024", "2025", "2026"]);
    expect(trend.yearly?.map((y) => y.confirmedValueEtb)).toEqual([300_000, 450_000, 600_000]);
    expect(trend.yearly?.map((y) => y.bookingCount)).toEqual([2, 2, 1]);
    expect(trend.allYearsMonthly).toHaveLength(36);

    const y2024 = trend.byYear?.["2024"];
    expect(y2024?.monthly).toHaveLength(12);
    expect(y2024?.weekly).toHaveLength(52);
    expect(y2024?.weekly[0].confirmedValueEtb).toBe(100_000);
    expect(y2024?.weekly[51].confirmedValueEtb).toBe(200_000);
    expect(y2024?.weekly[51].fullLabel).toContain("Dec 31, 2024");

    const y2025 = trend.byYear?.["2025"];
    expect(y2025?.monthly).toHaveLength(12);
    expect(y2025?.weekly).toHaveLength(52);
    expect(y2025?.totalBookings).toBe(2);
    expect(y2025?.confirmedCount).toBe(1);

    // Restricted role (includeValue: false) zeroes out all confirmed ETB values
    const restricted = buildBookingTrend(rows, now, { includeValue: false });
    expect(restricted.yearly?.every((y) => y.confirmedValueEtb === 0)).toBe(true);
    expect(restricted.byYear?.["2024"].weekly[51].confirmedValueEtb).toBe(0);
    expect(restricted.byYear?.["2024"].weekly[51].bookingCount).toBe(1);
    expect(restricted.allYearsMonthly?.every((m) => m.confirmedValueEtb === 0)).toBe(true);
  });
});

describe("BookingTrendChart multi-year rendering", () => {
  it("renders year pills, granularity toggles, YoY summary chips, and custom vendor labels", () => {
    const multiTrend = buildBookingTrend(
      [
        { status: "confirmed", subtotalEtb: 1_000_000, createdAt: new Date("2024-05-10T10:00:00.000Z") },
        { status: "confirmed", subtotalEtb: 1_500_000, createdAt: new Date("2025-05-10T10:00:00.000Z") },
        { status: "confirmed", subtotalEtb: 3_000_000, createdAt: new Date("2026-05-10T10:00:00.000Z") },
      ],
      new Date("2026-12-27T12:00:00.000Z")
    );

    const adminHtml = renderToStaticMarkup(<BookingTrendChart trend={multiTrend} canViewValue />);
    expect(adminHtml).toContain("All Years");
    expect(adminHtml).toContain("2026");
    expect(adminHtml).toContain("2025");
    expect(adminHtml).toContain("2024");
    expect(adminHtml).toContain("Monthly");
    expect(adminHtml).toContain("Yearly");
    expect(adminHtml).toContain("Last 6m");
    expect(adminHtml).toContain("Last 12w");
    expect(adminHtml).toContain("+50%");
    expect(adminHtml).toContain("+100%");

    const vendorHtml = renderToStaticMarkup(
      <BookingTrendChart
        trend={multiTrend}
        canViewValue
        title="Inquiry & Deal Value Trend"
        valueLabel="Deal Value"
        countLabel="Inquiries"
        entitySingular="inquiry"
        entityPlural="inquiries"
        confirmedLabel="Confirmed deals"
      />
    );
    expect(vendorHtml).toContain("Inquiry &amp; Deal Value Trend");
    expect(vendorHtml).toContain("Deal Value");
    expect(vendorHtml).toContain("Inquiries");
  });
});

const sampleOverview: OverviewData = {
  venuesCount: 14,
  hallsCount: 29,
  bookingsCount: 13,
  bookingsByStatus: { requested: 6, confirmed: 6, cancelled: 1 },
  ticketsCount: 6,
  ticketsByStatus: { open: 3, in_progress: 1, resolved: 2 },
  auditLogsCount: 70,
  pendingPaymentsCount: 1,
  settledPlatformRevenueEtb: 57_021,
  lowCreditPartnersCount: 1,
  delistedPartnersCount: 1,
  escalatedPaymentsCount: 0,
  openModerationFlagsCount: 1,
  bookingTrend: buildBookingTrend(
    [
      { status: "confirmed", subtotalEtb: 1_378_000, createdAt: new Date("2026-12-10T10:00:00.000Z") },
      { status: "confirmed", subtotalEtb: 665_000, createdAt: new Date("2026-11-12T10:00:00.000Z") },
      { status: "requested", subtotalEtb: 250_000, createdAt: new Date("2026-12-20T10:00:00.000Z") },
    ],
    new Date("2026-12-27T12:00:00.000Z")
  ),
};

const sampleSuperMetrics: SuperAdminMetrics = {
  gmvConfirmedEtb: 3_345_000,
  gmv30dEtb: 1_903_000,
  gmvPrev30dEtb: 1_442_000,
  averageBookingValueEtb: 557_500,
  revenueBySource: {
    commissionsSettledEtb: 42_521,
    creditTopupsSettledEtb: 0,
    creditsConsumedEtb: 20_200,
    subscriptionsSettledEtb: 12_000,
    boostsSettledEtb: 2_500,
    commissionsInvoicedEtb: 0,
    commissionsUnbilledEtb: 0,
  },
  receivablesRisk: {
    openStatementsCount: 0,
    openStatementsEtb: 0,
    overdueStatementsCount: 0,
    overdueStatementsEtb: 0,
    pastDueOrSuspendedSubsCount: 0,
    paymentRejectionRatePct: 0,
  },
  supplyHealth: {
    venuesByStatus: { published: 14, draft: 0, archived: 0 },
    venuesByMode: { concierge_managed: 3, co_managed: 7, self_managed: 4 },
    verifiedVenuesCount: 12,
    boostedVenuesCount: 3,
    vendorsCount: 10,
    verifiedVendorsCount: 6,
    boostedVendorsCount: 2,
    topSubcities: [
      { area: "Kazanchis", venuesCount: 1, confirmedBookingsCount: 1, confirmedGmvEtb: 1_378_000 },
      { area: "Bole Medhanialem", venuesCount: 1, confirmedBookingsCount: 1, confirmedGmvEtb: 665_000 },
    ],
    topVenues: [
      {
        venueId: "v-1",
        name: "Addis Grand Ballroom",
        area: "Kazanchis",
        confirmedBookingsCount: 1,
        confirmedGmvEtb: 1_378_000,
      },
    ],
  },
  funnel: {
    confirmationRatePct: 46,
    cancellationRatePct: 8,
    averageGuestCount: 492,
  },
};

const sampleOpsMetrics: OpsMetrics = {
  queues: {
    pendingPaymentsCount: 1,
    oldestPendingPaymentHours: 5,
    expiringHolds24hCount: 0,
    unverifiedPayoutAccountsCount: 0,
    lowCreditPartnersCount: 1,
    delistedPartnersCount: 1,
    escalatedPaymentsCount: 0,
    openModerationFlagsCount: 1,
  },
  conciergeReadiness: {
    conciergeVenuesCount: 10,
    incompleteConciergeVenuesCount: 0,
    averageReadinessPct: 100,
    unansweredConciergeInquiriesCount: 0,
  },
  supportSla: {
    openTicketsCount: 3,
    inProgressTicketsCount: 1,
    staleOpenTickets24hCount: 0,
    avgResolutionHours: 4,
  },
};

const baseProps = {
  account: null,
  venuesDirectory: [],
  venuesLoading: false,
  tickets: [],
  ticketsLoading: false,
  ticketsError: false,
  auditLogs: [],
  auditLoading: false,
  auditError: false,
  updatingTicketId: null,
  switchTab: () => {},
  onUpdateTicket: () => {},
};

describe("AdminOverviewTab bento redesign", () => {
  it("renders all Super Admin bento visuals without cryptic abbreviations", () => {
    const html = renderToStaticMarkup(
      <AdminOverviewTab
        {...baseProps}
        isSuperAdmin
        overview={sampleOverview}
        superAdminMetrics={sampleSuperMetrics}
        opsMetrics={sampleOpsMetrics}
      />
    );

    expect(html).toContain("Confirmed Booking Value");
    expect(html).toContain("Platform Revenue");
    expect(html).toContain("Booking &amp; Value Trend");
    expect(html).toContain("Booking Conversion");
    expect(html).toContain("Platform Revenue Mix");
    expect(html).toContain("Top Performers");
    expect(html).toContain("Marketplace Supply Breakdown");
    expect(html).toContain("Operations &amp; Risk Queues");
    expect(html).toContain("Kazanchis");
    expect(html).toContain("Commissions");
    expect(html).toContain("Subscriptions");
    expect(html).toContain("Credit Top-Ups");
    expect(html).toContain("Featured Boosts");

    // Ensure old cryptic abbreviations are removed
    expect(html).not.toContain("Req:");
    expect(html).not.toContain("Prog:");
    expect(html).not.toContain("Subs:");
    expect(html).not.toContain("Comm:");
    expect(html).not.toContain("pub /");
    expect(html).not.toContain("ver)");
  });

  it("renders cleanly for Operations Admin without Super Admin financial widgets", () => {
    const html = renderToStaticMarkup(
      <AdminOverviewTab
        {...baseProps}
        isSuperAdmin={false}
        overview={sampleOverview}
        superAdminMetrics={null}
        opsMetrics={sampleOpsMetrics}
      />
    );

    expect(html).toContain("Partner Venues");
    expect(html).toContain("Concierge Readiness");
    expect(html).toContain("Booking Activity Trend");
    expect(html).toContain("Operations &amp; Risk Queues");
    expect(html).not.toContain("Platform Revenue Mix");
    expect(html).not.toContain("Marketplace Supply Breakdown");
  });

  it("keeps the Overview free of the full venues table and paginates AdminVenuesTab when rows exceed 50", () => {
    const memoSymbol = Symbol.for("react.memo");
    for (const comp of [
      BookingTrendChart,
      SegmentedArcGauge,
      RevenueMixDonut,
      TopPerformersCard,
      InsightHeroCard,
      SupplyAndRiskRow,
      AdminVenuesTab,
    ]) {
      expect((comp as unknown as { $$typeof?: symbol }).$$typeof).toBe(memoSymbol);
    }

    const manyVenues: VenueDirectoryItem[] = Array.from({ length: 62 }, (_, i) => ({
      id: `v-${i + 1}`,
      managerId: null,
      name: `Venue ${i + 1}`,
      area: "Bole",
      type: "Hotel ballroom",
      managementMode: "concierge_managed",
      listingStatus: "published",
      startingPriceEtb: 100_000,
      depositType: "percentage",
      depositValue: 25,
      hallCount: 2,
      minPriceEtb: 100_000,
    }));

    const overviewHtml = renderToStaticMarkup(
      <AdminOverviewTab
        {...baseProps}
        isSuperAdmin
        overview={sampleOverview}
        superAdminMetrics={sampleSuperMetrics}
        opsMetrics={sampleOpsMetrics}
        venuesDirectory={manyVenues}
      />
    );
    expect(overviewHtml).not.toContain("Partner &amp; Concierge Venues");
    expect(overviewHtml).toContain("Manage Venues");
    expect(overviewHtml).toContain("Active Support Queue");
    expect(overviewHtml).toContain("Recent Activity");

    const venuesHtml = renderToStaticMarkup(
      <AdminVenuesTab
        accountRole="super_admin"
        venuesDirectory={manyVenues}
        venuesLoading={false}
        switchTab={() => {}}
      />
    );

    expect(venuesHtml).toContain("Partner &amp; Concierge Venues");
    expect(venuesHtml).toContain("Filter venues by name or area");
    expect(venuesHtml).toContain("Concierge Managed");
    expect(venuesHtml).toContain("Showing 1–50 of 62 venues");
    expect(venuesHtml).toContain("Page 1 of 2");
    expect(venuesHtml).toContain("Venue 1");
    expect(venuesHtml).toContain("Venue 50");
    expect(venuesHtml).not.toContain("Venue 51");
  });
});
