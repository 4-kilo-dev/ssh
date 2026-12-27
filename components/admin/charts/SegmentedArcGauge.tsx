"use client";

import React, { useId } from "react";
import { ArrowUpRight } from "lucide-react";

export interface GaugeStat {
  label: string;
  value: string | number;
  tone: "accent" | "success" | "warning" | "danger" | "muted";
}

interface SegmentedArcGaugeProps {
  title: string;
  subtitle: string;
  percentage: number;
  centerLabel: string;
  stats: GaugeStat[];
  footerNote?: string;
  onAction?: () => void;
  actionLabel?: string;
}

const TOTAL_SEGMENTS = 20;
const START_ANGLE = 208;
const END_ANGLE = -28;
const TOTAL_SPAN = START_ANGLE - END_ANGLE; // 236 deg
const CX = 130;
const CY = 126;
const RADIUS = 92;
const STROKE_WIDTH = 20;
const GAP_DEG = 2.4;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy - r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArc = Math.abs(startAngle - endAngle) > 180 ? "1" : "0";
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const TONE_COLOR: Record<GaugeStat["tone"], string> = {
  accent: "var(--adm-accent)",
  success: "#10b981",
  warning: "#f59e0b",
  danger: "#ef4444",
  muted: "#94a3b8",
};

export const SegmentedArcGauge = React.memo(function SegmentedArcGauge({
  title,
  subtitle,
  percentage,
  centerLabel,
  stats,
  footerNote,
  onAction,
  actionLabel,
}: SegmentedArcGaugeProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const step = TOTAL_SPAN / TOTAL_SEGMENTS;
  const fillEndAngle =
    clamped >= 100 ? END_ANGLE : START_ANGLE - (clamped / 100) * TOTAL_SPAN;

  return (
    <div
      className="adm-panel adm-gauge-panel adm-reveal"
      style={{ "--stagger": 5 } as React.CSSProperties}
    >
      <div className="adm-panel-head">
        <div>
          <h2 className="adm-panel-title">{title}</h2>
          <p className="adm-panel-sub">{subtitle}</p>
        </div>
        {onAction && (
          <button
            type="button"
            className="adm-icon-circle adm-icon-circle-btn"
            onClick={onAction}
            aria-label={actionLabel ?? `Open ${title}`}
            title={actionLabel ?? `Open ${title}`}
          >
            <ArrowUpRight size={14} />
          </button>
        )}
      </div>

      <div className="adm-gauge-wrap">
        <svg
          viewBox="0 0 260 192"
          style={{
            width: "100%",
            maxWidth: "288px",
            height: "auto",
            overflow: "visible",
          }}
          role="img"
          aria-label={`${title}: ${clamped} percent`}
        >
          <defs>
            <linearGradient
              id={`adm-gauge-grad-${uid}`}
              x1="0%"
              y1="100%"
              x2="100%"
              y2="0%"
            >
              <stop offset="0%" stopColor="var(--adm-accent-deep)" />
              <stop offset="55%" stopColor="var(--adm-accent)" />
              <stop offset="100%" stopColor="var(--adm-accent-end)" />
            </linearGradient>
            <filter
              id={`adm-gauge-glow-${uid}`}
              filterUnits="userSpaceOnUse"
              x="-30"
              y="-30"
              width="320"
              height="252"
            >
              <feDropShadow
                dx="0"
                dy="0"
                stdDeviation="4"
                floodColor="var(--adm-accent)"
                floodOpacity="0.48"
              />
            </filter>
          </defs>

          {/* Layer 1: Segmented dark track */}
          {Array.from({ length: TOTAL_SEGMENTS }).map((_, idx) => {
            const segStart = START_ANGLE - idx * step - GAP_DEG / 2;
            const segEnd = START_ANGLE - (idx + 1) * step + GAP_DEG / 2;
            const d = describeArc(CX, CY, RADIUS, segStart, segEnd);
            return (
              <path
                key={`track-${idx}`}
                d={d}
                fill="none"
                stroke="var(--adm-track)"
                strokeWidth={STROKE_WIDTH}
                strokeLinecap="butt"
              />
            );
          })}

          {/* Layer 2: Continuous glowing gradient fill arc */}
          {clamped > 0 && (
            <path
              d={describeArc(CX, CY, RADIUS, START_ANGLE, fillEndAngle)}
              fill="none"
              stroke={`url(#adm-gauge-grad-${uid})`}
              strokeWidth={STROKE_WIDTH + 0.6}
              strokeLinecap="butt"
              pathLength={100}
              filter={`url(#adm-gauge-glow-${uid})`}
              className="adm-gauge-fill-arc"
            />
          )}
        </svg>

        <div className="adm-gauge-center">
          <div className="adm-gauge-pct adm-mono">{clamped}%</div>
          <div className="adm-gauge-caption">{centerLabel}</div>
        </div>
      </div>

      <div className="adm-gauge-footer">
        {footerNote && (
          <div
            style={{
              fontSize: "11.5px",
              color: "var(--adm-muted)",
              textAlign: "center",
            }}
          >
            {footerNote}
          </div>
        )}

        <div className="adm-gauge-stats">
          {stats.slice(0, 3).map((stat) => (
            <div key={stat.label}>
              <div className="adm-gauge-stat-label">
                <span
                  className="adm-dot"
                  style={{ background: TONE_COLOR[stat.tone] }}
                />
                <span>{stat.label}</span>
              </div>
              <div className="adm-gauge-stat-val adm-mono">{stat.value}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
});
