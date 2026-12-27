"use client";

import React, { Suspense, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Building2,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileText,
  ShieldCheck,
  Ticket,
  UserPlus,
  Wallet,
} from "lucide-react";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { activeSupportTickets, previewState } from "./preview-state";
import { BookingTrendChart } from "./charts/BookingTrendChart";
import { SegmentedArcGauge, type GaugeStat } from "./charts/SegmentedArcGauge";
import { RevenueMixDonut } from "./charts/RevenueMixDonut";
import { TopPerformersCard } from "./charts/TopPerformersCard";
import { InsightHeroCard } from "./charts/InsightHeroCard";
import { SupplyAndRiskRow } from "./charts/SupplyAndRiskRow";
import { formatEtbAmount } from "@/lib/format";
import type {
  Account,
  AuditLogItem,
  OpsMetrics,
  OverviewData,
  SuperAdminMetrics,
  SupportTicketItem,
  TabKey,
  VenueDirectoryItem,
} from "./types";

interface AdminOverviewTabProps {
  account?: Account | null;
  isSuperAdmin: boolean;
  overview: OverviewData | null;
  superAdminMetrics: SuperAdminMetrics | null;
  opsMetrics: OpsMetrics | null;
  venuesDirectory?: VenueDirectoryItem[];
  venuesLoading?: boolean;
  tickets: SupportTicketItem[];
  ticketsLoading: boolean;
  ticketsError: boolean;
  auditLogs: AuditLogItem[];
  auditLoading: boolean;
  auditError: boolean;
  updatingTicketId: string | null;
  switchTab: (tab: TabKey) => void;
  onPrefetchTab?: (tab: TabKey) => void;
  onUpdateTicket: (ticketId: string, newStatus: "open" | "in_progress" | "resolved") => void;
}

interface MetricsBentoProps {
  isSuperAdmin: boolean;
  overview: OverviewData | null;
  superAdminMetrics: SuperAdminMetrics | null;
  opsMetrics: OpsMetrics | null;
  switchTab: (tab: TabKey) => void;
  onPrefetchTab?: (tab: TabKey) => void;
}

