"use client";

import React from "react";
import {
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  DoorOpen,
  Lock,
  MessageSquare,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { InquiryItem, ManagerTabKey, VenueKpisData } from "./types";
import { venueRequestStage } from "@/lib/venue-request-stage";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { useSession } from "@/components/SessionProvider";
import { BookingTrendChart } from "@/components/admin/charts/BookingTrendChart";

const subscriptionLabels: Record<string, string> = {
  onboarding_grace: "Onboarding grace period", active: "Active", past_due: "Payment overdue", suspended: "Suspended",
};

interface ManagerKpiDashboardProps {
  kpis: VenueKpisData | null;
  loading: boolean;
  onSelectTab: (tab: ManagerTabKey) => void;
  activeTab: ManagerTabKey;
  inquiries: InquiryItem[];
  onOpenInquiry: (inquiry: InquiryItem) => void;
}

export function ManagerKpiDashboard({ kpis, loading, onSelectTab, activeTab, inquiries, onOpenInquiry }: ManagerKpiDashboardProps) {
  const { account } = useSession();
  if (loading && !kpis) {
    return <LoadingSkeleton label="Loading venue KPIs and operational telemetry…" rows={4} compact />;
  }

  if (!kpis) return null;

  const { financials, capacity, funnel, readiness, canViewFinancials } = kpis;

  const mapMissingToTab = (item: string): ManagerTabKey => {
    const low = item.toLowerCase();
    if (low.includes("photo")) return "photos";
    if (low.includes("hall")) return "halls";
    if (low.includes("package")) return "packages";
    return "overview";
  };

  return (
    <div className="kpi-band-stack">
      <p className="small-note">Signed-in role · {account?.role?.replaceAll("_", " ") || "Unknown"} · Venue context · {kpis.memberRole} · Financial totals {canViewFinancials ? "visible" : "restricted"}</p>
      <p className="small-note">Publication status · {readiness.listingStatus?.replaceAll("_", " ") || "Unknown"} · {readiness.verified ? "Verified" : "Verification pending"}</p>
      {/* Band 1: Financials & Settlements (Hidden for receptionists) */}
      {canViewFinancials && financials && (activeTab === "settlements" || activeTab === "all") ? (
        <div>
          <div className="kpi-band-header" style={{ marginBottom: "10px" }}>
            <h2 className="kpi-band-title">
              <DollarSign size={14} style={{ color: "var(--teal)" }} />
              Financials &amp; Settlements
            </h2>
            <button
              type="button"
              onClick={() => onSelectTab("settlements")}
              className="text-link"
              style={{ border: 0, background: "transparent", cursor: "pointer", fontSize: "12px" }}
            >
              Open Payouts &amp; Bank Accounts &rarr;
            </button>
          </div>
          <div className="kpi-grid-4">
            <div className="kpi-metric-card accent-teal">
              <div className="kpi-metric-label">
                <span>Confirmed Gross Value</span>
                <TrendingUp size={14} style={{ color: "var(--teal)" }} />
              </div>
              <div className="kpi-metric-value">
                ETB {financials.confirmedGrossEtb.toLocaleString()}
              </div>
              <div className="kpi-metric-sub">
                Avg event: ETB {financials.avgRevenuePerEventEtb.toLocaleString()}
                {financials.topPackageName ? ` • Top: ${financials.topPackageName}` : ""}
              </div>
            </div>

            <div className="kpi-metric-card accent-teal">
              <div className="kpi-metric-label">
                <span>Deposits Collected</span>
                <Wallet size={14} style={{ color: "var(--teal)" }} />
              </div>
              <div className="kpi-metric-value">
                ETB {financials.depositsCollectedEtb.toLocaleString()}
              </div>
              <div className="kpi-metric-sub">
                Remaining due: ETB {financials.remainingBalanceDueEtb.toLocaleString()}
              </div>
            </div>

            <div className="kpi-metric-card accent-gold">
              <div className="kpi-metric-label">
                <span>Net Payouts Disbursed</span>
                <CheckCircle2 size={14} style={{ color: "#c5851b" }} />
              </div>
              <div className="kpi-metric-value">
                ETB {financials.netPayoutsDisbursedEtb.toLocaleString()}
              </div>
              <div className="kpi-metric-sub">
                Pending payout: <strong>ETB {financials.pendingPayoutsEtb.toLocaleString()}</strong>
              </div>
            </div>

            <div className="kpi-metric-card accent-amber">
              <div className="kpi-metric-label">
                <span>Unbilled / Open Commission</span>
                <DollarSign size={14} style={{ color: "#d97706" }} />
              </div>
              <div className="kpi-metric-value">
                ETB {financials.unbilledOrOpenCommissionEtb.toLocaleString()}
              </div>
              <div className="kpi-metric-sub">
                Direct-to-venue fee statements &amp; unbilled ledger
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div
          className="card"
          style={{
            padding: "10px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            background: "#f8faf9",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "12px", fontWeight: 600, color: "#445c55" }}>
            <Lock size={14} style={{ color: "var(--teal)" }} />
            Financial and payout totals are restricted in this venue context.
          </span>
          <span className="pill" style={{ fontSize: "11px", background: "var(--teal-soft)", color: "var(--teal-dark)" }}>
            Role: {kpis.memberRole}
          </span>
        </div>
      )}

      {/* Band 2 & 3: Capacity & Lead Funnel Side-by-Side on Desktop */}
      {kpis.bookingTrend && (
        <div className="adm-bento">
          <BookingTrendChart
            trend={kpis.bookingTrend}
            canViewValue={canViewFinancials}
            title={canViewFinancials ? "Venue Booking & Value Trend" : "Venue Booking Activity Trend"}
          />
        </div>
      )}

      <div className="kpi-grid-2">
        {/* Capacity & Utilization */}
        <div className="card" style={{ padding: "18px 20px", display: "grid", gap: "14px" }}>
          <div className="kpi-band-header">
            <h3 className="kpi-band-title">
              <DoorOpen size={14} style={{ color: "var(--teal)" }} />
              Capacity &amp; 30-Day Utilization
            </h3>
            <button
              type="button"
              onClick={() => onSelectTab("calendar")}
              className="text-link"
              style={{ border: 0, background: "transparent", cursor: "pointer", fontSize: "12px" }}
            >
              Manage Calendar &rarr;
            </button>
          </div>

          <div className="kpi-grid-3">
            <div className="kpi-metric-card" style={{ padding: "12px 14px" }}>
              <span className="kpi-metric-label">30d Occupancy</span>
              <strong className="kpi-metric-value" style={{ fontSize: "1.35rem" }}>
                {capacity.occupancy30dPct}%
              </strong>
              <span className="kpi-metric-sub">
                {capacity.hallUtilization.length} hall(s) tracked
              </span>
            </div>

            <div className="kpi-metric-card" style={{ padding: "12px 14px" }}>
              <span className="kpi-metric-label">Upcoming Events</span>
              <strong className="kpi-metric-value" style={{ fontSize: "1.35rem" }}>
                {capacity.upcomingEvents7dCount} / {capacity.upcomingEvents30dCount}
              </strong>
              <span className="kpi-metric-sub">Next 7d / Next 30d</span>
            </div>

            <div className="kpi-metric-card" style={{ padding: "12px 14px" }}>
              <span className="kpi-metric-label">Pending requests &amp; inquiries</span>
              <strong className="kpi-metric-value" style={{ fontSize: "1.35rem" }}>
                {capacity.pendingRequestsCount}
              </strong>
              <span className="kpi-metric-sub" style={{ color: capacity.expiringHoldsCount > 0 ? "#b45309" : undefined }}>
                {capacity.expiringHoldsCount} expiring &le; 24h
              </span>
              <button type="button" className="text-link" onClick={() => onSelectTab("inquiries")}>Review inquiries &rarr;</button>
            </div>
          </div>
          {inquiries.filter((inq) => capacity.pendingInquiryIds?.includes(inq.id)).slice(0, 3).map((inq) => (
            <div key={inq.id} className="kpi-metric-card">
              <strong>{inq.subject || "Venue inquiry"}</strong>
              <span>{venueRequestStage(inq.bookingDecision, capacity.pendingInquiryBookings?.[inq.id], inq.hasQuote).label} · {venueRequestStage(inq.bookingDecision, capacity.pendingInquiryBookings?.[inq.id], inq.hasQuote).next}</span>
              <button type="button" className="text-link" onClick={() => onOpenInquiry(inq)}>Open conversation &rarr;</button>
            </div>
          ))}

          {capacity.hallUtilization.length > 0 && (
            <div style={{ display: "grid", gap: "8px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: "var(--muted)", fontWeight: 600 }}>
                <span>Per-Hall 30-Day Occupancy</span>
                <span>
                  Day-part split: {capacity.dayPartSplit.morningCount} Morning •{" "}
                  {capacity.dayPartSplit.eveningCount} Evening • {capacity.dayPartSplit.fullDayCount} Full-Day
                </span>
              </div>
              {capacity.hallUtilization.map((hu) => (
                <div key={hu.hallId} style={{ display: "grid", gap: "4px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px" }}>
                    <span style={{ fontWeight: 600 }}>
                      {hu.hallName} <small style={{ color: "var(--muted)" }}>({hu.capacity} cap)</small>
                    </span>
                    <span style={{ fontWeight: 700, color: "var(--teal-dark)" }}>
                      {hu.utilizationPct}% ({hu.bookedDays30d}/30d)
                    </span>
                  </div>
                  <div className="utilization-bar-track">
                    <div className="utilization-bar-fill" style={{ width: `${hu.utilizationPct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Lead Funnel & Listing Readiness */}
        <div className="card" style={{ padding: "18px 20px", display: "grid", gap: "14px" }}>
          <div className="kpi-band-header">
            <h3 className="kpi-band-title">
              <MessageSquare size={14} style={{ color: "var(--teal)" }} />
              Lead Funnel &amp; Listing Readiness
            </h3>
            <button
              type="button"
              onClick={() => onSelectTab("inquiries")}
              className="text-link"
              style={{ border: 0, background: "transparent", cursor: "pointer", fontSize: "12px" }}
            >
              Open Inbox &rarr;
            </button>
          </div>

          <div className="kpi-grid-3">
            <div className="kpi-metric-card" style={{ padding: "12px 14px" }}>
              <span className="kpi-metric-label">Unread Inquiries</span>
              <strong className="kpi-metric-value" style={{ fontSize: "1.35rem", color: funnel.unreadInquiriesCount > 0 ? "#b45309" : undefined }}>
                {funnel.unreadInquiriesCount}
              </strong>
              <span className="kpi-metric-sub">{funnel.totalInquiriesCount} total threads</span>
            </div>

            <div className="kpi-metric-card" style={{ padding: "12px 14px" }}>
              <span className="kpi-metric-label">Lead-to-Book</span>
              <strong className="kpi-metric-value" style={{ fontSize: "1.35rem" }}>
                {funnel.inquiryToBookingConversionPct}%
              </strong>
              <span className="kpi-metric-sub">
                <Clock size={11} style={{ display: "inline", verticalAlign: "-1px" }} /> Avg reply: {funnel.avgFirstResponseHours}h
              </span>
            </div>

            <div className="kpi-metric-card" style={{ padding: "12px 14px" }}>
              <span className="kpi-metric-label">Completeness</span>
              <strong className="kpi-metric-value" style={{ fontSize: "1.35rem", color: "var(--teal-dark)" }}>
                {readiness.completenessPct}%
              </strong>
              <span className="kpi-metric-sub">
                {readiness.verified ? "Verified" : "Unverified"} • {readiness.boostStatus}
              </span>
            </div>
          </div>

          <div style={{ display: "grid", gap: "8px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "12px" }}>
              <span style={{ fontWeight: 600 }}>
                <Sparkles size={12} style={{ display: "inline", marginRight: "5px", color: "var(--teal)" }} />
                Content completeness · {subscriptionLabels[readiness.subscriptionStatus] || "Other subscription status"}
              </span>
              <span style={{ fontWeight: 700, color: readiness.completenessPct === 100 ? "var(--teal)" : "#b45309" }}>
                {readiness.completenessPct}% complete
              </span>
            </div>
            <div className="utilization-bar-track">
              <div
                className="utilization-bar-fill"
                style={{
                  width: `${readiness.completenessPct}%`,
                  background: readiness.completenessPct === 100 ? "var(--teal)" : "#d97706",
                }}
              />
            </div>

            {readiness.missingItems.length > 0 ? (
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center", marginTop: "2px" }}>
                <span style={{ fontSize: "11px", color: "var(--muted)" }}>Missing:</span>
                {readiness.missingItems.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => onSelectTab(mapMissingToTab(item))}
                    style={{
                      fontSize: "11px",
                      padding: "2px 8px",
                      borderRadius: "999px",
                      border: "1px solid #fcd34d",
                      background: "#fffbeb",
                      color: "#92400e",
                      cursor: "pointer",
                      fontWeight: 600,
                    }}
                  >
                    + {item}
                  </button>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: "12px", color: "#15803d", fontWeight: 600, display: "flex", alignItems: "center", gap: "5px" }}>
                <Calendar size={13} /> All venue profile, hall, photo, and package readiness checks passed.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
