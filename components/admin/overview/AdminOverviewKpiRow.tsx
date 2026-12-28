"use client";

import React from "react";
import { AlertCircle, ArrowUpRight, Building2, Calendar, ShieldCheck, Wallet } from "lucide-react";
import { formatEtbAmount } from "@/lib/format";
import type { OpsMetrics, OverviewData, SuperAdminMetrics } from "../types";

interface AdminOverviewKpiRowProps {
  isSuperAdmin: boolean;
  overview: OverviewData | null;
  superAdminMetrics: SuperAdminMetrics | null;
  opsMetrics: OpsMetrics | null;
  gmvDeltaPct: number | null;
  settledRevenueTotal: number;
  pendingPayments: number;
  confirmedCount: number;
  needsAttentionCount: number;
  escalatedPayments: number;
  openTicketsCount: number;
  goVenues: () => void;
  goSettlements: () => void;
  goAudit: () => void;
  goAttention: () => void;
  prefetchVenues: () => void;
  prefetchSettlements: () => void;
  prefetchAudit: () => void;
  prefetchAttention: () => void;
}

export function AdminOverviewKpiRow({
  isSuperAdmin,
  overview,
  superAdminMetrics,
  opsMetrics,
  gmvDeltaPct,
  settledRevenueTotal,
  pendingPayments,
  confirmedCount,
  needsAttentionCount,
  escalatedPayments,
  openTicketsCount,
  goVenues,
  goSettlements,
  goAudit,
  goAttention,
  prefetchVenues,
  prefetchSettlements,
  prefetchAudit,
  prefetchAttention,
}: AdminOverviewKpiRowProps) {
  return (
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
  );
}
