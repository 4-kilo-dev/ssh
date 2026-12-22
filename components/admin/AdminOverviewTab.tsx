"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  DoorOpen,
  ExternalLink,
  FileText,
  Layers,
  MapPin,
  ShieldCheck,
  Ticket,
  TrendingUp,
  UserPlus,
  Wallet,
} from "lucide-react";
import { AdminPhoneResetCard, AdminResetLinkButton } from "./AdminResetLinkButton";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { activeSupportTickets, previewState } from "./preview-state";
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
  account: Account | null;
  isSuperAdmin: boolean;
  overview: OverviewData | null;
  superAdminMetrics: SuperAdminMetrics | null;
  opsMetrics: OpsMetrics | null;
  venuesDirectory: VenueDirectoryItem[];
  venuesLoading: boolean;
  tickets: SupportTicketItem[];
  ticketsLoading: boolean;
  ticketsError: boolean;
  auditLogs: AuditLogItem[];
  auditLoading: boolean;
  auditError: boolean;
  updatingTicketId: string | null;
  switchTab: (tab: TabKey) => void;
  onUpdateTicket: (ticketId: string, newStatus: "open" | "in_progress" | "resolved") => void;
}

export function AdminOverviewTab({
  account,
  isSuperAdmin,
  overview,
  superAdminMetrics,
  opsMetrics,
  venuesDirectory,
  venuesLoading,
  tickets,
  ticketsLoading,
  ticketsError,
  auditLogs,
  auditLoading,
  auditError,
  updatingTicketId,
  switchTab,
  onUpdateTicket,
}: AdminOverviewTabProps) {
  const openTicketsCount = overview?.ticketsByStatus?.open ?? 0;
  const inProgressTicketsCount = overview?.ticketsByStatus?.in_progress ?? 0;
  const activeTickets = activeSupportTickets(tickets);
  const queueState = previewState(ticketsLoading, ticketsError, activeTickets.length);
  const activityState = previewState(auditLoading, auditError, auditLogs.length);
  const queueMismatch = queueState === "empty" && openTicketsCount + inProgressTicketsCount > 0;

  const gmvDeltaPct =
    superAdminMetrics && superAdminMetrics.gmvPrev30dEtb > 0
      ? Math.round(
          ((superAdminMetrics.gmv30dEtb - superAdminMetrics.gmvPrev30dEtb) /
            superAdminMetrics.gmvPrev30dEtb) *
            100
        )
      : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      {/* Header Block */}
      <div>
        <p
          style={{
            margin: "0 0 3px",
            fontSize: "11px",
            fontWeight: 700,
            color: "var(--muted)",
            textTransform: "uppercase",
            letterSpacing: "0.06em",
          }}
        >
          Today&apos;s operations
        </p>
        <h1
          style={{
            fontSize: "1.75rem",
            fontWeight: 700,
            margin: 0,
            letterSpacing: "-0.02em",
            color: "var(--ink)",
          }}
        >
          Dashboard
        </h1>
        <p style={{ margin: "3px 0 0", color: "var(--muted)", fontSize: "0.95rem" }}>
          Venue partnerships, active bookings, revenue health, and operational queues at a glance
        </p>
      </div>

      {/* Layer 2: High-Density Summary Strip */}
      <section className="admin-kpi-strip">
        <div
          className="card"
          onClick={() => switchTab("overview")}
          style={{
            padding: "16px",
            border: "1px solid var(--line)",
            background: "#fff",
            borderRadius: "10px",
            cursor: "pointer",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--muted)" }}>Venues</span>
            <Building2 size={16} style={{ color: "var(--teal)" }} />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 700, color: "var(--ink)", lineHeight: 1 }}>
            {overview?.venuesCount ?? "—"}
          </div>
          <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "6px" }}>
            Registered partners
          </div>
        </div>

        <div
          className="card"
          onClick={() => switchTab("overview")}
          style={{
            padding: "16px",
            border: "1px solid var(--line)",
            background: "#fff",
            borderRadius: "10px",
            cursor: "pointer",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--muted)" }}>Bookable halls</span>
            <DoorOpen size={16} style={{ color: "var(--teal)" }} />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 700, color: "var(--ink)", lineHeight: 1 }}>
            {overview?.hallsCount ?? "—"}
          </div>
          <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "6px" }}>Active spaces</div>
        </div>

        <div
          className="card"
          onClick={() => switchTab("overview")}
          style={{
            padding: "16px",
            border: "1px solid var(--line)",
            background: "#fff",
            borderRadius: "10px",
            cursor: "pointer",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--muted)" }}>Bookings</span>
            <Calendar size={16} style={{ color: "var(--teal)" }} />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 700, color: "var(--ink)", lineHeight: 1 }}>
            {overview?.bookingsCount ?? "—"}
          </div>
          <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "6px" }}>
            <span>Req: {overview?.bookingsByStatus?.requested ?? 0}</span> •{" "}
            <span style={{ color: "var(--teal)", fontWeight: 600 }}>
              Conf: {overview?.bookingsByStatus?.confirmed ?? 0}
            </span>{" "}
            • <span>Canc: {overview?.bookingsByStatus?.cancelled ?? 0}</span>
          </div>
        </div>

        <div
          className="card"
          onClick={() => isSuperAdmin && switchTab("tickets")}
          style={{
            padding: "16px",
            border: "1px solid var(--line)",
            background: "#fff",
            borderRadius: "10px",
            cursor: isSuperAdmin ? "pointer" : "default",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--muted)" }}>
              Support tickets
            </span>
            <Ticket size={16} style={{ color: "var(--teal)" }} />
          </div>
          <div style={{ fontSize: "1.75rem", fontWeight: 700, color: "var(--ink)", lineHeight: 1 }}>
            {overview?.ticketsCount ?? "—"}
          </div>
          <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "6px" }}>
            <span style={{ color: "#b45309", fontWeight: 600 }}>Open: {openTicketsCount}</span> •{" "}
            <span>Prog: {inProgressTicketsCount}</span> •{" "}
            <span>Res: {overview?.ticketsByStatus?.resolved ?? 0}</span>
          </div>
        </div>

        {isSuperAdmin && (
          <div
            className="card"
            onClick={() => switchTab("audit")}
            style={{
              padding: "16px",
              border: "1px solid var(--line)",
              background: "#fff",
              borderRadius: "10px",
              cursor: "pointer",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
              <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--muted)" }}>Activity log</span>
              <FileText size={16} style={{ color: "var(--teal)" }} />
            </div>
            <div style={{ fontSize: "1.75rem", fontWeight: 700, color: "var(--ink)", lineHeight: 1 }}>
              {overview?.auditLogsCount ?? "—"}
            </div>
            <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "6px" }}>
              Recorded actions
            </div>
          </div>
        )}

        <div
          className="card"
          onClick={() => switchTab("settlements")}
          style={{
            padding: "16px",
            border: "1px solid var(--line)",
            background: "#fff",
            borderRadius: "10px",
            cursor: "pointer",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--muted)" }}>
              Credits &amp; Revenue
            </span>
            <Wallet size={16} style={{ color: "var(--teal)" }} />
          </div>
          <div style={{ fontSize: "1.4rem", fontWeight: 700, color: "var(--ink)", lineHeight: 1.1 }}>
            ETB {Number(overview?.settledPlatformRevenueEtb ?? 0).toLocaleString()}
          </div>
          <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "6px" }}>
            Pending verify: <strong>{overview?.pendingPaymentsCount ?? 0}</strong> • Low/Delisted:{" "}
            <strong>{overview?.lowCreditPartnersCount ?? 0}</strong> ({overview?.delistedPartnersCount ?? 0} delisted) • Flags:{" "}
            <strong>{overview?.openModerationFlagsCount ?? 0}</strong>
          </div>
        </div>
      </section>

      {/* Layer 3: Quick Action Buttons Strip */}
      <div className="admin-actions-strip">
        <button
          type="button"
          onClick={() => switchTab("onboard")}
          className="btn btn-primary"
          style={{ fontSize: "13px", padding: "8px 14px", display: "inline-flex", alignItems: "center", gap: "6px" }}
        >
          <UserPlus size={15} />
          <span>+ Onboard partner / concierge venue</span>
        </button>

        {isSuperAdmin && (
          <>
            <button
              type="button"
              onClick={() => switchTab("ops")}
              className="btn btn-secondary"
              style={{ fontSize: "13px", padding: "8px 14px", display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <ShieldCheck size={15} />
              <span>Provision Ops Staff</span>
            </button>

            <button
              type="button"
              onClick={() => switchTab("tickets")}
              className="btn btn-secondary"
              style={{ fontSize: "13px", padding: "8px 14px", display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <Ticket size={15} />
              <span>Support queue</span>
            </button>

            <button
              type="button"
              onClick={() => switchTab("audit")}
              className="btn btn-secondary"
              style={{ fontSize: "13px", padding: "8px 14px", display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <FileText size={15} />
              <span>Activity log</span>
            </button>
          </>
        )}

        <Link
          href="/venues"
          target="_blank"
          className="btn btn-secondary"
          style={{ fontSize: "13px", padding: "8px 14px", display: "inline-flex", alignItems: "center", gap: "6px" }}
        >
          <ExternalLink size={15} />
          <span>Public catalog ↗</span>
        </Link>
      </div>

      {/* Band 1: Super Admin Executive, GMV & Monetization KPIs */}
      {isSuperAdmin && superAdminMetrics && (
        <section className="kpi-band-stack">
          <div className="kpi-band-header">
            <h2 className="kpi-band-title">
              <TrendingUp size={14} style={{ color: "var(--teal)" }} />
              <span>Executive, GMV &amp; Monetization KPIs (Super Admin)</span>
            </h2>
          </div>

          <div className="kpi-grid-4">
            <div className="kpi-metric-card accent-teal">
              <div className="kpi-metric-label">
                <span>Confirmed GMV</span>
                <Wallet size={14} />
              </div>
              <div className="kpi-metric-value">
                ETB {superAdminMetrics.gmvConfirmedEtb.toLocaleString()}
              </div>
              <div className="kpi-metric-sub">
                30d: <strong>ETB {superAdminMetrics.gmv30dEtb.toLocaleString()}</strong>
                {gmvDeltaPct !== null ? (
                  <span style={{ color: gmvDeltaPct >= 0 ? "#065f46" : "#b91c1c", fontWeight: 700 }}>
                    {" "}
                    ({gmvDeltaPct >= 0 ? "+" : ""}
                    {gmvDeltaPct}% vs prev 30d)
                  </span>
                ) : (
                  <span> · prev 30d ETB {superAdminMetrics.gmvPrev30dEtb.toLocaleString()}</span>
                )}
                {" · "}Avg booking{" "}
                <strong>ETB {superAdminMetrics.averageBookingValueEtb.toLocaleString()}</strong>
              </div>
            </div>

            <div className="kpi-metric-card accent-gold">
              <div className="kpi-metric-label">
                <span>Platform Revenue Mix</span>
                <Layers size={14} />
              </div>
              <div className="kpi-metric-value">
                ETB{" "}
                {(
                  superAdminMetrics.revenueBySource.commissionsSettledEtb +
                  superAdminMetrics.revenueBySource.subscriptionsSettledEtb +
                  superAdminMetrics.revenueBySource.boostsSettledEtb
                ).toLocaleString()}
              </div>
              <div className="kpi-metric-sub">
                Top-ups: <strong>ETB {(superAdminMetrics.revenueBySource.creditTopupsSettledEtb ?? 0).toLocaleString()}</strong> · Subs:{" "}
                <strong>ETB {superAdminMetrics.revenueBySource.subscriptionsSettledEtb.toLocaleString()}</strong> · Boosts:{" "}
                <strong>ETB {superAdminMetrics.revenueBySource.boostsSettledEtb.toLocaleString()}</strong>
                <br />
                Credits Consumed: ETB {(superAdminMetrics.revenueBySource.creditsConsumedEtb ?? 0).toLocaleString()} · Comm:{" "}
                ETB {superAdminMetrics.revenueBySource.commissionsSettledEtb.toLocaleString()}
              </div>
            </div>

            <div className="kpi-metric-card accent-amber">
              <div className="kpi-metric-label">
                <span>Credit Risk &amp; Moderation</span>
                <AlertTriangle size={14} />
              </div>
              <div className="kpi-metric-value">
                {opsMetrics?.queues.lowCreditPartnersCount ?? 0} call queue · {opsMetrics?.queues.escalatedPaymentsCount ?? 0} escalated
              </div>
              <div className="kpi-metric-sub">
                Delisted partners: <strong style={{ color: (opsMetrics?.queues.delistedPartnersCount ?? 0) > 0 ? "#b91c1c" : "inherit" }}>{opsMetrics?.queues.delistedPartnersCount ?? 0}</strong> ·
                Open leakage flags: <strong>{opsMetrics?.queues.openModerationFlagsCount ?? 0}</strong>
                <br />
                Past-due/susp subs:{" "}
                <strong>{superAdminMetrics.receivablesRisk.pastDueOrSuspendedSubsCount}</strong> · Payment reject rate:{" "}
                <strong>{superAdminMetrics.receivablesRisk.paymentRejectionRatePct}%</strong>
              </div>
            </div>

            <div className="kpi-metric-card accent-teal">
              <div className="kpi-metric-label">
                <span>Funnel &amp; Marketplace Supply</span>
                <TrendingUp size={14} />
              </div>
              <div className="kpi-metric-value">
                {superAdminMetrics.funnel.confirmationRatePct}% confirmed
              </div>
              <div className="kpi-metric-sub">
                Cancel rate: <strong>{superAdminMetrics.funnel.cancellationRatePct}%</strong> · Avg party:{" "}
                <strong>{superAdminMetrics.funnel.averageGuestCount}</strong> guests
                <br />
                Venues: <strong>{superAdminMetrics.supplyHealth.venuesByStatus.published}</strong> pub /{" "}
                {superAdminMetrics.supplyHealth.venuesByStatus.draft} draft · Vendors:{" "}
                <strong>{superAdminMetrics.supplyHealth.vendorsCount}</strong> ({superAdminMetrics.supplyHealth.verifiedVendorsCount} ver)
              </div>
            </div>
          </div>

          <div className="kpi-grid-2">
            <div className="kpi-metric-card">
              <div className="kpi-metric-label">
                <span>Supply Mode Split &amp; Verification</span>
                <Building2 size={14} />
              </div>
              <div className="kpi-grid-3" style={{ marginTop: "6px" }}>
                <div style={{ padding: "8px 10px", background: "#f8faf9", borderRadius: "8px" }}>
                  <div style={{ fontSize: "11px", color: "var(--muted)" }}>Concierge Managed</div>
                  <strong style={{ fontSize: "1.1rem" }}>
                    {superAdminMetrics.supplyHealth.venuesByMode.concierge_managed}
                  </strong>
                </div>
                <div style={{ padding: "8px 10px", background: "#f8faf9", borderRadius: "8px" }}>
                  <div style={{ fontSize: "11px", color: "var(--muted)" }}>Co-Managed</div>
                  <strong style={{ fontSize: "1.1rem" }}>
                    {superAdminMetrics.supplyHealth.venuesByMode.co_managed}
                  </strong>
                </div>
                <div style={{ padding: "8px 10px", background: "#f8faf9", borderRadius: "8px" }}>
                  <div style={{ fontSize: "11px", color: "var(--muted)" }}>Self-Managed</div>
                  <strong style={{ fontSize: "1.1rem" }}>
                    {superAdminMetrics.supplyHealth.venuesByMode.self_managed}
                  </strong>
                </div>
              </div>
              <div className="kpi-metric-sub" style={{ marginTop: "4px" }}>
                Verified venues: <strong>{superAdminMetrics.supplyHealth.verifiedVenuesCount}</strong> · Boosted venues:{" "}
                <strong>{superAdminMetrics.supplyHealth.boostedVenuesCount}</strong> · Boosted vendors:{" "}
                <strong>{superAdminMetrics.supplyHealth.boostedVendorsCount}</strong> · Archived venues:{" "}
                {superAdminMetrics.supplyHealth.venuesByStatus.archived}
              </div>
            </div>

            <div className="kpi-metric-card">
              <div className="kpi-metric-label">
                <span>Top Sub-Cities by Confirmed Demand &amp; GMV</span>
                <MapPin size={14} />
              </div>
              {superAdminMetrics.supplyHealth.topSubcities.length === 0 ? (
                <div className="kpi-metric-sub">No sub-city distribution recorded yet.</div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px", textAlign: "left" }}>
                    <thead>
                      <tr style={{ color: "var(--muted)", borderBottom: "1px solid var(--line)" }}>
                        <th style={{ padding: "4px 6px" }}>Area</th>
                        <th style={{ padding: "4px 6px" }}>Venues</th>
                        <th style={{ padding: "4px 6px" }}>Confirmed</th>
                        <th style={{ padding: "4px 6px", textAlign: "right" }}>GMV</th>
                      </tr>
                    </thead>
                    <tbody>
                      {superAdminMetrics.supplyHealth.topSubcities.slice(0, 5).map((city) => (
                        <tr key={city.area} style={{ borderBottom: "1px solid #f1f5f3" }}>
                          <td style={{ padding: "5px 6px", fontWeight: 600 }}>{city.area}</td>
                          <td style={{ padding: "5px 6px" }}>{city.venuesCount}</td>
                          <td style={{ padding: "5px 6px" }}>{city.confirmedBookingsCount}</td>
                          <td style={{ padding: "5px 6px", textAlign: "right" }}>
                            ETB {city.confirmedGmvEtb.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Band 2: Operations & Concierge SLA Queues (ops_admin & super_admin) */}
      {opsMetrics && (
        <section className="kpi-band-stack">
          <div className="kpi-band-header">
            <h2 className="kpi-band-title">
              <ShieldCheck size={14} style={{ color: "var(--teal)" }} />
              <span>Operations &amp; Concierge SLA Queues</span>
            </h2>
          </div>

          <div className="kpi-grid-3">
            <div className="kpi-metric-card accent-amber">
              <div className="kpi-metric-label">
                <span>Verification, Calls &amp; Moderation SLA</span>
                <Clock size={14} />
              </div>
              <div className="kpi-metric-value">
                {opsMetrics.queues.pendingPaymentsCount} pending · {opsMetrics.queues.escalatedPaymentsCount ?? 0} escalated
              </div>
              <div className="kpi-metric-sub">
                Oldest payment wait: <strong>{opsMetrics.queues.oldestPendingPaymentHours}h</strong> · Low-credit call queue:{" "}
                <strong>{opsMetrics.queues.lowCreditPartnersCount ?? 0}</strong> · Open chat flags:{" "}
                <strong>{opsMetrics.queues.openModerationFlagsCount ?? 0}</strong>
              </div>
              <div style={{ marginTop: "auto", paddingTop: "6px" }}>
                <button
                  type="button"
                  onClick={() => switchTab("settlements")}
                  className="btn btn-secondary"
                  style={{ fontSize: "11px", padding: "4px 10px" }}
                >
                  Open Revenue &amp; Moderation Center →
                </button>
              </div>
            </div>

            <div className="kpi-metric-card accent-teal">
              <div className="kpi-metric-label">
                <span>Concierge Portfolio Readiness</span>
                <Building2 size={14} />
              </div>
              <div className="kpi-metric-value">
                {opsMetrics.conciergeReadiness.averageReadinessPct}% avg ready
              </div>
              <div className="utilization-bar-track" aria-hidden="true">
                <div
                  className="utilization-bar-fill"
                  style={{ width: `${Math.min(100, opsMetrics.conciergeReadiness.averageReadinessPct)}%` }}
                />
              </div>
              <div className="kpi-metric-sub">
                Concierge/co-managed venues: <strong>{opsMetrics.conciergeReadiness.conciergeVenuesCount}</strong> · Incomplete
                setup: <strong>{opsMetrics.conciergeReadiness.incompleteConciergeVenuesCount}</strong> · Unanswered inquiries:{" "}
                <strong>{opsMetrics.conciergeReadiness.unansweredConciergeInquiriesCount}</strong>
              </div>
            </div>

            <div className="kpi-metric-card accent-teal">
              <div className="kpi-metric-label">
                <span>Support Ticket SLA</span>
                <Ticket size={14} />
              </div>
              <div className="kpi-metric-value">
                {opsMetrics.supportSla.openTicketsCount} open · {opsMetrics.supportSla.inProgressTicketsCount} active
              </div>
              <div className="kpi-metric-sub">
                Stale &gt;24h:{" "}
                <strong style={{ color: opsMetrics.supportSla.staleOpenTickets24hCount > 0 ? "#b91c1c" : "inherit" }}>
                  {opsMetrics.supportSla.staleOpenTickets24hCount}
                </strong>{" "}
                · Avg resolution time: <strong>{opsMetrics.supportSla.avgResolutionHours}h</strong>
              </div>
              {isSuperAdmin && (
                <div style={{ marginTop: "auto", paddingTop: "6px" }}>
                  <button
                    type="button"
                    onClick={() => switchTab("tickets")}
                    className="btn btn-secondary"
                    style={{ fontSize: "11px", padding: "4px 10px" }}
                  >
                    Open Support Queue →
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Concierge & Partner Venues Directory */}
      <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "10px",
            marginBottom: "14px",
          }}
        >
          <div>
            <h2 style={{ fontSize: "15px", fontWeight: 600, margin: 0 }}>
              Partner &amp; Concierge Venues ({venuesDirectory.length})
            </h2>
            <p style={{ fontSize: "12px", color: "var(--muted)", margin: "2px 0 0" }}>
              Open any Concierge or Co-Managed venue directly in Venue Workspace to enter halls, photos, packages, and handle bookings.
            </p>
          </div>
          <button
            type="button"
            onClick={() => switchTab("onboard")}
            className="btn btn-secondary"
            style={{ fontSize: "11px", padding: "5px 10px" }}
          >
            + Add Venue
          </button>
        </div>

        {venuesLoading ? (
          <LoadingSkeleton label="Loading venues…" rows={4} compact />
        ) : venuesDirectory.length === 0 ? (
          <div
            style={{
              padding: "1.75rem",
              textAlign: "center",
              color: "var(--muted)",
              fontSize: "13px",
              background: "#fafbf9",
              borderRadius: "8px",
              border: "1px dashed var(--line)",
            }}
          >
            No venues onboarded yet. Start with Concierge or Partner onboarding.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px", textAlign: "left" }}>
              <thead>
                <tr style={{ background: "#f8faf9", borderBottom: "1px solid var(--line)", color: "var(--muted)" }}>
                  <th style={{ padding: "8px 10px", fontSize: "10px", textTransform: "uppercase" }}>Venue</th>
                  <th style={{ padding: "8px 10px", fontSize: "10px", textTransform: "uppercase" }}>Management</th>
                  <th style={{ padding: "8px 10px", fontSize: "10px", textTransform: "uppercase" }}>Status</th>
                  <th style={{ padding: "8px 10px", fontSize: "10px", textTransform: "uppercase" }}>Halls / From</th>
                  <th style={{ padding: "8px 10px", fontSize: "10px", textTransform: "uppercase", textAlign: "right" }}>
                    Workspace
                  </th>
                </tr>
              </thead>
              <tbody>
                {venuesDirectory.map((v) => {
                  const modeLabel =
                    v.managementMode === "concierge_managed"
                      ? "Concierge (Yabota)"
                      : v.managementMode === "self_managed"
                      ? "Self-Managed"
                      : "Co-Managed";
                  const blockedForOps = account?.role === "ops_admin" && v.managementMode === "self_managed";
                  return (
                    <tr key={v.id} style={{ borderBottom: "1px solid #eef2ee" }}>
                      <td style={{ padding: "9px 10px" }}>
                        <strong style={{ color: "var(--ink)" }}>{v.name}</strong>
                        <div style={{ fontSize: "11px", color: "var(--muted)" }}>
                          {v.area} · {v.type} {!v.managerId ? "· Unassigned Owner" : ""}
                        </div>
                      </td>
                      <td style={{ padding: "9px 10px" }}>
                        <span
                          className="pill"
                          style={{
                            fontSize: "10px",
                            fontWeight: 600,
                            background:
                              v.managementMode === "concierge_managed" ? "rgba(13, 93, 86, 0.1)" : "#f1f5f9",
                            color: v.managementMode === "concierge_managed" ? "var(--teal-dark)" : "#475569",
                          }}
                        >
                          {modeLabel}
                        </span>
                      </td>
                      <td style={{ padding: "9px 10px" }}>
                        <span
                          className="pill"
                          style={{
                            fontSize: "10px",
                            fontWeight: 600,
                            background:
                              v.listingStatus === "published"
                                ? "rgba(16, 185, 129, 0.12)"
                                : v.listingStatus === "draft"
                                ? "rgba(245, 158, 11, 0.14)"
                                : "#f1f5f9",
                            color:
                              v.listingStatus === "published"
                                ? "#065f46"
                                : v.listingStatus === "draft"
                                ? "#b45309"
                                : "#475569",
                            textTransform: "capitalize",
                          }}
                        >
                          {v.listingStatus}
                        </span>
                      </td>
                      <td style={{ padding: "9px 10px" }}>
                        <strong>{v.hallCount ?? 0}</strong> halls ·{" "}
                        {(v.minPriceEtb ?? 0) > 0
                          ? `ETB ${Number(v.minPriceEtb).toLocaleString()}`
                          : "Not priced"}
                      </td>
                      <td style={{ padding: "9px 10px", textAlign: "right" }}>
                        <div style={{ display: "inline-flex", gap: "6px", alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                          {v.managerId && (
                            <AdminResetLinkButton accountId={v.managerId} accountLabel={v.name} />
                          )}
                          {blockedForOps ? (
                            <span style={{ fontSize: "11px", color: "var(--muted)" }}>Self-Managed Locked</span>
                          ) : (
                            <Link
                              href={`/manager/venue?venueId=${v.id}`}
                              className="btn btn-secondary"
                              style={{
                                fontSize: "11px",
                                padding: "4px 10px",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                              }}
                            >
                              <span>Open Workspace</span>
                              <ArrowRight size={12} />
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <AdminPhoneResetCard />

      {/* Live Booking Pipeline */}
      <div className="admin-pipeline-card">
        <div className="admin-pipeline-header">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "2px" }}>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "var(--muted)",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                }}
              >
                Active reservations
              </span>
              <span
                className="pill"
                style={{
                  background: "rgba(13, 93, 86, 0.1)",
                  color: "var(--teal-dark)",
                  fontSize: "10px",
                  fontWeight: 600,
                }}
              >
                • {overview?.bookingsCount ?? 0} in pipeline
              </span>
            </div>
            <h3 style={{ fontSize: "15px", fontWeight: 600, margin: 0, color: "var(--ink)" }}>
              Booking fulfillment pipeline
            </h3>
          </div>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => switchTab("audit")}
              className="text-link"
              style={{
                fontSize: "12px",
                fontWeight: 500,
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <span>Activity log</span>
              <ArrowRight size={13} />
            </button>
          )}
        </div>

        <div className="admin-stepper-track">
          <div className="admin-stepper-step completed">
            <div className="admin-stepper-circle">
              <Check size={14} />
            </div>
            <span className="admin-stepper-label">1. Inquiry</span>
            <span className="admin-stepper-sub">Customer requested space</span>
          </div>

          <div className="admin-stepper-step active">
            <div className="admin-stepper-circle">
              <Check size={14} />
            </div>
            <span className="admin-stepper-label">2. Confirmed</span>
            <span className="admin-stepper-sub">Dates reserved &amp; approved</span>
          </div>

          <div className="admin-stepper-step completed">
            <div className="admin-stepper-circle">
              <Check size={14} />
            </div>
            <span className="admin-stepper-label">3. Invoiced</span>
            <span className="admin-stepper-sub">Payment slip issued</span>
          </div>

          <div className="admin-stepper-step completed">
            <div className="admin-stepper-circle">
              <Check size={14} />
            </div>
            <span className="admin-stepper-label">4. Paid</span>
            <span className="admin-stepper-sub">Advance deposit verified</span>
          </div>

          <div className="admin-stepper-step">
            <div className="admin-stepper-circle">5</div>
            <span className="admin-stepper-label">5. Completed</span>
            <span className="admin-stepper-sub">Event hosted successfully</span>
          </div>
        </div>

        <div
          style={{
            marginTop: "14px",
            padding: "10px 14px",
            borderRadius: "8px",
            background: "#f8faf9",
            border: "1px solid var(--line)",
            fontSize: "12px",
            color: "#374944",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <Clock size={14} style={{ color: "var(--teal)", flexShrink: 0 }} />
          <span>
            <strong>Schedule assurance:</strong> {overview?.bookingsByStatus?.confirmed ?? 0} confirmed bookings across{" "}
            {overview?.venuesCount ?? 0} partner venues.
          </span>
        </div>
      </div>

      {/* Responsive Split: Support Queue + Partner Onboarding / Activity Feed */}
      <div className="manager-overview-grid">
        <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
            <div>
              <h2 style={{ fontSize: "15px", fontWeight: 600, margin: 0 }}>Active support queue</h2>
              <p style={{ fontSize: "12px", color: "var(--muted)", margin: "2px 0 0" }}>
                Customer and venue manager inquiries requiring mediation
              </p>
            </div>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => switchTab("tickets")}
                className="btn btn-secondary"
                style={{
                  fontSize: "11px",
                  padding: "4px 8px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <span>View all ({overview?.ticketsCount ?? 0})</span>
                <ArrowRight size={12} />
              </button>
            )}
          </div>

          {!isSuperAdmin ? (
            <div
              style={{
                padding: "1.5rem",
                background: "#fafbf9",
                borderRadius: "8px",
                border: "1px dashed var(--line)",
                fontSize: "12px",
                color: "var(--muted)",
              }}
            >
              Ticket counts: <strong>{openTicketsCount}</strong> open · <strong>{inProgressTicketsCount}</strong> in
              progress. Full support ticket triage is managed by Super Admin.
            </div>
          ) : queueState === "loading" ? (
            <div style={{ padding: "2rem", textAlign: "center", color: "var(--muted)", fontSize: "13px" }}>
              Loading active tickets...
            </div>
          ) : queueState === "failed" || queueMismatch ? (
            <p role="alert">Unable to load the support queue. Refresh data to try again.</p>
          ) : queueState === "empty" ? (
            <div
              style={{
                padding: "2.5rem 1rem",
                textAlign: "center",
                color: "var(--muted)",
                fontSize: "13px",
                background: "#fbfcfb",
                borderRadius: "8px",
                border: "1px dashed var(--line)",
              }}
            >
              <CheckCircle2 size={32} style={{ color: "var(--teal)", margin: "0 auto 8px" }} />
              <div style={{ fontWeight: 600 }}>Support queue is all clear</div>
              <div style={{ fontSize: "12px", marginTop: "4px" }}>No open or unaddressed tickets at this time.</div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {activeTickets.slice(0, 3).map((t) => (
                <div
                  key={t.id}
                  style={{
                    padding: "12px 14px",
                    borderRadius: "8px",
                    border: "1px solid var(--line)",
                    background: "#fafbf9",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span
                        className="pill"
                        style={{
                          fontSize: "10px",
                          fontWeight: 600,
                          background:
                            t.status === "open"
                              ? "rgba(245, 158, 11, 0.12)"
                              : t.status === "in_progress"
                              ? "rgba(59, 130, 246, 0.12)"
                              : "rgba(16, 185, 129, 0.12)",
                          color:
                            t.status === "open"
                              ? "#b45309"
                              : t.status === "in_progress"
                              ? "#1d4ed8"
                              : "#065f46",
                        }}
                      >
                        {t.status.replace("_", " ")}
                      </span>
                      <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--ink)" }}>{t.subject}</span>
                    </div>
                    <span style={{ fontSize: "11px", color: "var(--muted)", whiteSpace: "nowrap" }}>
                      {new Date(t.createdAt).toLocaleDateString()}
                    </span>
                  </div>

                  <p
                    style={{
                      margin: 0,
                      fontSize: "12px",
                      color: "#475569",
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
                      paddingTop: "6px",
                      borderTop: "1px dashed var(--line)",
                    }}
                  >
                    <span style={{ fontSize: "11px", color: "var(--muted)" }}>
                      Category: <strong>{t.category}</strong>
                    </span>
                    <div style={{ display: "flex", gap: "6px" }}>
                      {t.status !== "resolved" && (
                        <button
                          type="button"
                          onClick={() => onUpdateTicket(t.id, "resolved")}
                          disabled={updatingTicketId === t.id}
                          className="btn btn-primary"
                          style={{ fontSize: "11px", padding: "3px 8px" }}
                        >
                          Resolve
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => switchTab("tickets")}
                        className="btn btn-secondary"
                        style={{ fontSize: "11px", padding: "3px 8px" }}
                      >
                        Details
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div className="card" style={{ padding: "18px", background: "#ffffff", border: "1px solid var(--line)", borderRadius: "10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
              <UserPlus size={16} style={{ color: "var(--teal)" }} />
              <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--teal)" }}>Partner expansion</span>
            </div>
            <h3 style={{ fontSize: "15px", fontWeight: 600, margin: "0 0 4px", color: "var(--ink)" }}>
              Onboard partner venue
            </h3>
            <p style={{ fontSize: "12px", color: "var(--muted)", margin: "0 0 14px", lineHeight: 1.45 }}>
              Register a premier hotel or banquet hall and issue a secure setup link for their director.
            </p>
            <button
              type="button"
              onClick={() => switchTab("onboard")}
              className="btn btn-primary"
              style={{ fontSize: "12px", padding: "7px 12px", display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <UserPlus size={14} />
              <span>Launch onboarding</span>
            </button>
          </div>

          {isSuperAdmin && (
            <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <h3 style={{ fontSize: "14px", fontWeight: 600, margin: 0, display: "flex", alignItems: "center", gap: "6px" }}>
                  <Activity size={15} style={{ color: "var(--teal)" }} />
                  <span>Recent activity</span>
                </h3>
                <button
                  type="button"
                  onClick={() => switchTab("audit")}
                  className="text-link"
                  style={{ fontSize: "11px", fontWeight: 500 }}
                >
                  View all →
                </button>
              </div>

              {activityState === "loading" ? (
                <div style={{ padding: "1rem", textAlign: "center", color: "var(--muted)", fontSize: "12px" }}>
                  Loading activity...
                </div>
              ) : activityState === "failed" ? (
                <p role="alert">Unable to load recent activity. Refresh data to try again.</p>
              ) : activityState === "empty" ? (
                <div style={{ padding: "1.5rem", textAlign: "center", color: "var(--muted)", fontSize: "12px" }}>
                  No activity recorded yet.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {auditLogs.slice(0, 4).map((log) => (
                    <div
                      key={log.id}
                      style={{
                        padding: "8px 10px",
                        borderRadius: "6px",
                        background: "#fafbf9",
                        border: "1px solid #edf2ee",
                        fontSize: "12px",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 500,
                            color: "var(--ink)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {log.action}
                        </div>
                        <div style={{ fontSize: "11px", color: "var(--muted)" }}>
                          {log.targetType} #{log.targetId.slice(0, 6)}
                        </div>
                      </div>
                      <span style={{ fontSize: "10px", color: "var(--muted)", whiteSpace: "nowrap", marginLeft: "8px" }}>
                        {new Date(log.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
