"use client";

import React, { useState } from "react";
import Link from "next/link";
import { formatEtbAmount } from "@/lib/format";
import type { SuperAdminMetrics } from "../types";

interface TopPerformersCardProps {
  topSubcities: SuperAdminMetrics["supplyHealth"]["topSubcities"];
  topVenues?: SuperAdminMetrics["supplyHealth"]["topVenues"];
}

type PerformerMode = "subcities" | "venues";

const AVATAR_PALETTE = [
  { bg: "rgba(16, 185, 129, 0.2)", fg: "#065f46" },
  { bg: "rgba(245, 158, 11, 0.22)", fg: "#92400e" },
  { bg: "rgba(59, 130, 246, 0.2)", fg: "#1e40af" },
  { bg: "rgba(244, 63, 94, 0.18)", fg: "#9f1239" },
  { bg: "rgba(139, 92, 246, 0.2)", fg: "#5b21b6" },
];

function getInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : "?";
}

export const TopPerformersCard = React.memo(function TopPerformersCard({
  topSubcities,
  topVenues = [],
}: TopPerformersCardProps) {
  const [mode, setMode] = useState<PerformerMode>("subcities");
  const hasVenues = topVenues.length > 0;
  const activeMode: PerformerMode = mode === "venues" && hasVenues ? "venues" : "subcities";

  const rows =
    activeMode === "subcities"
      ? topSubcities.slice(0, 5).map((city) => ({
          key: city.area,
          name: city.area,
          subtitle: `${city.venuesCount} ${city.venuesCount === 1 ? "venue" : "venues"} · ${city.confirmedBookingsCount} confirmed`,
          value: city.confirmedGmvEtb,
          href: null as string | null,
        }))
      : topVenues.slice(0, 5).map((venue) => ({
          key: venue.venueId,
          name: venue.name,
          subtitle: `${venue.area} · ${venue.confirmedBookingsCount} confirmed`,
          value: venue.confirmedGmvEtb,
          href: `/manager/venue?venueId=${venue.venueId}`,
        }));

  const maxValue = rows.length > 0 ? Math.max(...rows.map((r) => r.value), 1) : 1;

  return (
    <div className="adm-panel adm-reveal" style={{ "--stagger": 8 } as React.CSSProperties}>
      <div className="adm-panel-head">
        <div>
          <h2 className="adm-panel-title">Top Performers</h2>
          <p className="adm-panel-sub">Ranked by confirmed booking value</p>
        </div>

        <div className="adm-toggle-group" role="tablist" aria-label="Performer view">
          <button
            type="button"
            role="tab"
            aria-selected={activeMode === "subcities"}
            className={`adm-toggle-btn ${activeMode === "subcities" ? "is-active" : ""}`}
            onClick={() => setMode("subcities")}
          >
            Sub-Cities
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeMode === "venues"}
            className={`adm-toggle-btn ${activeMode === "venues" ? "is-active" : ""}`}
            onClick={() => setMode("venues")}
            disabled={!hasVenues}
            title={hasVenues ? undefined : "No confirmed venue bookings yet"}
          >
            Top Venues
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="adm-empty-box" style={{ flex: 1, display: "grid", placeItems: "center" }}>
          No confirmed demand recorded yet.
        </div>
      ) : (
        <div key={activeMode} className="adm-ranked-list adm-swap-anim">
          {rows.map((row, idx) => {
            const swatch = AVATAR_PALETTE[idx % AVATAR_PALETTE.length];
            const barRatio = Math.max(0.04, Math.min(1, row.value / maxValue));
            const inner = (
              <>
                <span
                  className="adm-ranked-avatar"
                  style={{ background: swatch.bg, color: swatch.fg }}
                  aria-hidden="true"
                >
                  {getInitial(row.name)}
                </span>
                <div className="adm-ranked-meta">
                  <div className="adm-ranked-title-line">
                    <span className="adm-ranked-name">{row.name}</span>
                  </div>
                  <div className="adm-ranked-track">
                    <div
                      className="adm-ranked-fill"
                      style={{ transform: `scaleX(${barRatio.toFixed(4)})` }}
                    />
                  </div>
                  <span className="adm-ranked-sub">{row.subtitle}</span>
                </div>
                <span className="adm-ranked-val adm-mono">{formatEtbAmount(row.value)}</span>
              </>
            );

            if (row.href) {
              return (
                <Link key={row.key} href={row.href} className="adm-ranked-row">
                  {inner}
                </Link>
              );
            }

            return (
              <div key={row.key} className="adm-ranked-row">
                {inner}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});
