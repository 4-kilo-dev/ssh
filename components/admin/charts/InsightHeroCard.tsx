"use client";

import React from "react";
import { Sparkles, AlertTriangle } from "lucide-react";
import { formatEtbAmount } from "@/lib/format";
import type { OpsMetrics, OverviewData, SuperAdminMetrics, TabKey } from "../types";

interface InsightHeroCardProps {
  overview: OverviewData | null;
  superAdminMetrics: SuperAdminMetrics;
  opsMetrics: OpsMetrics | null;
  switchTab: (tab: TabKey) => void;
}

export const InsightHeroCard = React.memo(function InsightHeroCard({
  overview,
  superAdminMetrics,
  opsMetrics,
  switchTab,
}: InsightHeroCardProps) {
  const escalated = opsMetrics?.queues.escalatedPaymentsCount ?? 0;
  const delisted = opsMetrics?.queues.delistedPartnersCount ?? 0;
  const staleTickets = opsMetrics?.supportSla.staleOpenTickets24hCount ?? 0;
  const totalVenues = overview?.venuesCount ?? 0;
  const verifiedVenues = superAdminMetrics.supplyHealth.verifiedVenuesCount;

  const isAlert = escalated > 0 || delisted > 0 || staleTickets > 0;

  const topCity = superAdminMetrics.supplyHealth.topSubcities[0];
  const topCityShare =
    topCity && superAdminMetrics.gmvConfirmedEtb > 0
      ? Math.round((topCity.confirmedGmvEtb / superAdminMetrics.gmvConfirmedEtb) * 100)
      : 0;

  const verificationRatio = totalVenues > 0 ? verifiedVenues / totalVenues : 0;
  const pipCount = isAlert
    ? Math.max(2, 10 - Math.min(8, escalated + delisted + staleTickets))
    : Math.max(1, Math.min(10, Math.round(verificationRatio * 10)));

  return (
    <div
      className={`adm-insight-card adm-reveal ${isAlert ? "is-alert" : ""}`}
      style={{ "--stagger": 6 } as React.CSSProperties}
    >
      <div className="adm-insight-top">
        <span className="adm-insight-chip">
          {isAlert ? <AlertTriangle size={13} /> : <Sparkles size={13} />}
          <span>{isAlert ? "Priority Alert" : "Live Insight"}</span>
        </span>

        {isAlert && (
          <button
            type="button"
            className="adm-insight-action"
            onClick={() => switchTab(escalated > 0 || delisted > 0 ? "settlements" : "tickets")}
          >
            Review →
          </button>
        )}
      </div>

      {isAlert ? (
        <p className="adm-insight-copy">
          {escalated > 0 ? (
            <>
              <span className="adm-insight-stat">{escalated}</span>{" "}
              {escalated === 1 ? "payment escalation" : "payment escalations"}
            </>
          ) : null}
          {escalated > 0 && delisted > 0 ? " and " : ""}
          {delisted > 0 ? (
            <>
              <span className="adm-insight-stat">{delisted}</span>{" "}
              {delisted === 1 ? "delisted partner" : "delisted partners"}
            </>
          ) : null}
          {(escalated > 0 || delisted > 0) && staleTickets > 0 ? " plus " : ""}
          {staleTickets > 0 ? (
            <>
              <span className="adm-insight-stat">{staleTickets}</span>{" "}
              {staleTickets === 1 ? "ticket" : "tickets"} waiting over 24 hours
            </>
          ) : null}{" "}
          need attention today.
        </p>
      ) : topCity && topCityShare > 0 ? (
        <p className="adm-insight-copy">
          {topCity.area} generated <span className="adm-insight-stat">{topCityShare}%</span> of
          confirmed booking value, with{" "}
          <span className="adm-insight-stat">
            {verifiedVenues} of {totalVenues}
          </span>{" "}
          partner venues verified.
        </p>
      ) : (
        <p className="adm-insight-copy">
          <span className="adm-insight-stat">{superAdminMetrics.funnel.confirmationRatePct}%</span>{" "}
          of bookings confirmed across{" "}
          <span className="adm-insight-stat">
            {verifiedVenues} of {totalVenues}
          </span>{" "}
          verified partner venues.
        </p>
      )}

      <div className="adm-insight-foot">
        <div className="adm-insight-sub adm-mono">
          {isAlert
            ? `Open flags: ${opsMetrics?.queues.openModerationFlagsCount ?? 0} · Low credit: ${
                opsMetrics?.queues.lowCreditPartnersCount ?? 0
              }`
            : `Average booking: ${formatEtbAmount(superAdminMetrics.averageBookingValueEtb)} · ${superAdminMetrics.funnel.averageGuestCount} avg guests`}
        </div>
        <div
          className="adm-insight-pips"
          aria-label={isAlert ? "Operational health indicator" : "Venue verification progress"}
        >
          {Array.from({ length: 10 }).map((_, idx) => (
            <span
              key={idx}
              className={`adm-pip ${idx < pipCount ? "is-on" : ""}`}
              style={{ "--pip-i": idx } as React.CSSProperties}
            />
          ))}
        </div>
      </div>
    </div>
  );
});
