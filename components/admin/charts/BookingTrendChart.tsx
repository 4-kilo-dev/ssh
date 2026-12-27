"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatEtbAmount } from "@/lib/format";
import type { BookingTrendBucket, BookingTrendData } from "../types";

interface BookingTrendChartProps {
  trend?: BookingTrendData;
  canViewValue: boolean;
  title?: string;
  valueLabel?: string;
  countLabel?: string;
  entitySingular?: string;
  entityPlural?: string;
  confirmedLabel?: string;
}

type AllGranularity = "allMonthly" | "yearly" | "last6m" | "last12w";
type YearGranularity = "monthly" | "weekly";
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
  const tension = points.length > 24 ? 0.16 : 0.24;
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

function computeVisibleLabelIndices(
  points: Array<{ x: number }>,
  minGapPx: number
): Set<number> {
  const visible = new Set<number>();
  if (points.length === 0) return visible;
  visible.add(0);
  let lastX = points[0].x;
  for (let i = 1; i < points.length - 1; i += 1) {
    if (points[i].x - lastX >= minGapPx) {
      visible.add(i);
      lastX = points[i].x;
    }
  }
  if (points.length > 1) {
    const lastIdx = points.length - 1;
    if (points[lastIdx].x - lastX >= 38) {
      visible.add(lastIdx);
    }
  }
  return visible;
}

