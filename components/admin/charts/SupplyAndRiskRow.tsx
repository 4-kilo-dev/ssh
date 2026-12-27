"use client";

import React, { useState } from "react";
import { ArrowRight, Building2, ShieldAlert } from "lucide-react";
import type { OpsMetrics, SuperAdminMetrics, TabKey } from "../types";

interface SupplyAndRiskRowProps {
  isSuperAdmin: boolean;
  superAdminMetrics: SuperAdminMetrics | null;
  opsMetrics: OpsMetrics | null;
  switchTab: (tab: TabKey) => void;
}

export const SupplyAndRiskRow = React.memo(function SupplyAndRiskRow({
  isSuperAdmin,
  superAdminMetrics,
  opsMetrics,
  switchTab,
}: SupplyAndRiskRowProps) {
  const [hoverMode, setHoverMode] = useState<string | null>(null);

  const supply = superAdminMetrics?.supplyHealth;
  const totalSupply = supply
    ? supply.venuesByMode.concierge_managed +
      supply.venuesByMode.co_managed +
      supply.venuesByMode.self_managed
    : 0;

  const modes = supply
    ? [
        {
          key: "concierge_managed",
          label: "Concierge Managed",
          count: supply.venuesByMode.concierge_managed,
          pct: totalSupply > 0 ? Math.round((supply.venuesByMode.concierge_managed / totalSupply) * 100) : 0,
          color: "var(--adm-accent)",
        },
        {
          key: "co_managed",
          label: "Co-Managed",
          count: supply.venuesByMode.co_managed,
          pct: totalSupply > 0 ? Math.round((supply.venuesByMode.co_managed / totalSupply) * 100) : 0,
          color: "#10b981",
        },
        {
          key: "self_managed",
          label: "Self-Managed",
          count: supply.venuesByMode.self_managed,
          pct: totalSupply > 0 ? Math.round((supply.venuesByMode.self_managed / totalSupply) * 100) : 0,
          color: "#3b82f6",
        },
      ]
    : [];

  const pendingPayments = opsMetrics?.queues.pendingPaymentsCount ?? 0;
  const oldestHours = opsMetrics?.queues.oldestPendingPaymentHours ?? 0;
  const lowCredit = opsMetrics?.queues.lowCreditPartnersCount ?? 0;
  const delisted = opsMetrics?.queues.delistedPartnersCount ?? 0;
  const openFlags = opsMetrics?.queues.openModerationFlagsCount ?? 0;
  const pastDueSubs = superAdminMetrics?.receivablesRisk.pastDueOrSuspendedSubsCount ?? 0;
  const rejectRate = superAdminMetrics?.receivablesRisk.paymentRejectionRatePct ?? 0;
  const staleTickets = opsMetrics?.supportSla.staleOpenTickets24hCount ?? 0;
  const avgResHours = opsMetrics?.supportSla.avgResolutionHours ?? 0;

  return (
    <div className="adm-bento-12">
      {isSuperAdmin && supply && (
        <div className="adm-col-6">
          <div className="adm-panel adm-reveal" style={{ "--stagger": 9 } as React.CSSProperties}>
            <div className="adm-panel-head">
              <div>
                <h2 className="adm-panel-title">
                  <Building2 size={16} style={{ color: "var(--adm-accent)" }} />
                  <span>Marketplace Supply Breakdown</span>
                </h2>
                <p className="adm-panel-sub">Distribution of partner venues by management mode</p>
              </div>
              <button
                type="button"
                className="adm-link-btn"
                onClick={() => switchTab("venues")}
              >
                <span>View all ({totalSupply})</span>
                <ArrowRight size={13} />
              </button>
            </div>

            <div className="adm-dist-bar" onMouseLeave={() => setHoverMode(null)}>
              {modes.map((m) => {
                if (m.count <= 0) return null;
                const isDim = hoverMode !== null && hoverMode !== m.key;
                return (
                  <div
                    key={m.key}
                    className={`adm-dist-seg ${isDim ? "is-dim" : ""}`}
                    style={{
                      width: `${Math.max(4, (m.count / Math.max(1, totalSupply)) * 100)}%`,
                      background: m.color,
                    }}
                    title={`${m.label}: ${m.count} (${m.pct}%)`}
                    onMouseEnter={() => setHoverMode(m.key)}
                  />
                );
              })}
            </div>

            <div className="adm-dist-legend">
              {modes.map((m) => (
                <div
                  key={m.key}
                  className={`adm-dist-item ${hoverMode === m.key ? "is-active" : ""}`}
                  onMouseEnter={() => setHoverMode(m.key)}
                  onMouseLeave={() => setHoverMode(null)}
                >
                  <div className="adm-dist-item-label">
                    <span className="adm-dot" style={{ background: m.color }} />
                    <span>{m.label}</span>
                  </div>
                  <div className="adm-dist-item-pct adm-mono">{m.pct}%</div>
                  <div className="adm-dist-item-count adm-mono">
                    {m.count} {m.count === 1 ? "venue" : "venues"}
                  </div>
                </div>
              ))}
            </div>

            <div className="adm-badge-strip" style={{ marginTop: "auto", paddingTop: "6px" }}>
              <span className="adm-pill adm-pill-success adm-mono">
                {supply.verifiedVenuesCount} verified venues
              </span>
              <span className="adm-pill adm-pill-accent adm-mono">
                {supply.boostedVenuesCount} boosted venues
              </span>
              <span className="adm-pill adm-pill-info adm-mono">
                {supply.vendorsCount} vendors ({supply.verifiedVendorsCount} verified)
              </span>
              <span className="adm-pill adm-pill-neutral adm-mono">
                {supply.venuesByStatus.published} published · {supply.venuesByStatus.draft} draft ·{" "}
                {supply.venuesByStatus.archived} archived
              </span>
            </div>
          </div>
        </div>
      )}

      <div className={isSuperAdmin && supply ? "adm-col-6" : "adm-col-12"}>
        <div className="adm-panel adm-reveal" style={{ "--stagger": 10 } as React.CSSProperties}>
          <div className="adm-panel-head">
            <div>
              <h2 className="adm-panel-title">
                <ShieldAlert size={16} style={{ color: "var(--adm-accent)" }} />
                <span>Operations &amp; Risk Queues</span>
              </h2>
              <p className="adm-panel-sub">Active verification, credit balance, and support backlogs</p>
            </div>
            <button
              type="button"
              className="adm-link-btn"
              onClick={() => switchTab("settlements")}
            >
              <span>Review Payments</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div className="adm-queue-list">
            <div className="adm-queue-row">
              <div>
                <div className="adm-queue-label">Payment Verifications</div>
                <div className="adm-queue-detail">
                  {pendingPayments > 0
                    ? `Oldest wait time: ${oldestHours} hours`
                    : "No pending bank slip reviews"}
                </div>
              </div>
              <span className={`adm-pill adm-mono ${pendingPayments > 0 ? "adm-pill-warning" : "adm-pill-success"}`}>
                {pendingPayments > 0 ? `${pendingPayments} pending` : "All clear"}
              </span>
            </div>

            <div className="adm-queue-row">
              <div>
                <div className="adm-queue-label">Low-Credit &amp; Delisted Partners</div>
                <div className="adm-queue-detail">
                  {lowCredit > 0 || delisted > 0
                    ? `${delisted} currently delisted · ready for follow-up call`
                    : "All partner credit balances healthy"}
                </div>
              </div>
              <span
                className={`adm-pill adm-mono ${
                  delisted > 0 ? "adm-pill-danger" : lowCredit > 0 ? "adm-pill-warning" : "adm-pill-success"
                }`}
              >
                {lowCredit + delisted > 0 ? `${lowCredit} low · ${delisted} delisted` : "Healthy"}
              </span>
            </div>

            <div className="adm-queue-row">
              <div>
                <div className="adm-queue-label">Chat Moderation &amp; Subscriptions</div>
                <div className="adm-queue-detail">
                  {isSuperAdmin
                    ? `Past-due subscriptions: ${pastDueSubs} · Payment rejection rate: ${rejectRate}%`
                    : "Open contact-leakage flags needing review"}
                </div>
              </div>
              <span
                className={`adm-pill adm-mono ${
                  openFlags > 0 || pastDueSubs > 0 ? "adm-pill-warning" : "adm-pill-success"
                }`}
              >
                {openFlags} {openFlags === 1 ? "flag" : "flags"}
              </span>
            </div>

            <div className="adm-queue-row">
              <div>
                <div className="adm-queue-label">Support Response Times</div>
                <div className="adm-queue-detail">
                  Average resolution time:{" "}
                  <strong className="adm-mono" style={{ color: "var(--adm-text)" }}>
                    {avgResHours} hours
                  </strong>
                </div>
              </div>
              {isSuperAdmin ? (
                <button
                  type="button"
                  className={`adm-pill adm-mono ${staleTickets > 0 ? "adm-pill-danger" : "adm-pill-neutral"}`}
                  style={{ cursor: "pointer" }}
                  onClick={() => switchTab("tickets")}
                >
                  {staleTickets > 0 ? `${staleTickets} over 24h →` : "Open Queue →"}
                </button>
              ) : (
                <span className={`adm-pill adm-mono ${staleTickets > 0 ? "adm-pill-danger" : "adm-pill-neutral"}`}>
                  {staleTickets > 0 ? `${staleTickets} over 24h` : "On track"}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
