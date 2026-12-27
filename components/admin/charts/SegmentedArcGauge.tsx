"use client";

import React, { useEffect, useId, useRef, useState } from "react";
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
const START_ANGLE = 205;
const END_ANGLE = -25;
const CX = 110;
const CY = 104;
const RADIUS = 78;
const STROKE_WIDTH = 18;
const GAP_DEG = 2.6;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy - r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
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
  const targetLitCount = Math.round((clamped / 100) * TOTAL_SEGMENTS);
  const hasMountedRef = useRef(false);
  const [mounted, setMounted] = useState(true);

  useEffect(() => {
    if (hasMountedRef.current) return;
    hasMountedRef.current = true;
    setMounted(false);
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => setMounted(true));
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const totalSpan = START_ANGLE - END_ANGLE; // 230 deg
  const step = totalSpan / TOTAL_SEGMENTS;

  return (
    <div className="adm-panel adm-reveal" style={{ "--stagger": 5 } as React.CSSProperties}>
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
          viewBox="0 0 220 156"
          style={{ width: "100%", maxWidth: "248px", height: "auto", overflow: "visible" }}
          role="img"
          aria-label={`${title}: ${clamped} percent`}
        >
          <defs>
            <filter id={`adm-gauge-glow-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow
                dx="0"
                dy="0"
                stdDeviation="3"
                floodColor="var(--adm-accent)"
                floodOpacity="0.4"
              />
            </filter>
          </defs>
          {Array.from({ length: TOTAL_SEGMENTS }).map((_, idx) => {
            const segStart = START_ANGLE - idx * step - GAP_DEG / 2;
            const segEnd = START_ANGLE - (idx + 1) * step + GAP_DEG / 2;
            const isLit = idx < targetLitCount;
            const d = describeArc(CX, CY, RADIUS, segStart, segEnd);
            return (
              <path
                key={idx}
                d={d}
                fill="none"
                stroke={isLit && mounted ? "var(--adm-accent)" : "var(--adm-track)"}
                strokeWidth={STROKE_WIDTH}
                strokeLinecap="butt"
                filter={isLit && mounted ? `url(#adm-gauge-glow-${uid})` : undefined}
                className="adm-gauge-seg"
                style={{ "--seg-i": idx } as React.CSSProperties}
              />
            );
          })}
        </svg>

        <div className="adm-gauge-center">
          <div className="adm-gauge-pct adm-mono">{clamped}%</div>
          <div className="adm-gauge-caption">{centerLabel}</div>
        </div>
      </div>

      {footerNote && (
        <div style={{ fontSize: "11.5px", color: "var(--adm-muted)", textAlign: "center", marginTop: "-6px" }}>
          {footerNote}
        </div>
      )}

      <div className="adm-gauge-stats">
        {stats.slice(0, 3).map((stat) => (
          <div key={stat.label}>
            <div className="adm-gauge-stat-label">
              <span className="adm-dot" style={{ background: TONE_COLOR[stat.tone] }} />
              <span>{stat.label}</span>
            </div>
            <div className="adm-gauge-stat-val adm-mono">{stat.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
});
