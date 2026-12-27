"use client";

import React, { useCallback, useMemo } from "react";
import Link from "next/link";
import { Building2, ExternalLink, FileText, ShieldCheck, Ticket, UserPlus } from "lucide-react";
import { BookingTrendChart } from "../charts/BookingTrendChart";
import { InsightHeroCard } from "../charts/InsightHeroCard";
import { RevenueMixDonut } from "../charts/RevenueMixDonut";
import { SegmentedArcGauge, type GaugeStat } from "../charts/SegmentedArcGauge";
import { SupplyAndRiskRow } from "../charts/SupplyAndRiskRow";
import { TopPerformersCard } from "../charts/TopPerformersCard";
import type { OpsMetrics, OverviewData, SuperAdminMetrics, TabKey } from "../types";
import { AdminOverviewKpiRow } from "./AdminOverviewKpiRow";

interface AdminMetricsBentoProps {
  isSuperAdmin: boolean;
  overview: OverviewData | null;
  superAdminMetrics: SuperAdminMetrics | null;
  opsMetrics: OpsMetrics | null;
  switchTab: (tab: TabKey) => void;
  onPrefetchTab?: (tab: TabKey) => void;
}

export const AdminMetricsBento = React.memo(function AdminMetricsBento({
  isSuperAdmin,
  overview,
  superAdminMetrics,
  opsMetrics,
  switchTab,
  onPrefetchTab,
}: AdminMetricsBentoProps) {
  const goVenues = useCallback(() => switchTab("venues"), [switchTab]);
  const goSettlements = useCallback(() => switchTab("settlements"), [switchTab]);
  const goOnboard = useCallback(() => switchTab("onboard"), [switchTab]);
  const goOps = useCallback(() => switchTab("ops"), [switchTab]);
  const goTickets = useCallback(() => switchTab("tickets"), [switchTab]);
  const goAudit = useCallback(() => switchTab("audit"), [switchTab]);

  const prefetchVenues = useCallback(() => onPrefetchTab?.("venues"), [onPrefetchTab]);
  const prefetchSettlements = useCallback(() => onPrefetchTab?.("settlements"), [onPrefetchTab]);
  const prefetchOnboard = useCallback(() => onPrefetchTab?.("onboard"), [onPrefetchTab]);
  const prefetchOps = useCallback(() => onPrefetchTab?.("ops"), [onPrefetchTab]);
  const prefetchTickets = useCallback(() => onPrefetchTab?.("tickets"), [onPrefetchTab]);
  const prefetchAudit = useCallback(() => onPrefetchTab?.("audit"), [onPrefetchTab]);

  const openTicketsCount = overview?.ticketsByStatus?.open ?? 0;
  const pendingPayments = overview?.pendingPaymentsCount ?? opsMetrics?.queues.pendingPaymentsCount ?? 0;
  const lowCreditPartners = overview?.lowCreditPartnersCount ?? opsMetrics?.queues.lowCreditPartnersCount ?? 0;
  const escalatedPayments = overview?.escalatedPaymentsCount ?? opsMetrics?.queues.escalatedPaymentsCount ?? 0;
  const openFlags = overview?.openModerationFlagsCount ?? opsMetrics?.queues.openModerationFlagsCount ?? 0;
  const needsAttentionCount = pendingPayments + openTicketsCount + lowCreditPartners + openFlags;

  const gmvDeltaPct =
    superAdminMetrics && superAdminMetrics.gmvPrev30dEtb > 0
      ? Math.round(
          ((superAdminMetrics.gmv30dEtb - superAdminMetrics.gmvPrev30dEtb) /
            superAdminMetrics.gmvPrev30dEtb) *
            100
        )
      : null;

  const confirmedCount = overview?.bookingsByStatus?.confirmed ?? 0;
  const requestedCount = overview?.bookingsByStatus?.requested ?? 0;
  const cancelledCount = overview?.bookingsByStatus?.cancelled ?? 0;
  const totalBookings = overview?.bookingsCount ?? 0;
  const fallbackConfirmationRate =
    totalBookings > 0 ? Math.round((confirmedCount / totalBookings) * 100) : 0;

  const gaugePercentage = isSuperAdmin
    ? superAdminMetrics?.funnel.confirmationRatePct ?? fallbackConfirmationRate
    : opsMetrics?.conciergeReadiness.averageReadinessPct ?? 100;

  const settledRevenueTotal = superAdminMetrics
    ? (superAdminMetrics.revenueBySource.commissionsSettledEtb ?? 0) +
      (superAdminMetrics.revenueBySource.subscriptionsSettledEtb ?? 0) +
      (superAdminMetrics.revenueBySource.creditTopupsSettledEtb ?? 0) +
      (superAdminMetrics.revenueBySource.boostsSettledEtb ?? 0)
    : overview?.settledPlatformRevenueEtb ?? 0;

  const superGaugeStats = useMemo<GaugeStat[]>(
    () => [
      { label: "Confirmed", value: confirmedCount, tone: "accent" },
      { label: "Requested", value: requestedCount, tone: "warning" },
      { label: "Cancelled", value: cancelledCount, tone: "danger" },
    ],
    [confirmedCount, requestedCount, cancelledCount]
  );

  const opsGaugeStats = useMemo<GaugeStat[]>(
    () => [
      {
        label: "Managed",
        value: opsMetrics?.conciergeReadiness.conciergeVenuesCount ?? 0,
        tone: "accent",
      },
      {
        label: "Incomplete",
        value: opsMetrics?.conciergeReadiness.incompleteConciergeVenuesCount ?? 0,
        tone: "warning",
      },
      {
        label: "Unanswered",
        value: opsMetrics?.conciergeReadiness.unansweredConciergeInquiriesCount ?? 0,
        tone: "danger",
      },
    ],
    [opsMetrics]
  );

  const goAttention = useCallback(
    () => switchTab(openTicketsCount > 0 ? "tickets" : "settlements"),
    [openTicketsCount, switchTab]
  );
  const prefetchAttention = useCallback(
    () => onPrefetchTab?.(openTicketsCount > 0 ? "tickets" : "settlements"),
    [openTicketsCount, onPrefetchTab]
  );

  return (
    <>
      <div className="adm-header adm-reveal" style={{ "--stagger": 0 } as React.CSSProperties}>
        <div>
          <p className="adm-eyebrow">Today&apos;s operations</p>
          <h1 className="adm-title">Dashboard</h1>
          <p className="adm-subtitle">
            Venue partnerships, booking trends, revenue health, and operational queues at a glance
          </p>
        </div>

        <div className="adm-actions-bar">
          <button
            type="button"
            onClick={goOnboard}
            onMouseEnter={prefetchOnboard}
            onFocus={prefetchOnboard}
            className="adm-action-btn is-primary"
          >
            <UserPlus size={14} />
            <span>Onboard Partner</span>
          </button>

          <button
            type="button"
            onClick={goVenues}
            onMouseEnter={prefetchVenues}
            onFocus={prefetchVenues}
            className="adm-action-btn"
          >
            <Building2 size={14} />
            <span>Manage Venues</span>
          </button>

          {isSuperAdmin && (
            <>
              <button
                type="button"
                onClick={goOps}
                onMouseEnter={prefetchOps}
                onFocus={prefetchOps}
                className="adm-action-btn"
              >
                <ShieldCheck size={14} />
                <span>Operations Staff</span>
              </button>

              <button
                type="button"
                onClick={goTickets}
                onMouseEnter={prefetchTickets}
                onFocus={prefetchTickets}
                className="adm-action-btn"
              >
                <Ticket size={14} />
                <span>Support Queue</span>
              </button>

              <button
                type="button"
                onClick={goAudit}
                onMouseEnter={prefetchAudit}
                onFocus={prefetchAudit}
                className="adm-action-btn"
              >
                <FileText size={14} />
                <span>Activity Log</span>
              </button>
            </>
          )}

          <Link href="/" target="_blank" className="adm-action-btn">
            <ExternalLink size={14} />
            <span>Public Catalog</span>
          </Link>
        </div>
      </div>

      <AdminOverviewKpiRow
        isSuperAdmin={isSuperAdmin}
        overview={overview}
        superAdminMetrics={superAdminMetrics}
        opsMetrics={opsMetrics}
        gmvDeltaPct={gmvDeltaPct}
        settledRevenueTotal={settledRevenueTotal}
        pendingPayments={pendingPayments}
        confirmedCount={confirmedCount}
        needsAttentionCount={needsAttentionCount}
        escalatedPayments={escalatedPayments}
        openTicketsCount={openTicketsCount}
        goVenues={goVenues}
        goSettlements={goSettlements}
        goAudit={goAudit}
        goAttention={goAttention}
        prefetchVenues={prefetchVenues}
        prefetchSettlements={prefetchSettlements}
        prefetchAudit={prefetchAudit}
        prefetchAttention={prefetchAttention}
      />

      <section className="adm-bento-12">
        <div className="adm-col-8">
          <BookingTrendChart trend={overview?.bookingTrend} canViewValue={isSuperAdmin} />
        </div>

        <div className="adm-col-4">
          {isSuperAdmin ? (
            <SegmentedArcGauge
              title="Booking Conversion"
              subtitle="Share of bookings confirmed across all venues"
              percentage={gaugePercentage}
              centerLabel="Confirmation Rate"
              footerNote={
                superAdminMetrics
                  ? `Average party size: ${superAdminMetrics.funnel.averageGuestCount} guests · Cancel rate: ${superAdminMetrics.funnel.cancellationRatePct}%`
                  : undefined
              }
              stats={superGaugeStats}
              onAction={goAudit}
              actionLabel="View Activity Log"
            />
          ) : (
            <SegmentedArcGauge
              title="Concierge Readiness"
              subtitle="Completeness of managed partner profiles"
              percentage={gaugePercentage}
              centerLabel="Average Ready"
              stats={opsGaugeStats}
              onAction={goVenues}
              actionLabel="Open Venues Directory"
            />
          )}
        </div>
      </section>

      {isSuperAdmin && superAdminMetrics && (
        <section className="adm-bento-12">
          <div className="adm-col-4">
            <InsightHeroCard
              overview={overview}
              superAdminMetrics={superAdminMetrics}
              opsMetrics={opsMetrics}
              switchTab={switchTab}
            />
          </div>

          <div className="adm-col-4">
            <RevenueMixDonut
              revenueBySource={superAdminMetrics.revenueBySource}
              onAction={goSettlements}
            />
          </div>

          <div className="adm-col-4">
            <TopPerformersCard
              topSubcities={superAdminMetrics.supplyHealth.topSubcities}
              topVenues={superAdminMetrics.supplyHealth.topVenues}
            />
          </div>
        </section>
      )}

      {(isSuperAdmin || opsMetrics) && (
        <SupplyAndRiskRow
          isSuperAdmin={isSuperAdmin}
          superAdminMetrics={superAdminMetrics}
          opsMetrics={opsMetrics}
          switchTab={switchTab}
        />
      )}
    </>
  );
});
