"use client";

import React, { useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { formatEtbAmount } from "@/lib/format";
import type { SuperAdminMetrics } from "../types";

interface RevenueMixDonutProps {
  revenueBySource: SuperAdminMetrics["revenueBySource"];
  onAction?: () => void;
}

const SLICE_RADIUS = 64;
const STROKE_WIDTH = 24;
const CIRCUMFERENCE = 2 * Math.PI * SLICE_RADIUS;

export const RevenueMixDonut = React.memo(function RevenueMixDonut({
  revenueBySource,
  onAction,
}: RevenueMixDonutProps) {
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const slices = useMemo(() => {
    const raw = [
      {
        key: "commissions",
        label: "Commissions",
        value: revenueBySource.commissionsSettledEtb ?? 0,
        color: "var(--adm-accent)",
      },
      {
        key: "subscriptions",
        label: "Subscriptions",
        value: revenueBySource.subscriptionsSettledEtb ?? 0,
        color: "#10b981",
      },
      {
        key: "topups",
        label: "Credit Top-Ups",
        value: revenueBySource.creditTopupsSettledEtb ?? 0,
        color: "#f59e0b",
      },
      {
        key: "boosts",
        label: "Featured Boosts",
        value: revenueBySource.boostsSettledEtb ?? 0,
        color: "#3b82f6",
      },
    ];

    const total = raw.reduce((sum, item) => sum + item.value, 0);
    const gapPx = raw.filter((r) => r.value > 0).length > 1 ? 4 : 0;

    let cumulative = 0;
    const computed = raw.map((item) => {
      const share = total > 0 ? item.value / total : 0;
      const arcLength = Math.max(0, share * CIRCUMFERENCE - (item.value > 0 ? gapPx : 0));
      const dashOffset = -cumulative;
      cumulative += share * CIRCUMFERENCE;
      return {
        ...item,
        sharePct: total > 0 ? Math.round(share * 100) : 0,
        arcLength,
        dashOffset,
      };
    });

    return { items: computed, total };
  }, [revenueBySource]);

  const activeSlice = slices.items.find((s) => s.key === activeKey) ?? null;
  const creditsConsumed = revenueBySource.creditsConsumedEtb ?? 0;
  const pendingCommissions =
    (revenueBySource.commissionsInvoicedEtb ?? 0) + (revenueBySource.commissionsUnbilledEtb ?? 0);

  return (
    <div className="adm-panel adm-reveal" style={{ "--stagger": 7 } as React.CSSProperties}>
      <div className="adm-panel-head">
        <div>
          <h2 className="adm-panel-title">Platform Revenue Mix</h2>
          <p className="adm-panel-sub">Settled revenue breakdown by source</p>
        </div>
        {onAction && (
          <button
            type="button"
            className="adm-icon-circle adm-icon-circle-btn"
            onClick={onAction}
            aria-label="Open Settlements and Revenue Center"
            title="Open Settlements"
          >
            <ArrowUpRight size={14} />
          </button>
        )}
      </div>

      <div className="adm-donut-readout" aria-live="polite">
        <span className="adm-donut-readout-left">
          <span
            className="adm-dot"
            style={{ background: activeSlice ? activeSlice.color : "var(--adm-accent)" }}
          />
          <span className="adm-donut-readout-label">
            {activeSlice ? activeSlice.label : "Total Settled"}
          </span>
        </span>
        <span className="adm-donut-readout-right">
          <strong className="adm-donut-readout-val adm-mono">
            {formatEtbAmount(activeSlice ? activeSlice.value : slices.total)}
          </strong>
          <span className="adm-pill adm-pill-neutral adm-mono">
            {activeSlice ? `${activeSlice.sharePct}%` : slices.total > 0 ? "100%" : "0%"}
          </span>
        </span>
      </div>

      <div className="adm-donut-layout" onMouseLeave={() => setActiveKey(null)}>
        <div className="adm-donut-box">
          <svg
            viewBox="0 0 180 180"
            style={{ width: "100%", height: "100%", overflow: "visible" }}
            role="img"
            aria-label="Platform revenue mix donut chart"
          >
            <circle
              cx={90}
              cy={90}
              r={SLICE_RADIUS}
              fill="none"
              stroke="var(--adm-track)"
              strokeWidth={STROKE_WIDTH}
            />
            {slices.total > 0 &&
              slices.items.map((slice) => {
                if (slice.value <= 0) return null;
                const isActive = activeKey === slice.key;
                const isDim = activeKey !== null && !isActive;
                return (
                  <circle
                    key={slice.key}
                    cx={90}
                    cy={90}
                    r={SLICE_RADIUS}
                    fill="none"
                    stroke={slice.color}
                    strokeWidth={isActive ? STROKE_WIDTH + 3 : STROKE_WIDTH}
                    strokeDasharray={`${slice.arcLength.toFixed(2)} ${CIRCUMFERENCE.toFixed(2)}`}
                    strokeDashoffset={slice.dashOffset.toFixed(2)}
                    strokeLinecap="butt"
                    transform="rotate(-90 90 90)"
                    className="adm-donut-slice"
                    style={{
                      opacity: isDim ? 0.42 : 1,
                      transform: isActive ? "scale(1.03)" : "scale(1)",
                    }}
                    onMouseEnter={() => setActiveKey(slice.key)}
                  />
                );
              })}
          </svg>

          <div className="adm-donut-center">
            <span className="adm-donut-center-val adm-mono">
              {activeSlice ? `${activeSlice.sharePct}%` : slices.total > 0 ? "100%" : "0%"}
            </span>
            <span className="adm-donut-center-label">
              {activeSlice ? "of total" : "settled"}
            </span>
          </div>
        </div>

        <div className="adm-donut-legend">
          {slices.items.map((slice) => {
            const isActive = activeKey === slice.key;
            const isDim = activeKey !== null && !isActive;
            return (
              <button
                key={slice.key}
                type="button"
                className={`adm-donut-legend-row ${isActive ? "is-active" : ""} ${isDim ? "is-dim" : ""}`}
                onMouseEnter={() => setActiveKey(slice.key)}
                onFocus={() => setActiveKey(slice.key)}
                onBlur={() => setActiveKey(null)}
              >
                <span className="adm-donut-legend-left">
                  <span className="adm-dot" style={{ background: slice.color }} />
                  <span className="adm-donut-legend-name">{slice.label}</span>
                </span>
                <span className="adm-mono" style={{ fontWeight: 600, fontSize: "11.5px", whiteSpace: "nowrap" }}>
                  {slices.total > 0 ? `${slice.sharePct}%` : "—"}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {(creditsConsumed > 0 || pendingCommissions > 0) && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: "10px",
            flexWrap: "wrap",
            paddingTop: "10px",
            borderTop: "1px solid var(--adm-row-divider)",
            fontSize: "11.5px",
            color: "var(--adm-muted)",
          }}
        >
          {creditsConsumed > 0 && (
            <span>
              Credits consumed:{" "}
              <strong className="adm-mono" style={{ color: "var(--adm-text)" }}>
                {formatEtbAmount(creditsConsumed)}
              </strong>
            </span>
          )}
          {pendingCommissions > 0 && (
            <span>
              Invoiced / unbilled:{" "}
              <strong className="adm-mono" style={{ color: "var(--adm-text)" }}>
                {formatEtbAmount(pendingCommissions)}
              </strong>
            </span>
          )}
        </div>
      )}
    </div>
  );
});
