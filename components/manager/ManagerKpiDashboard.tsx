"use client";

import React from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  DoorOpen,
  MessageSquare,
  Plus,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { InquiryItem, ManagerTabKey, VenueKpisData } from "./types";
import { venueRequestStage } from "@/lib/venue-request-stage";
import { formatEtbAmount } from "@/lib/format";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { BookingTrendChart } from "@/components/admin/charts/BookingTrendChart";

const SUBSCRIPTION_LABELS: Record<string, string> = {
  onboarding_grace: "Setup grace period",
  active: "Active",
  past_due: "Payment overdue",
  suspended: "Suspended",
};

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner",
  manager: "Manager",
  receptionist: "Receptionist",
};

interface ManagerKpiDashboardProps {
  kpis: VenueKpisData | null;
  loading: boolean;
  onSelectTab: (tab: ManagerTabKey) => void;
  activeTab: ManagerTabKey;
  inquiries: InquiryItem[];
  onOpenInquiry: (inquiry: InquiryItem) => void;
}

export function ManagerKpiDashboard({
  kpis,
  loading,
  onSelectTab,
  inquiries,
  onOpenInquiry,
}: ManagerKpiDashboardProps) {
  if (loading && !kpis) {
    return <LoadingSkeleton label="Loading today's overview…" rows={4} compact />;
  }

  if (!kpis) return null;

  const { financials, capacity, funnel, readiness, canViewFinancials } = kpis;

  const mapMissingToTab = (item: string): ManagerTabKey => {
    const low = item.toLowerCase();
    if (low.includes("photo")) return "photos";
    if (low.includes("hall")) return "halls";
    if (low.includes("package")) return "packages";
    return "profile" as ManagerTabKey;
  };

  const isCreditDelisted = canViewFinancials && readiness.isCreditListed === false;
  const hasExpiring = capacity.expiringHoldsCount > 0;
  const hasUnread = funnel.unreadInquiriesCount > 0;
  const hasMissing = readiness.missingItems.length > 0;
  const pendingInquiries = inquiries
    .filter((inq) => capacity.pendingInquiryIds?.includes(inq.id))
    .slice(0, 3);

  const hasAttention =
    isCreditDelisted ||
    hasExpiring ||
    pendingInquiries.length > 0 ||
    hasUnread ||
    hasMissing;

  const listingStatusRaw = readiness.listingStatus || "published";
  const listingStatusLabel =
    listingStatusRaw.charAt(0).toUpperCase() + listingStatusRaw.slice(1).replaceAll("_", " ");
  const hallCount = capacity.hallUtilization.length;
  const subscriptionLabel =
    SUBSCRIPTION_LABELS[readiness.subscriptionStatus] || "Status unavailable";

  return (
    <div className="adm-bento mgr-home">
      {/* 1. Status & Quick Actions Bar */}
      <div className="mgr-home-bar">
        <div className="mgr-home-status-group">
          <span
            className={`adm-pill ${listingStatusRaw === "published" ? "adm-pill-success" : "adm-pill-warning"}`}
          >
            {listingStatusLabel}
          </span>
          <span
            className={`adm-pill ${readiness.verified ? "adm-pill-accent" : "adm-pill-neutral"}`}
          >
            {readiness.verified ? "Verified" : "Verification pending"}
          </span>
          <span className="adm-pill adm-pill-neutral">
            {ROLE_LABELS[kpis.memberRole] || kpis.memberRole}
          </span>
          {isCreditDelisted && (
            <span className="adm-pill adm-pill-danger">
              Listing paused · Top up credit
            </span>
          )}
        </div>

        <div className="mgr-home-quick-actions">
          <button
            type="button"
            className="adm-action-btn"
            onClick={() => onSelectTab("calendar")}
          >
            <Calendar size={14} aria-hidden="true" />
            Open Calendar
          </button>
          <button
            type="button"
            className="adm-action-btn"
            onClick={() => onSelectTab("inquiries")}
          >
            <MessageSquare size={14} aria-hidden="true" />
            Open Inbox
            {hasUnread && (
              <span className="mgr-home-action-count">{funnel.unreadInquiriesCount}</span>
            )}
          </button>
        </div>
      </div>

      {/* 2. Needs Attention */}
      {hasAttention ? (
        <section
          className={`mgr-attention ${isCreditDelisted ? "is-urgent" : ""}`}
          aria-label="Needs attention"
        >
          <div className="mgr-attention-head">
            <h2 className="mgr-attention-title">
              <AlertTriangle
                size={15}
                style={{ color: isCreditDelisted ? "var(--danger)" : "var(--warning)" }}
                aria-hidden="true"
              />
              Needs Attention
            </h2>
          </div>

          <div className="mgr-attention-list">
            {isCreditDelisted && (
              <div className="mgr-attention-row">
                <div className="mgr-attention-main">
                  <span className="mgr-attention-icon is-danger" aria-hidden="true">
                    <Wallet size={14} />
                  </span>
                  <div className="mgr-attention-copy">
                    <strong>Listing paused from search</strong>
                    <span>
                      Your venue is hidden from search until credit is topped up.
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="mgr-attention-cta"
                  onClick={() => onSelectTab("settlements")}
                >
                  Top Up Wallet <ArrowRight size={13} aria-hidden="true" />
                </button>
              </div>
            )}

            {hasExpiring && (
              <div className="mgr-attention-row">
                <div className="mgr-attention-main">
                  <span className="mgr-attention-icon" aria-hidden="true">
                    <Clock size={14} />
                  </span>
                  <div className="mgr-attention-copy">
                    <strong>
                      {capacity.expiringHoldsCount} booking hold
                      {capacity.expiringHoldsCount === 1 ? "" : "s"} expiring within 24 hours
                    </strong>
                    <span>Review the calendar to confirm or release these holds.</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="mgr-attention-cta"
                  onClick={() => onSelectTab("calendar")}
                >
                  Review Calendar <ArrowRight size={13} aria-hidden="true" />
                </button>
              </div>
            )}

            {pendingInquiries.map((inq) => {
              const stage = venueRequestStage(
                inq.bookingDecision,
                capacity.pendingInquiryBookings?.[inq.id],
                inq.hasQuote
              );
              return (
                <div key={inq.id} className="mgr-attention-row">
                  <div className="mgr-attention-main">
                    <span className="mgr-attention-icon is-teal" aria-hidden="true">
                      <MessageSquare size={14} />
                    </span>
                    <div className="mgr-attention-copy">
                      <strong>{inq.customer?.name || inq.subject || "Customer inquiry"}</strong>
                      <span>
                        {stage.label} · {stage.next}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="mgr-attention-cta"
                    onClick={() => onOpenInquiry(inq)}
                  >
                    Open Chat <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </div>
              );
            })}

            {hasUnread && (
              <div className="mgr-attention-row">
                <div className="mgr-attention-main">
                  <span className="mgr-attention-icon" aria-hidden="true">
                    <MessageSquare size={14} />
                  </span>
                  <div className="mgr-attention-copy">
                    <strong>
                      {funnel.unreadInquiriesCount} unread customer message
                      {funnel.unreadInquiriesCount === 1 ? "" : "s"}
                    </strong>
                    <span>Quick replies help turn inquiries into confirmed events.</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="mgr-attention-cta"
                  onClick={() => onSelectTab("inquiries")}
                >
                  Reply <ArrowRight size={13} aria-hidden="true" />
                </button>
              </div>
            )}

            {hasMissing && (
              <div className="mgr-attention-row">
                <div className="mgr-attention-main">
                  <span className="mgr-attention-icon is-teal" aria-hidden="true">
                    <Sparkles size={14} />
                  </span>
                  <div className="mgr-attention-copy">
                    <strong>Complete your venue listing ({readiness.completenessPct}%)</strong>
                    <span>Add the missing details below to get more inquiries.</span>
                    <div className="mgr-attention-chips">
                      {readiness.missingItems.map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => onSelectTab(mapMissingToTab(item))}
                          className="mgr-missing-chip"
                        >
                          + {item}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      ) : (
        <div className="mgr-caught-up" role="status">
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>You&apos;re all caught up — no pending requests or missing listing details.</span>
        </div>
      )}

      {/* 3. Four Calm Bento KPI Cards */}
      {canViewFinancials && financials ? (
        <div className="adm-kpi-4">
          <button
            type="button"
            className="adm-kpi-card"
            onClick={() => onSelectTab("settlements")}
          >
            <div className="adm-kpi-top">
              <span className="adm-kpi-label-row">
                <TrendingUp size={14} aria-hidden="true" />
                Confirmed Revenue
              </span>
              <span className="adm-icon-circle" aria-hidden="true">
                <ArrowUpRight size={14} />
              </span>
            </div>
            <div className="adm-kpi-bottom">
              <span className="adm-mono mgr-home-kpi-val">
                {formatEtbAmount(financials.confirmedGrossEtb)}
              </span>
              <span className="mgr-home-kpi-sub mgr-tabular">
                Avg {formatEtbAmount(financials.avgRevenuePerEventEtb)} / event
              </span>
            </div>
          </button>

          <button
            type="button"
            className="adm-kpi-card"
            onClick={() => onSelectTab("settlements")}
          >
            <div className="adm-kpi-top">
              <span className="adm-kpi-label-row">
                <Wallet size={14} aria-hidden="true" />
                Deposits Collected
              </span>
              <span className="adm-icon-circle" aria-hidden="true">
                <ArrowUpRight size={14} />
              </span>
            </div>
            <div className="adm-kpi-bottom">
              <span className="adm-mono mgr-home-kpi-val">
                {formatEtbAmount(financials.depositsCollectedEtb)}
              </span>
              <span className="mgr-home-kpi-sub mgr-tabular">
                {financials.remainingBalanceDueEtb > 0
                  ? `${formatEtbAmount(financials.remainingBalanceDueEtb)} remaining due`
                  : "All balances settled"}
              </span>
            </div>
          </button>

          <button
            type="button"
            className="adm-kpi-card"
            onClick={() => onSelectTab("calendar")}
          >
            <div className="adm-kpi-top">
              <span className="adm-kpi-label-row">
                <Calendar size={14} aria-hidden="true" />
                Upcoming (7 Days)
              </span>
              <span className="adm-icon-circle" aria-hidden="true">
                <ArrowUpRight size={14} />
              </span>
            </div>
            <div className="adm-kpi-bottom">
              <span className="adm-mono mgr-home-kpi-val">{capacity.upcomingEvents7dCount}</span>
              <span className="adm-pill adm-pill-accent">
                {capacity.upcomingEvents30dCount} in next 30d
              </span>
            </div>
          </button>

          <button
            type="button"
            className="adm-kpi-card"
            onClick={() => onSelectTab("calendar")}
          >
            <div className="adm-kpi-top">
              <span className="adm-kpi-label-row">
                <DoorOpen size={14} aria-hidden="true" />
                30-Day Occupancy
              </span>
              <span className="adm-icon-circle" aria-hidden="true">
                <ArrowUpRight size={14} />
              </span>
            </div>
            <div className="adm-kpi-bottom">
              <span className="adm-mono mgr-home-kpi-val">{capacity.occupancy30dPct}%</span>
              <span className="adm-pill adm-pill-neutral">
                {hallCount} {hallCount === 1 ? "hall" : "halls"}
              </span>
            </div>
          </button>
        </div>
      ) : (
        <div className="adm-kpi-4">
          <button
            type="button"
            className="adm-kpi-card"
            onClick={() => onSelectTab("calendar")}
          >
            <div className="adm-kpi-top">
              <span className="adm-kpi-label-row">
                <Calendar size={14} aria-hidden="true" />
                Upcoming (7 Days)
              </span>
              <span className="adm-icon-circle" aria-hidden="true">
                <ArrowUpRight size={14} />
              </span>
            </div>
            <div className="adm-kpi-bottom">
              <span className="adm-mono mgr-home-kpi-val">{capacity.upcomingEvents7dCount}</span>
              <span className="adm-pill adm-pill-accent">
                {capacity.upcomingEvents30dCount} in next 30d
              </span>
            </div>
          </button>

          <button
            type="button"
            className="adm-kpi-card"
            onClick={() => onSelectTab("calendar")}
          >
            <div className="adm-kpi-top">
              <span className="adm-kpi-label-row">
                <DoorOpen size={14} aria-hidden="true" />
                30-Day Occupancy
              </span>
              <span className="adm-icon-circle" aria-hidden="true">
                <ArrowUpRight size={14} />
              </span>
            </div>
            <div className="adm-kpi-bottom">
              <span className="adm-mono mgr-home-kpi-val">{capacity.occupancy30dPct}%</span>
              <span className="adm-pill adm-pill-neutral">
                {hallCount} {hallCount === 1 ? "hall" : "halls"}
              </span>
            </div>
          </button>

          <button
            type="button"
            className="adm-kpi-card"
            onClick={() => onSelectTab("inquiries")}
          >
            <div className="adm-kpi-top">
              <span className="adm-kpi-label-row">
                <Clock size={14} aria-hidden="true" />
                Pending Requests
              </span>
              <span className="adm-icon-circle" aria-hidden="true">
                <ArrowUpRight size={14} />
              </span>
            </div>
            <div className="adm-kpi-bottom">
              <span className="adm-mono mgr-home-kpi-val">{capacity.pendingRequestsCount}</span>
              <span
                className={`adm-pill ${hasExpiring ? "adm-pill-warning" : "adm-pill-neutral"}`}
              >
                {capacity.expiringHoldsCount} expiring &le; 24h
              </span>
            </div>
          </button>

          <button
            type="button"
            className="adm-kpi-card"
            onClick={() => onSelectTab("inquiries")}
          >
            <div className="adm-kpi-top">
              <span className="adm-kpi-label-row">
                <MessageSquare size={14} aria-hidden="true" />
                Unread Messages
              </span>
              <span className="adm-icon-circle" aria-hidden="true">
                <ArrowUpRight size={14} />
              </span>
            </div>
            <div className="adm-kpi-bottom">
              <span className="adm-mono mgr-home-kpi-val">{funnel.unreadInquiriesCount}</span>
              <span className="adm-pill adm-pill-neutral">
                {funnel.totalInquiriesCount} total threads
              </span>
            </div>
          </button>
        </div>
      )}

      {/* 4. Booking & Revenue Trend */}
      {kpis.bookingTrend && (
        <BookingTrendChart
          trend={kpis.bookingTrend}
          canViewValue={canViewFinancials}
          title={canViewFinancials ? "Booking & Revenue Trend" : "Booking Activity Trend"}
        />
      )}

      {/* 5. Bottom 2-Column Bento Row */}
      <div className="adm-bento-12">
        {/* Left: Hall Occupancy */}
        <section className="adm-col-6 adm-panel" aria-label="Hall occupancy">
          <div className="adm-panel-head">
            <div>
              <h3 className="adm-panel-title">
                <DoorOpen size={15} style={{ color: "var(--adm-accent)" }} aria-hidden="true" />
                Hall Occupancy
              </h3>
              <p className="adm-panel-sub">Next 30 days</p>
            </div>
            <button
              type="button"
              className="mgr-panel-link"
              onClick={() => onSelectTab("calendar")}
            >
              Calendar <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>

          {hallCount === 0 ? (
            <div className="mgr-hall-empty">
              <span>No halls added yet. Add your first space to start tracking bookings.</span>
              <button
                type="button"
                className="adm-action-btn is-primary"
                onClick={() => onSelectTab("halls")}
              >
                <Plus size={14} aria-hidden="true" />
                Add a Hall
              </button>
            </div>
          ) : (
            <>
              <div className="mgr-hall-list">
                {capacity.hallUtilization.map((hu) => (
                  <div key={hu.hallId} className="mgr-hall-row">
                    <div className="mgr-hall-row-top">
                      <span className="mgr-hall-name">
                        {hu.hallName}{" "}
                        <span className="mgr-hall-cap">({hu.capacity} guests)</span>
                      </span>
                      <span className="adm-mono mgr-hall-pct">
                        {hu.utilizationPct}% ({hu.bookedDays30d}/30d)
                      </span>
                    </div>
                    <div className="mgr-bar-track">
                      <div
                        className="mgr-bar-fill"
                        style={{ width: `${Math.min(100, Math.max(0, hu.utilizationPct))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mgr-daypart-strip">
                <span>Bookings by slot</span>
                <span className="mgr-daypart-values mgr-tabular">
                  <span>{capacity.dayPartSplit.morningCount} Morning</span>
                  <span>·</span>
                  <span>{capacity.dayPartSplit.eveningCount} Evening</span>
                  <span>·</span>
                  <span>{capacity.dayPartSplit.fullDayCount} Full Day</span>
                </span>
              </div>
            </>
          )}
        </section>

        {/* Right: Inquiries & Venue Health */}
        <section className="adm-col-6 adm-panel" aria-label="Inquiries and venue health">
          <div className="adm-panel-head">
            <div>
              <h3 className="adm-panel-title">
                <MessageSquare
                  size={15}
                  style={{ color: "var(--adm-accent)" }}
                  aria-hidden="true"
                />
                Inquiries &amp; Venue Health
              </h3>
              <p className="adm-panel-sub">Response speed &amp; listing readiness</p>
            </div>
            <button
              type="button"
              className="mgr-panel-link"
              onClick={() => onSelectTab("inquiries")}
            >
              Inbox <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>

          <div className="mgr-stat-trio">
            <div className="mgr-stat-cell">
              <span className="mgr-stat-label">Lead-to-Book</span>
              <strong className="adm-mono mgr-stat-value">
                {funnel.inquiryToBookingConversionPct}%
              </strong>
            </div>
            <div className="mgr-stat-cell">
              <span className="mgr-stat-label">Avg First Reply</span>
              <strong className="adm-mono mgr-stat-value">
                {funnel.avgFirstResponseHours}h
              </strong>
            </div>
            <div className="mgr-stat-cell">
              <span className="mgr-stat-label">Listing Score</span>
              <strong className="adm-mono mgr-stat-value">{readiness.completenessPct}%</strong>
            </div>
          </div>

          <div className="mgr-health-block">
            <div className="mgr-health-row">
              <span className="mgr-health-label">
                Listing completeness · <strong>{subscriptionLabel}</strong>
              </span>
              {readiness.completenessPct === 100 ? (
                <span className="mgr-health-ready">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  Ready for bookings
                </span>
              ) : (
                <span className="adm-mono" style={{ fontSize: "12px", fontWeight: 600, color: "var(--warning)" }}>
                  {readiness.completenessPct}%
                </span>
              )}
            </div>
            <div className="mgr-bar-track">
              <div
                className={`mgr-bar-fill ${readiness.completenessPct === 100 ? "is-success" : "is-warning"}`}
                style={{ width: `${Math.min(100, Math.max(0, readiness.completenessPct))}%` }}
              />
            </div>
          </div>

          {canViewFinancials && financials && (
            <div className="mgr-wallet-strip">
              <div className="mgr-wallet-metrics">
                <div className="mgr-wallet-metric">
                  <span>Disbursed</span>
                  <strong className="adm-mono">
                    {formatEtbAmount(financials.netPayoutsDisbursedEtb)}
                  </strong>
                </div>
                <div className="mgr-wallet-metric">
                  <span>Pending Payout</span>
                  <strong className="adm-mono">
                    {formatEtbAmount(financials.pendingPayoutsEtb)}
                  </strong>
                </div>
                <div className="mgr-wallet-metric">
                  <span>Open Commission</span>
                  <strong className="adm-mono">
                    {formatEtbAmount(financials.unbilledOrOpenCommissionEtb)}
                  </strong>
                </div>
              </div>
              <button
                type="button"
                className="mgr-panel-link"
                onClick={() => onSelectTab("settlements")}
              >
                Payments &amp; Wallet <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