const AdminMetricsBento = React.memo(function AdminMetricsBento({
  isSuperAdmin,
  overview,
  superAdminMetrics,
  opsMetrics,
  switchTab,
  onPrefetchTab,
}: MetricsBentoProps) {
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
      {/* Header & Quick Actions */}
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

      {/* Row 1: 4 Matte Hero KPI Cards (Recipe A) */}
      <section className="adm-kpi-4" aria-label="Key metrics">
        {isSuperAdmin ? (
          <>
            <button
              type="button"
              className="adm-kpi-card adm-reveal"
              style={{ "--stagger": 0 } as React.CSSProperties}
              onClick={goSettlements}
              onMouseEnter={prefetchSettlements}
              onFocus={prefetchSettlements}
            >
              <div className="adm-kpi-top">
                <span className="adm-kpi-label-row">
                  <Wallet size={15} />
                  <span>Confirmed Booking Value</span>
                </span>
                <span className="adm-icon-circle" aria-hidden="true">
                  <ArrowUpRight size={14} />
                </span>
              </div>
              <div className="adm-kpi-bottom">
                <span className="adm-kpi-value adm-mono">
                  {formatEtbAmount(superAdminMetrics?.gmvConfirmedEtb)}
                </span>
                {gmvDeltaPct !== null ? (
                  <span
                    className={`adm-pill adm-mono ${
                      gmvDeltaPct >= 0 ? "adm-pill-success" : "adm-pill-danger"
                    }`}
                  >
                    {gmvDeltaPct >= 0 ? "+" : ""}
                    {gmvDeltaPct}% vs prior 30 days
                  </span>
                ) : (
                  <span className="adm-pill adm-pill-neutral adm-mono">
                    Last 30 days: {formatEtbAmount(superAdminMetrics?.gmv30dEtb)}
                  </span>
                )}
              </div>
            </button>

            <button
              type="button"
              className="adm-kpi-card adm-reveal"
              style={{ "--stagger": 1 } as React.CSSProperties}
              onClick={goSettlements}
              onMouseEnter={prefetchSettlements}
              onFocus={prefetchSettlements}
            >
              <div className="adm-kpi-top">
                <span className="adm-kpi-label-row">
                  <Building2 size={15} />
                  <span>Platform Revenue</span>
                </span>
                <span className="adm-icon-circle" aria-hidden="true">
                  <ArrowUpRight size={14} />
                </span>
              </div>
              <div className="adm-kpi-bottom">
                <span className="adm-kpi-value adm-mono">
                  {formatEtbAmount(settledRevenueTotal)}
                </span>
                <span
                  className={`adm-pill adm-mono ${
                    pendingPayments > 0 ? "adm-pill-warning" : "adm-pill-success"
                  }`}
                >
                  {pendingPayments > 0 ? `${pendingPayments} pending review` : "All verified"}
                </span>
              </div>
            </button>

            <button
              type="button"
              className="adm-kpi-card adm-reveal"
              style={{ "--stagger": 2 } as React.CSSProperties}
              onClick={goAudit}
              onMouseEnter={prefetchAudit}
              onFocus={prefetchAudit}
            >
              <div className="adm-kpi-top">
                <span className="adm-kpi-label-row">
                  <Calendar size={15} />
                  <span>Total Bookings</span>
                </span>
                <span className="adm-icon-circle" aria-hidden="true">
                  <ArrowUpRight size={14} />
                </span>
              </div>
              <div className="adm-kpi-bottom">
                <span className="adm-kpi-value adm-mono">{overview?.bookingsCount ?? "—"}</span>
                <span className="adm-pill adm-pill-accent adm-mono">
                  {confirmedCount} confirmed
                </span>
              </div>
            </button>

            <button
              type="button"
              className="adm-kpi-card adm-reveal"
              style={{ "--stagger": 3 } as React.CSSProperties}
              onClick={goAttention}
              onMouseEnter={prefetchAttention}
              onFocus={prefetchAttention}
            >
              <div className="adm-kpi-top">
                <span className="adm-kpi-label-row">
                  <AlertCircle size={15} />
                  <span>Needs Attention</span>
                </span>
                <span className="adm-icon-circle" aria-hidden="true">
                  <ArrowUpRight size={14} />
                </span>
              </div>
              <div className="adm-kpi-bottom">
                <span className="adm-kpi-value adm-mono">{needsAttentionCount}</span>
                <span
                  className={`adm-pill adm-mono ${
                    escalatedPayments > 0
                      ? "adm-pill-danger"
                      : needsAttentionCount > 0
                      ? "adm-pill-warning"
                      : "adm-pill-success"
                  }`}
                >
                  {escalatedPayments > 0
                    ? `${escalatedPayments} escalated`
                    : openTicketsCount > 0
                    ? `${openTicketsCount} open ${openTicketsCount === 1 ? "ticket" : "tickets"}`
                    : needsAttentionCount > 0
                    ? `${pendingPayments} awaiting review`
                    : "All clear"}
                </span>
              </div>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="adm-kpi-card adm-reveal"
              style={{ "--stagger": 0 } as React.CSSProperties}
              onClick={goVenues}
              onMouseEnter={prefetchVenues}
              onFocus={prefetchVenues}
            >
              <div className="adm-kpi-top">
                <span className="adm-kpi-label-row">
                  <Building2 size={15} />
                  <span>Partner Venues</span>
                </span>
                <span className="adm-icon-circle" aria-hidden="true">
                  <ArrowUpRight size={14} />
                </span>
              </div>
              <div className="adm-kpi-bottom">
                <span className="adm-kpi-value adm-mono">{overview?.venuesCount ?? "—"}</span>
                <span className="adm-pill adm-pill-accent adm-mono">
                  {overview?.hallsCount ?? 0} halls
                </span>
              </div>
            </button>

            <button
              type="button"
              className="adm-kpi-card adm-reveal"
              style={{ "--stagger": 1 } as React.CSSProperties}
              onClick={goVenues}
              onMouseEnter={prefetchVenues}
              onFocus={prefetchVenues}
            >
              <div className="adm-kpi-top">
                <span className="adm-kpi-label-row">
                  <ShieldCheck size={15} />
                  <span>Concierge Readiness</span>
                </span>
                <span className="adm-icon-circle" aria-hidden="true">
                  <ArrowUpRight size={14} />
                </span>
              </div>
              <div className="adm-kpi-bottom">
                <span className="adm-kpi-value adm-mono">
                  {opsMetrics?.conciergeReadiness.averageReadinessPct ?? 100}%
                </span>
                <span className="adm-pill adm-pill-neutral adm-mono">
                  {opsMetrics?.conciergeReadiness.conciergeVenuesCount ?? 0} managed
                </span>
              </div>
            </button>

            <div
              className="adm-kpi-card adm-reveal"
              style={{ "--stagger": 2 } as React.CSSProperties}
            >
              <div className="adm-kpi-top">
                <span className="adm-kpi-label-row">
                  <Calendar size={15} />
                  <span>Total Bookings</span>
                </span>
                <span className="adm-icon-circle" aria-hidden="true">
                  <Calendar size={13} />
                </span>
              </div>
              <div className="adm-kpi-bottom">
                <span className="adm-kpi-value adm-mono">{overview?.bookingsCount ?? "—"}</span>
                <span className="adm-pill adm-pill-accent adm-mono">
                  {confirmedCount} confirmed
                </span>
              </div>
            </div>

            <button
              type="button"
              className="adm-kpi-card adm-reveal"
              style={{ "--stagger": 3 } as React.CSSProperties}
              onClick={goSettlements}
              onMouseEnter={prefetchSettlements}
              onFocus={prefetchSettlements}
            >
              <div className="adm-kpi-top">
                <span className="adm-kpi-label-row">
                  <AlertCircle size={15} />
                  <span>Needs Attention</span>
                </span>
                <span className="adm-icon-circle" aria-hidden="true">
                  <ArrowUpRight size={14} />
                </span>
              </div>
              <div className="adm-kpi-bottom">
                <span className="adm-kpi-value adm-mono">{needsAttentionCount}</span>
                <span
                  className={`adm-pill adm-mono ${
                    escalatedPayments > 0
                      ? "adm-pill-danger"
                      : needsAttentionCount > 0
                      ? "adm-pill-warning"
                      : "adm-pill-success"
                  }`}
                >
                  {escalatedPayments > 0
                    ? `${escalatedPayments} escalated`
                    : needsAttentionCount > 0
                    ? "Action needed"
                    : "All clear"}
                </span>
              </div>
            </button>
          </>
        )}
      </section>

      {/* Row 2: Asymmetric Bento — Trend Area Chart (8) + Segmented Arc Gauge (4) */}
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

      {/* Row 3: Live Insight Hero (4) + Revenue Mix Donut (4) + Top Performers (4) */}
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

      {/* Row 4: Supply Breakdown & Operations Risk Queues */}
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

interface AdminActivitySplitProps {
  isSuperAdmin: boolean;
  overview: OverviewData | null;
  tickets: SupportTicketItem[];
  ticketsLoading: boolean;
  ticketsError: boolean;
  auditLogs: AuditLogItem[];
  auditLoading: boolean;
  auditError: boolean;
  updatingTicketId: string | null;
  switchTab: (tab: TabKey) => void;
  onPrefetchTab?: (tab: TabKey) => void;
  onUpdateTicket: (ticketId: string, newStatus: "open" | "in_progress" | "resolved") => void;
}

const AdminActivitySplit = React.memo(function AdminActivitySplit({
  isSuperAdmin,
  overview,
  tickets,
  ticketsLoading,
  ticketsError,
  auditLogs,
  auditLoading,
  auditError,
  updatingTicketId,
  switchTab,
  onPrefetchTab,
  onUpdateTicket,
}: AdminActivitySplitProps) {
  const openTicketsCount = overview?.ticketsByStatus?.open ?? 0;
  const inProgressTicketsCount = overview?.ticketsByStatus?.in_progress ?? 0;
  const activeTickets = useMemo(() => activeSupportTickets(tickets), [tickets]);
  const queueState = previewState(ticketsLoading, ticketsError, activeTickets.length);
  const activityState = previewState(auditLoading, auditError, auditLogs.length);
  const queueMismatch = queueState === "empty" && openTicketsCount + inProgressTicketsCount > 0;

  return (
    <div className={`adm-bottom-grid ${isSuperAdmin ? "" : "is-single"}`}>
      <div className="adm-panel adm-reveal" style={{ "--stagger": 11 } as React.CSSProperties}>
        <div className="adm-panel-head">
          <div>
            <h2 className="adm-panel-title">Active Support Queue</h2>
            <p className="adm-panel-sub">
              Customer and venue manager inquiries requiring mediation
            </p>
          </div>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => switchTab("tickets")}
              onMouseEnter={() => onPrefetchTab?.("tickets")}
              onFocus={() => onPrefetchTab?.("tickets")}
              className="adm-link-btn"
            >
              <span>View all ({overview?.ticketsCount ?? 0})</span>
              <ArrowRight size={13} />
            </button>
          )}
        </div>

        {!isSuperAdmin ? (
          <div className="adm-empty-box" style={{ textAlign: "left" }}>
            Ticket counts: <strong className="adm-mono">{openTicketsCount}</strong> open ·{" "}
            <strong className="adm-mono">{inProgressTicketsCount}</strong> in progress. Full
            support ticket triage is managed by Super Admin.
          </div>
        ) : queueState === "loading" ? (
          <div className="adm-empty-box">Loading active tickets...</div>
        ) : queueState === "failed" || queueMismatch ? (
          <p role="alert" className="adm-alert-text">
            Unable to load the support queue. Refresh data to try again.
          </p>
        ) : queueState === "empty" ? (
          <div className="adm-empty-box">
            <CheckCircle2
              size={30}
              style={{ color: "var(--adm-accent)", margin: "0 auto 8px" }}
            />
            <div style={{ fontWeight: 600, color: "var(--adm-text)" }}>
              Support queue is all clear
            </div>
            <div style={{ fontSize: "12px", marginTop: "4px" }}>
              No open or unaddressed tickets at this time.
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {activeTickets.slice(0, 3).map((t) => {
              const statusClass =
                t.status === "open"
                  ? "adm-pill-warning"
                  : t.status === "in_progress"
                  ? "adm-pill-info"
                  : "adm-pill-success";
              return (
                <div key={t.id} className="adm-ticket-card">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: "8px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span className={`adm-pill ${statusClass}`} style={{ textTransform: "capitalize" }}>
                        {t.status.replace("_", " ")}
                      </span>
                      <span style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--adm-text)" }}>
                        {t.subject}
                      </span>
                    </div>
                    <span
                      className="adm-mono"
                      style={{ fontSize: "11px", color: "var(--adm-muted)", whiteSpace: "nowrap" }}
                    >
                      {new Date(t.createdAt).toLocaleDateString()}
                    </span>
                  </div>

                  <p
                    style={{
                      margin: 0,
                      fontSize: "12px",
                      color: "var(--adm-muted)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                    }}
                  >
                    {t.message}
                  </p>

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      paddingTop: "8px",
                      borderTop: "1px solid var(--adm-row-divider)",
                    }}
                  >
                    <span style={{ fontSize: "11.5px", color: "var(--adm-muted)" }}>
                      Category: <strong style={{ color: "var(--adm-text)" }}>{t.category}</strong>
                    </span>
                    <div style={{ display: "flex", gap: "6px" }}>
                      {t.status !== "resolved" && (
                        <button
                          type="button"
                          onClick={() => onUpdateTicket(t.id, "resolved")}
                          disabled={updatingTicketId === t.id}
                          className="adm-action-btn is-primary"
                          style={{ fontSize: "11px", padding: "4px 10px" }}
                        >
                          Resolve
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => switchTab("tickets")}
                        className="adm-action-btn"
                        style={{ fontSize: "11px", padding: "4px 10px" }}
                      >
                        Details
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {isSuperAdmin && (
        <div className="adm-panel adm-reveal" style={{ "--stagger": 12 } as React.CSSProperties}>
          <div className="adm-panel-head">
            <div>
              <h2 className="adm-panel-title">
                <Activity size={15} style={{ color: "var(--adm-accent)" }} />
                <span>Recent Activity</span>
              </h2>
              <p className="adm-panel-sub">Latest recorded platform actions and updates</p>
            </div>
            <button
              type="button"
              onClick={() => switchTab("audit")}
              onMouseEnter={() => onPrefetchTab?.("audit")}
              onFocus={() => onPrefetchTab?.("audit")}
              className="adm-link-btn"
            >
              <span>View all</span>
              <ArrowRight size={12} />
            </button>
          </div>

          {activityState === "loading" ? (
            <div className="adm-empty-box" style={{ padding: "1.2rem" }}>
              Loading activity...
            </div>
          ) : activityState === "failed" ? (
            <p role="alert" className="adm-alert-text">
              Unable to load recent activity. Refresh data to try again.
            </p>
          ) : activityState === "empty" ? (
            <div className="adm-empty-box" style={{ padding: "1.5rem" }}>
              No activity recorded yet.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {auditLogs.slice(0, 6).map((log) => (
                <div key={log.id} className="adm-activity-row">
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        color: "var(--adm-text)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {log.action}
                    </div>
                    <div className="adm-mono" style={{ fontSize: "11px", color: "var(--adm-muted)" }}>
                      {log.targetType} #{log.targetId.slice(0, 6)}
                    </div>
                  </div>
                  <span
                    className="adm-mono"
                    style={{ fontSize: "11px", color: "var(--adm-muted)", whiteSpace: "nowrap" }}
                  >
                    {new Date(log.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

export function AdminOverviewTab({
  isSuperAdmin,
  overview,
  superAdminMetrics,
  opsMetrics,
  tickets,
  ticketsLoading,
  ticketsError,
  auditLogs,
  auditLoading,
  auditError,
  updatingTicketId,
  switchTab,
  onPrefetchTab,
  onUpdateTicket,
}: AdminOverviewTabProps) {
  return (
    <div className="adm-bento">
      {/* Decoupled above-the-fold KPIs & Bento Visuals (Rows 1–4) */}
      <Suspense fallback={<LoadingSkeleton label="Loading metrics…" rows={3} compact />}>
        <AdminMetricsBento
          isSuperAdmin={isSuperAdmin}
          overview={overview}
          superAdminMetrics={superAdminMetrics}
          opsMetrics={opsMetrics}
          switchTab={switchTab}
          onPrefetchTab={onPrefetchTab}
        />
      </Suspense>

      {/* Symmetric Bottom Row: Support Queue + Recent Activity */}
      <Suspense fallback={<LoadingSkeleton label="Loading activity…" rows={3} compact />}>
        <AdminActivitySplit
          isSuperAdmin={isSuperAdmin}
          overview={overview}
          tickets={tickets}
          ticketsLoading={ticketsLoading}
          ticketsError={ticketsError}
          auditLogs={auditLogs}
          auditLoading={auditLoading}
          auditError={auditError}
          updatingTicketId={updatingTicketId}
          switchTab={switchTab}
          onPrefetchTab={onPrefetchTab}
          onUpdateTicket={onUpdateTicket}
        />
      </Suspense>
    </div>
  );
}