function computeYoyPct(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export const BookingTrendChart = React.memo(function BookingTrendChart({
  trend,
  canViewValue,
  title,
  valueLabel = "Booking Value",
  countLabel = "Bookings",
  entitySingular = "booking",
  entityPlural = "bookings",
  confirmedLabel = "Confirmed",
}: BookingTrendChartProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");

  const availableYears = useMemo(() => trend?.availableYears ?? [], [trend]);
  const yearlyBuckets = useMemo(() => trend?.yearly ?? [], [trend]);
  const hasMultiYear =
    availableYears.length > 0 && yearlyBuckets.length > 0 && Boolean(trend?.byYear);
  const hasMultipleYears = availableYears.length > 1;

  const [selectedYear, setSelectedYear] = useState<"all" | number>("all");
  const [allGranularity, setAllGranularity] = useState<AllGranularity>(() =>
    hasMultipleYears ? "allMonthly" : "last6m"
  );
  const [yearGranularity, setYearGranularity] = useState<YearGranularity>("monthly");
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
  const padLeft = effectiveMetric === "count" ? 36 : 48;
  const plotW = Math.max(180, chartWidth - padLeft - PAD_RIGHT);

  // If data upgrades from empty/single-year to multi-year after async fetch, upgrade default once cleanly
  const effectiveAllGranularity: AllGranularity = useMemo(() => {
    if (!hasMultiYear) {
      return allGranularity === "last12w" ? "last12w" : "last6m";
    }
    return allGranularity;
  }, [hasMultiYear, allGranularity]);

  // Ensure selectedYear still exists in availableYears
  const effectiveYear: "all" | number =
    selectedYear !== "all" && trend?.byYear?.[String(selectedYear)] ? selectedYear : "all";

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

  const activeYearSeries =
    effectiveYear !== "all" ? trend?.byYear?.[String(effectiveYear)] ?? null : null;

  const buckets: BookingTrendBucket[] = useMemo(() => {
    if (!trend) return [];
    if (effectiveYear !== "all" && activeYearSeries) {
      return yearGranularity === "weekly" ? activeYearSeries.weekly : activeYearSeries.monthly;
    }
    if (hasMultiYear) {
      if (effectiveAllGranularity === "allMonthly") {
        return trend.allYearsMonthly && trend.allYearsMonthly.length > 0
          ? trend.allYearsMonthly
          : trend.monthly;
      }
      if (effectiveAllGranularity === "yearly") {
        return trend.yearly ?? trend.monthly;
      }
      if (effectiveAllGranularity === "last12w") {
        return trend.weekly;
      }
      return trend.monthly;
    }
    return effectiveAllGranularity === "last12w" ? trend.weekly : trend.monthly;
  }, [trend, effectiveYear, activeYearSeries, yearGranularity, hasMultiYear, effectiveAllGranularity]);

  const isYearlyDotsView = effectiveYear === "all" && effectiveAllGranularity === "yearly" && hasMultiYear;

  const series = useMemo(() => {
    const vals = buckets.map((b) =>
      effectiveMetric === "value" ? b.confirmedValueEtb : b.bookingCount
    );
    const maxRaw = vals.length > 0 ? Math.max(...vals, 0) : 0;
    const niceMax =
      maxRaw === 0
        ? effectiveMetric === "value"
          ? 100_000
          : 4
        : effectiveMetric === "count"
        ? Math.max(4, Math.ceil(maxRaw / 4) * 4)
        : Math.ceil((maxRaw * 1.15) / 10_000) * 10_000;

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

  // Compute YoY delta when viewing a specific year that has a prior year
  const activeYoyPct = useMemo(() => {
    if (effectiveYear === "all" || !trend?.byYear) return null;
    const cur = trend.byYear[String(effectiveYear)];
    const prev = trend.byYear[String(effectiveYear - 1)];
    if (!cur || !prev) return null;
    return effectiveMetric === "value"
      ? computeYoyPct(cur.confirmedValueEtb, prev.confirmedValueEtb)
      : computeYoyPct(cur.totalBookings, prev.totalBookings);
  }, [effectiveYear, trend, effectiveMetric]);

  const visibleLabelIndices = useMemo(
    () => computeVisibleLabelIndices(series.points, effectiveYear !== "all" && yearGranularity === "weekly" ? 48 : 54),
    [series.points, effectiveYear, yearGranularity]
  );

  useEffect(() => {
    const el = pathRef.current;
    if (!el || typeof el.getTotalLength !== "function") return;
    if (hasAnimatedMountRef.current) {
      setPathLen(0);
      setDrawn(true);
      return;
    }
    const length = el.getTotalLength();
    setPathLen(length);
    setDrawn(false);
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        hasAnimatedMountRef.current = true;
        setDrawn(true);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [series.linePath]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleSelectYear = (next: "all" | number) => {
    if (next === "all") {
      setSelectedYear("all");
      if (hasMultiYear && allGranularity !== "last6m" && allGranularity !== "last12w" && allGranularity !== "yearly") {
        setAllGranularity("allMonthly");
      }
      setHoverIdx(null);
      return;
    }
    // Preserve weekly intent across year switches so comparing 2024 vs 2025 vs 2026 week-by-week is 1 click
    if (effectiveYear === "all" && effectiveAllGranularity === "last12w") {
      setYearGranularity("weekly");
    } else if (effectiveYear === "all" && effectiveAllGranularity !== "last12w") {
      setYearGranularity("monthly");
    }
    setSelectedYear(next);
    setHoverIdx(null);
  };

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

  const handleChartClick = () => {
    if (!isYearlyDotsView || hoverIdx === null) return;
    const pt = series.points[hoverIdx];
    const yr = Number(pt?.bucket.key);
    if (Number.isFinite(yr) && trend?.byYear?.[String(yr)]) {
      handleSelectYear(yr);
    }
  };

  const activePoint = hoverIdx !== null && series.points[hoverIdx] ? series.points[hoverIdx] : null;
  const resolvedTitle =
    title ?? (canViewValue ? "Booking & Value Trend" : "Booking Activity Trend");

  const scopeDescription = (() => {
    if (effectiveYear !== "all") {
      return yearGranularity === "weekly"
        ? `Week-by-week across ${effectiveYear}`
        : `Month-by-month across ${effectiveYear}`;
    }
    if (!hasMultiYear) {
      return `over the last ${effectiveAllGranularity === "last12w" ? "12 weeks" : "6 months"}`;
    }
    if (effectiveAllGranularity === "yearly") {
      const first = yearlyBuckets[0]?.label;
      const last = yearlyBuckets[yearlyBuckets.length - 1]?.label;
      return first && last && first !== last
        ? `Year-over-year totals (${first} – ${last})`
        : "Year-over-year totals";
    }
    if (effectiveAllGranularity === "allMonthly") {
      const first = yearlyBuckets[0]?.label;
      const last = yearlyBuckets[yearlyBuckets.length - 1]?.label;
      return first && last && first !== last
        ? `Monthly trajectory (${first} – ${last})`
        : `Monthly trajectory across ${first ?? "all years"}`;
    }
    return `over the last ${effectiveAllGranularity === "last12w" ? "12 weeks" : "6 months"}`;
  })();

  const yearMonthlyLen = activeYearSeries?.monthly.length ?? 12;
  const yearWeeklyLen = activeYearSeries?.weekly.length ?? 52;

  return (
    <div className="adm-panel adm-reveal" style={{ "--stagger": 4 } as React.CSSProperties}>
      <div className="adm-panel-head">
        <div>
          <h2 className="adm-panel-title">{resolvedTitle}</h2>
          <p className="adm-panel-sub">
            {effectiveMetric === "value"
              ? `${confirmedLabel} ${valueLabel.toLowerCase()} ${scopeDescription}`
              : `Total ${entityPlural} ${scopeDescription}`}
            {buckets.length > 0 && (
              <>
                {" · "}
                <strong className="adm-mono" style={{ color: "var(--adm-text)" }}>
                  {effectiveMetric === "value"
                    ? formatEtbAmount(series.total)
                    : `${series.total} ${series.total === 1 ? entitySingular : entityPlural}`}
                </strong>
              </>
            )}
            {activeYoyPct !== null && (
              <>
                {" "}
                <span
                  className={`adm-pill adm-mono ${
                    activeYoyPct >= 0 ? "adm-pill-success" : "adm-pill-danger"
                  }`}
                  style={{ marginLeft: "4px", verticalAlign: "middle" }}
                >
                  {activeYoyPct >= 0 ? "+" : ""}
                  {activeYoyPct}% vs {Number(effectiveYear) - 1}
                </span>
              </>
            )}
          </p>
        </div>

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
              {valueLabel}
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
              {countLabel}
            </button>
          </div>
        )}
      </div>

      {/* Year scope & granularity toolbar */}
      <div className="adm-trend-toolbar">
        {hasMultiYear ? (
          <div className="adm-toggle-group adm-mono" role="tablist" aria-label="Year filter">
            <button
              type="button"
              role="tab"
              aria-selected={effectiveYear === "all"}
              className={`adm-toggle-btn ${effectiveYear === "all" ? "is-active" : ""}`}
              onClick={() => handleSelectYear("all")}
            >
              All Years
            </button>
            {availableYears.map((yr) => (
              <button
                key={yr}
                type="button"
                role="tab"
                aria-selected={effectiveYear === yr}
                className={`adm-toggle-btn ${effectiveYear === yr ? "is-active" : ""}`}
                onClick={() => handleSelectYear(yr)}
              >
                {yr}
              </button>
            ))}
          </div>
        ) : (
          <span />
        )}

        {effectiveYear === "all" ? (
          <div className="adm-toggle-group" role="tablist" aria-label="Trend period">
            {hasMultiYear ? (
              <>
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveAllGranularity === "allMonthly"}
                  className={`adm-toggle-btn ${effectiveAllGranularity === "allMonthly" ? "is-active" : ""}`}
                  onClick={() => {
                    setAllGranularity("allMonthly");
                    setHoverIdx(null);
                  }}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveAllGranularity === "yearly"}
                  className={`adm-toggle-btn ${effectiveAllGranularity === "yearly" ? "is-active" : ""}`}
                  onClick={() => {
                    setAllGranularity("yearly");
                    setHoverIdx(null);
                  }}
                >
                  Yearly
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveAllGranularity === "last6m"}
                  className={`adm-toggle-btn ${effectiveAllGranularity === "last6m" ? "is-active" : ""}`}
                  onClick={() => {
                    setAllGranularity("last6m");
                    setHoverIdx(null);
                  }}
                >
                  Last 6m
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveAllGranularity === "last12w"}
                  className={`adm-toggle-btn ${effectiveAllGranularity === "last12w" ? "is-active" : ""}`}
                  onClick={() => {
                    setAllGranularity("last12w");
                    setHoverIdx(null);
                  }}
                >
                  Last 12w
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveAllGranularity === "last6m"}
                  className={`adm-toggle-btn ${effectiveAllGranularity === "last6m" ? "is-active" : ""}`}
                  onClick={() => {
                    setAllGranularity("last6m");
                    setHoverIdx(null);
                  }}
                >
                  Monthly (6m)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveAllGranularity === "last12w"}
                  className={`adm-toggle-btn ${effectiveAllGranularity === "last12w" ? "is-active" : ""}`}
                  onClick={() => {
                    setAllGranularity("last12w");
                    setHoverIdx(null);
                  }}
                >
                  Weekly (12w)
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="adm-toggle-group" role="tablist" aria-label="Year granularity">
            <button
              type="button"
              role="tab"
              aria-selected={yearGranularity === "monthly"}
              className={`adm-toggle-btn ${yearGranularity === "monthly" ? "is-active" : ""}`}
              onClick={() => {
                setYearGranularity("monthly");
                setHoverIdx(null);
              }}
            >
              Monthly ({yearMonthlyLen}m)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={yearGranularity === "weekly"}
              className={`adm-toggle-btn ${yearGranularity === "weekly" ? "is-active" : ""}`}
              onClick={() => {
                setYearGranularity("weekly");
                setHoverIdx(null);
              }}
            >
              Weekly ({yearWeeklyLen}w)
            </button>
          </div>
        )}
      </div>

      <div ref={wrapRef} className="adm-chart-wrap" onMouseLeave={() => setHoverIdx(null)}>
        {buckets.length === 0 ? (
          <div className="adm-empty-box" style={{ padding: "2.4rem 1rem" }}>
            Trend data will appear once {entityPlural} are recorded.
          </div>
        ) : (
          <>
            <svg
              viewBox={`0 0 ${chartWidth} ${HEIGHT}`}
              width={chartWidth}
              height={HEIGHT}
              className="adm-chart-svg"
              role="img"
              aria-label={canViewValue ? `${resolvedTitle} value chart` : `${resolvedTitle} count chart`}
            >
              <defs>
                <linearGradient id={`adm-area-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--adm-accent)" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="var(--adm-accent)" stopOpacity="0.01" />
                </linearGradient>
                <filter
                  id={`adm-line-glow-${uid}`}
                  filterUnits="userSpaceOnUse"
                  x="0"
                  y="0"
                  width={chartWidth}
                  height={HEIGHT}
                >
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

              {/* Milestone dots in Yearly view */}
              {isYearlyDotsView &&
                series.points.length <= 5 &&
                series.points.map((pt, idx) => (
                  <circle
                    key={`dot-${pt.bucket.key}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={hoverIdx === idx ? 5.5 : 4}
                    className="adm-dot-active"
                    style={{
                      opacity: hoverIdx === idx ? 1 : 0.85,
                      transition: "r 160ms ease, opacity 160ms ease",
                    }}
                  />
                ))}

              {/* X-Axis Labels (non-overlapping) */}
              {series.points.map((pt, idx) =>
                visibleLabelIndices.has(idx) ? (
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
                style={{ cursor: isYearlyDotsView ? "pointer" : "crosshair" }}
                onMouseMove={handlePointerMove}
                onMouseLeave={() => setHoverIdx(null)}
                onClick={handleChartClick}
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
                    <span>{confirmedLabel} value</span>
                    <span className="adm-tooltip-val adm-mono">
                      {formatEtbAmount(activePoint.bucket.confirmedValueEtb)}
                    </span>
                  </div>
                )}
                <div className="adm-tooltip-row">
                  <span>Total {entityPlural}</span>
                  <span className="adm-tooltip-val adm-mono">{activePoint.bucket.bookingCount}</span>
                </div>
                <div className="adm-tooltip-row">
                  <span>{confirmedLabel}</span>
                  <span className="adm-tooltip-val adm-mono">{activePoint.bucket.confirmedCount}</span>
                </div>
                {isYearlyDotsView && (
                  <div className="adm-tooltip-hint">Click to inspect {activePoint.bucket.label}</div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Clickable Yearly Comparison Strip */}
      {yearlyBuckets.length >= 2 && (
        <div className="adm-year-strip" role="group" aria-label="Yearly breakdown">
          {yearlyBuckets.map((yb, idx) => {
            const yrNum = Number(yb.key);
            const prev = idx > 0 ? yearlyBuckets[idx - 1] : null;
            const yoy = prev
              ? effectiveMetric === "value"
                ? computeYoyPct(yb.confirmedValueEtb, prev.confirmedValueEtb)
                : computeYoyPct(yb.bookingCount, prev.bookingCount)
              : null;
            const isSelected = effectiveYear === yrNum;
            return (
              <button
                key={yb.key}
                type="button"
                aria-pressed={isSelected}
                className={`adm-year-chip ${isSelected ? "is-active" : ""}`}
                onClick={() => handleSelectYear(isSelected ? "all" : yrNum)}
              >
                <div className="adm-year-chip-top">
                  <span className="adm-year-chip-label adm-mono">{yb.label}</span>
                  {yoy !== null && (
                    <span
                      className={`adm-pill adm-mono ${
                        yoy >= 0 ? "adm-pill-success" : "adm-pill-danger"
                      }`}
                    >
                      {yoy >= 0 ? "+" : ""}
                      {yoy}%
                    </span>
                  )}
                </div>
                <div className="adm-year-chip-val adm-mono">
                  {effectiveMetric === "value"
                    ? formatEtbAmount(yb.confirmedValueEtb)
                    : `${yb.bookingCount} ${yb.bookingCount === 1 ? entitySingular : entityPlural}`}
                </div>
                <div className="adm-year-chip-sub">
                  {effectiveMetric === "value"
                    ? `${yb.bookingCount} ${yb.bookingCount === 1 ? entitySingular : entityPlural} · ${yb.confirmedCount} confirmed`
                    : `${yb.confirmedCount} confirmed`}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});
