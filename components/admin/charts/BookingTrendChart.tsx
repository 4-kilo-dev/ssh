"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatEtbAmount } from "@/lib/format";
import type { BookingTrendBucket, BookingTrendData } from "../types";

interface BookingTrendChartProps {
  trend?: BookingTrendData;
  canViewValue: boolean;
}

type Granularity = "monthly" | "weekly";
type Metric = "value" | "count";

const DEFAULT_WIDTH = 760;
const HEIGHT = 232;
const PAD_TOP = 20;
const PAD_BOTTOM = 32;
const PAD_RIGHT = 16;
const PLOT_H = HEIGHT - PAD_TOP - PAD_BOTTOM;

function formatCompactAxis(value: number, metric: Metric): string {
  if (metric === "count") {
    return String(Math.round(value));
  }
  if (value === 0) return "0";
  if (value >= 1_000_000) {
    const m = value / 1_000_000;
    return `${m % 1 === 0 ? m.toFixed(0) : m.toFixed(1)}M`;
  }
  if (value >= 1_000) {
    const k = value / 1_000;
    return `${k % 1 === 0 ? k.toFixed(0) : k.toFixed(0)}k`;
  }
  return String(Math.round(value));
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  const tension = 0.24;
  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    let cp1x = p1.x + (p2.x - p0.x) * tension;
    let cp1y = p1.y + (p2.y - p0.y) * tension;
    let cp2x = p2.x - (p3.x - p1.x) * tension;
    let cp2y = p2.y - (p3.y - p1.y) * tension;

    const minY = Math.min(p1.y, p2.y);
    const maxY = Math.max(p1.y, p2.y);
    cp1y = Math.max(PAD_TOP, Math.min(PAD_TOP + PLOT_H, Math.min(maxY + 6, Math.max(minY - 6, cp1y))));
    cp2y = Math.max(PAD_TOP, Math.min(PAD_TOP + PLOT_H, Math.min(maxY + 6, Math.max(minY - 6, cp2y))));
    cp1x = Math.max(p1.x, Math.min(p2.x, cp1x));
    cp2x = Math.max(p1.x, Math.min(p2.x, cp2x));

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export const BookingTrendChart = React.memo(function BookingTrendChart({
  trend,
  canViewValue,
}: BookingTrendChartProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const [granularity, setGranularity] = useState<Granularity>("monthly");
  const [metric, setMetric] = useState<Metric>(canViewValue ? "value" : "count");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [chartWidth, setChartWidth] = useState<number>(DEFAULT_WIDTH);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const pathRef = useRef<SVGPathElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const resizeRafRef = useRef<number | null>(null);
  const hasAnimatedMountRef = useRef(false);
  const [pathLen, setPathLen] = useState<number>(0);
  const [drawn, setDrawn] = useState(true);

  const effectiveMetric: Metric = canViewValue ? metric : "count";
  const padLeft = effectiveMetric === "count" ? 34 : 46;
  const plotW = Math.max(180, chartWidth - padLeft - PAD_RIGHT);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.max(320, Math.round(el.clientWidth));
      setChartWidth((prev) => (prev === next ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (resizeRafRef.current !== null) cancelAnimationFrame(resizeRafRef.current);
      resizeRafRef.current = requestAnimationFrame(measure);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (resizeRafRef.current !== null) cancelAnimationFrame(resizeRafRef.current);
    };
  }, []);

  const buckets: BookingTrendBucket[] = useMemo(() => {
    if (!trend) return [];
    return granularity === "monthly" ? trend.monthly : trend.weekly;
  }, [trend, granularity]);

  const series = useMemo(() => {
    const vals = buckets.map((b) => (effectiveMetric === "value" ? b.confirmedValueEtb : b.bookingCount));
    const maxRaw = vals.length > 0 ? Math.max(...vals, 0) : 0;
    const niceMax =
      maxRaw === 0
        ? effectiveMetric === "value"
          ? 100_000
          : 4
        : effectiveMetric === "count"
        ? Math.max(4, Math.ceil(maxRaw / 4) * 4)
        : Math.ceil(maxRaw * 1.15 / 10_000) * 10_000;

    const points = buckets.map((bucket, idx) => {
      const value = effectiveMetric === "value" ? bucket.confirmedValueEtb : bucket.bookingCount;
      const x =
        buckets.length <= 1
          ? padLeft + plotW / 2
          : padLeft + (idx / (buckets.length - 1)) * plotW;
      const y = PAD_TOP + PLOT_H - (niceMax > 0 ? (value / niceMax) * PLOT_H : 0);
      return { x, y, value, bucket };
    });

    const linePath = buildSmoothPath(points);
    const baselineY = PAD_TOP + PLOT_H;
    const areaPath =
      points.length > 0
        ? `${linePath} L ${points[points.length - 1].x.toFixed(2)} ${baselineY} L ${points[0].x.toFixed(2)} ${baselineY} Z`
        : "";

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
      y: PAD_TOP + PLOT_H - t * PLOT_H,
      label: formatCompactAxis(niceMax * t, effectiveMetric),
    }));

    const total = vals.reduce((acc, v) => acc + v, 0);
    return { points, linePath, areaPath, yTicks, niceMax, total };
  }, [buckets, effectiveMetric, padLeft, plotW]);

  useEffect(() => {
    const el = pathRef.current;
    if (!el || typeof el.getTotalLength !== "function") return;
    if (hasAnimatedMountRef.current) {
      // Keep SVG path alive without resetting strokeDashoffset on pill toggles
      setPathLen(0);
      setDrawn(true);
      return;
    }
    hasAnimatedMountRef.current = true;
    const length = el.getTotalLength();
    setPathLen(length);
    setDrawn(false);
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => setDrawn(true));
    });
    return () => cancelAnimationFrame(frame);
  }, [series.linePath]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const activePoint = hoverIdx !== null && series.points[hoverIdx] ? series.points[hoverIdx] : null;
  const xLabelStride = granularity === "weekly" ? 2 : 1;

  const handlePointerMove = (e: React.MouseEvent<SVGRectElement>) => {
    if (series.points.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const clamped = Math.max(0, Math.min(1, relX));
    const idx = Math.round(clamped * (series.points.length - 1));
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      setHoverIdx((prev) => (prev === idx ? prev : idx));
    });
  };

  return (
    <div className="adm-panel adm-reveal" style={{ "--stagger": 4 } as React.CSSProperties}>
      <div className="adm-panel-head">
        <div>
          <h2 className="adm-panel-title">
            {canViewValue ? "Booking & Value Trend" : "Booking Activity Trend"}
          </h2>
          <p className="adm-panel-sub">
            {effectiveMetric === "value"
              ? `Confirmed booking value over the last ${granularity === "monthly" ? "6 months" : "12 weeks"}`
              : `Total bookings created over the last ${granularity === "monthly" ? "6 months" : "12 weeks"}`}
            {buckets.length > 0 && (
              <>
                {" · "}
                <strong className="adm-mono" style={{ color: "var(--adm-text)" }}>
                  {effectiveMetric === "value"
                    ? formatEtbAmount(series.total)
                    : `${series.total} ${series.total === 1 ? "booking" : "bookings"}`}
                </strong>
              </>
            )}
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          {canViewValue && (
            <div className="adm-toggle-group" role="tablist" aria-label="Trend metric">
              <button
                type="button"
                role="tab"
                aria-selected={effectiveMetric === "value"}
                className={`adm-toggle-btn ${effectiveMetric === "value" ? "is-active" : ""}`}
                onClick={() => {
                  setMetric("value");
                  setHoverIdx(null);
                }}
              >
                Booking Value
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveMetric === "count"}
                className={`adm-toggle-btn ${effectiveMetric === "count" ? "is-active" : ""}`}
                onClick={() => {
                  setMetric("count");
                  setHoverIdx(null);
                }}
              >
                Bookings
              </button>
            </div>
          )}

          <div className="adm-toggle-group" role="tablist" aria-label="Trend period">
            <button
              type="button"
              role="tab"
              aria-selected={granularity === "monthly"}
              className={`adm-toggle-btn ${granularity === "monthly" ? "is-active" : ""}`}
              onClick={() => {
                setGranularity("monthly");
                setHoverIdx(null);
              }}
            >
              Monthly (6m)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={granularity === "weekly"}
              className={`adm-toggle-btn ${granularity === "weekly" ? "is-active" : ""}`}
              onClick={() => {
                setGranularity("weekly");
                setHoverIdx(null);
              }}
            >
              Weekly (12w)
            </button>
          </div>
        </div>
      </div>

      <div ref={wrapRef} className="adm-chart-wrap" onMouseLeave={() => setHoverIdx(null)}>
        {buckets.length === 0 ? (
          <div className="adm-empty-box" style={{ padding: "2.4rem 1rem" }}>
            Booking trend data will appear once bookings are recorded.
          </div>
        ) : (
          <>
            <svg
              viewBox={`0 0 ${chartWidth} ${HEIGHT}`}
              width={chartWidth}
              height={HEIGHT}
              className="adm-chart-svg"
              role="img"
              aria-label={canViewValue ? "Booking value trend chart" : "Booking count trend chart"}
            >
              <defs>
                <linearGradient id={`adm-area-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--adm-accent)" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="var(--adm-accent)" stopOpacity="0.01" />
                </linearGradient>
                <filter id={`adm-line-glow-${uid}`} x="-10%" y="-25%" width="120%" height="150%">
                  <feDropShadow
                    dx="0"
                    dy="3"
                    stdDeviation="4.5"
                    floodColor="var(--adm-accent)"
                    floodOpacity="0.34"
                  />
                </filter>
              </defs>

              {/* Dashed Horizontal Gridlines */}
              {series.yTicks.map((tick, idx) => (
                <g key={idx}>
                  <line
                    x1={padLeft}
                    x2={chartWidth - PAD_RIGHT}
                    y1={tick.y}
                    y2={tick.y}
                    className="adm-gridline"
                  />
                  <text
                    x={padLeft - 10}
                    y={tick.y + 4}
                    textAnchor="end"
                    className="adm-axis-label"
                  >
                    {tick.label}
                  </text>
                </g>
              ))}

              {/* Gradient Area — kept mounted across pill toggles */}
              <path
                d={series.areaPath}
                fill={`url(#adm-area-grad-${uid})`}
                className="adm-trend-area"
              />

              {/* Smooth Curve */}
              <path
                ref={pathRef}
                d={series.linePath}
                className="adm-trend-line"
                filter={`url(#adm-line-glow-${uid})`}
                style={
                  pathLen > 0
                    ? {
                        strokeDasharray: pathLen,
                        strokeDashoffset: drawn ? 0 : pathLen,
                      }
                    : undefined
                }
              />

              {/* X-Axis Labels */}
              {series.points.map((pt, idx) =>
                idx % xLabelStride === 0 || idx === series.points.length - 1 ? (
                  <text
                    key={pt.bucket.key}
                    x={pt.x}
                    y={HEIGHT - 8}
                    textAnchor="middle"
                    className="adm-axis-label"
                    style={{
                      fill: hoverIdx === idx ? "var(--adm-text)" : undefined,
                      fontWeight: hoverIdx === idx ? 700 : 400,
                      transition: "fill 160ms ease",
                    }}
                  >
                    {pt.bucket.label}
                  </text>
                ) : null
              )}

              {/* Hover Crosshair & Active Point Halo */}
              {activePoint && (
                <g style={{ pointerEvents: "none" }}>
                  <line
                    x1={0}
                    x2={0}
                    y1={PAD_TOP}
                    y2={PAD_TOP + PLOT_H}
                    className="adm-crosshair"
                    style={{ transform: `translateX(${activePoint.x}px)` }}
                  />
                  <circle cx={activePoint.x} cy={activePoint.y} r={12} className="adm-dot-halo" />
                  <circle cx={activePoint.x} cy={activePoint.y} r={4.5} className="adm-dot-active" />
                </g>
              )}

              {/* Interactive Hover Capture Area */}
              <rect
                x={padLeft}
                y={PAD_TOP}
                width={plotW}
                height={PLOT_H + 16}
                fill="transparent"
                style={{ cursor: "crosshair" }}
                onMouseMove={handlePointerMove}
                onMouseLeave={() => setHoverIdx(null)}
              />
            </svg>

            {/* Magnetic Floating Tooltip */}
            {activePoint && (
              <div
                className="adm-tooltip"
                style={{
                  left: `${Math.min(88, Math.max(12, (activePoint.x / chartWidth) * 100))}%`,
                  top: `${Math.max(6, (activePoint.y / HEIGHT) * 100 - 12)}%`,
                  transform:
                    activePoint.x > chartWidth * 0.65
                      ? "translate(-94%, -100%)"
                      : activePoint.x < chartWidth * 0.25
                      ? "translate(-6%, -100%)"
                      : "translate(-50%, -100%)",
                }}
              >
                <div className="adm-tooltip-title">{activePoint.bucket.fullLabel}</div>
                {canViewValue && (
                  <div className="adm-tooltip-row">
                    <span>Confirmed value</span>
                    <span className="adm-tooltip-val adm-mono">
                      {formatEtbAmount(activePoint.bucket.confirmedValueEtb)}
                    </span>
                  </div>
                )}
                <div className="adm-tooltip-row">
                  <span>Total bookings</span>
                  <span className="adm-tooltip-val adm-mono">{activePoint.bucket.bookingCount}</span>
                </div>
                <div className="adm-tooltip-row">
                  <span>Confirmed</span>
                  <span className="adm-tooltip-val adm-mono">{activePoint.bucket.confirmedCount}</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
});
