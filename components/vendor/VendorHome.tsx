"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Award,
  Calendar,
  CheckCircle2,
  ExternalLink,
  MessageSquare,
  Pencil,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { BookingTrendChart } from "@/components/admin/charts/BookingTrendChart";
import type { BookingTrendData } from "@/components/admin/types";
import { fetchOwnedVendor, Heading, localCategory, type OwnedVendor } from "./shared";

interface VendorBackendKpis {
  vendorId: string;
  vendorName: string;
  directoryRank: {
    overallRank: number | null;
    totalVendors: number;
    categoryRank: number | null;
    totalInCategory: number;
    category: string;
    area: string | null;
  };
  visibility: {
    verified: boolean;
    boostStatus: string;
    boostScore: number;
    boostDaysRemaining: number | null;
  };
  billing: {
    subscriptionStatus: string;
    subscriptionLocked?: boolean;
    renewalDaysRemaining: number | null;
    annualFeeEtb: number;
    creditBalanceEtb?: number;
    isCreditListed?: boolean;
    openStatementsCount: number;
    openStatementsEtb: number;
    overdueStatementsCount: number;
    overdueStatementsEtb: number;
    settledPaymentsEtb: number;
  };
  inquiries?: {
    totalCount: number;
    newCount: number;
    respondedCount: number;
    confirmedCount: number;
    declinedCount: number;
    upcomingConfirmedCount: number;
    conversionRatePct: number;
    outstandingCustomerBalanceEtb: number;
  };
  inquiryTrend?: BookingTrendData;
}

const APP_STATUS_META: Record<OwnedVendor["applicationStatus"], { label: string; pillClass: string }> = {
  approved: { label: "Approved", pillClass: "adm-pill-success" },
  pending: { label: "Pending review", pillClass: "adm-pill-warning" },
  needs_changes: { label: "Changes needed", pillClass: "adm-pill-warning" },
  rejected: { label: "Rejected", pillClass: "adm-pill-danger" },
};

const SUB_LABELS: Record<string, string> = {
  onboarding_grace: "Setup grace period",
  active: "Active",
  past_due: "Payment overdue",
  suspended: "Suspended",
};

export function VendorHome() {
  const { locale } = useDemo();
  const [loading, setLoading] = useState(true);
  const [myVendors, setMyVendors] = useState<OwnedVendor[]>([]);
  const [backendKpis, setBackendKpis] = useState<VendorBackendKpis | null>(null);

  const loadVendorHome = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    Promise.all([fetchOwnedVendor(), fetch("/api/vendors/me/kpis")])
      .then(async ([owned, kpiRes]) => {
        const kpiData = kpiRes.ok ? await kpiRes.json() : null;
        setMyVendors(owned ? [owned] : []);
        if (kpiData?.hasProfile && kpiData?.kpis) {
          setBackendKpis(kpiData.kpis);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!silent) setLoading(false);
      });
  }, []);

  useEffect(() => {
    loadVendorHome(false);
  }, [loadVendorHome]);

  useRealtimeSubscription(
    ["vendors", "inquiries", "payments", "credits", "notifications"],
    () => loadVendorHome(true)
  );

  if (loading) {
    return <LoadingSkeleton label="Loading vendor dashboard…" rows={5} compact />;
  }

  if (myVendors.length === 0) {
    return (
      <div className="vnd-stack">
        <Heading
          title={t("vendorDashboard", locale)}
          description="Set up your vendor business listing to appear in the directory and receive customer inquiries."
        />
        <section className="adm-panel vnd-empty">
          <h2>Create your vendor listing</h2>
          <p>
            Submit your business profile for review so customers planning events in Addis Ababa can discover and contact you.
          </p>
          <Link className="btn btn-primary" href="/vendor/apply">
            {t("vendorApplyTitle", locale)} <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>
      </div>
    );
  }

  const vendor = myVendors[0];
  const appMeta = APP_STATUS_META[vendor.applicationStatus] ?? APP_STATUS_META.pending;
  const inq = backendKpis?.inquiries ?? {
    totalCount: 0,
    newCount: 0,
    respondedCount: 0,
    confirmedCount: 0,
    declinedCount: 0,
    upcomingConfirmedCount: 0,
    conversionRatePct: 0,
    outstandingCustomerBalanceEtb: 0,
  };
  const billing = backendKpis?.billing;
  const isCreditDelisted = billing?.isCreditListed === false;
  const hasOverdue = (billing?.overdueStatementsCount ?? 0) > 0;
  const appNeedsAttention = vendor.applicationStatus !== "approved";
  const hasNewInquiries = inq.newCount > 0;
  const hasAttention = isCreditDelisted || appNeedsAttention || hasOverdue || hasNewInquiries;

  const isBoosted = backendKpis?.visibility.boostStatus === "boosted";
  const subLabel = billing ? SUB_LABELS[billing.subscriptionStatus] || billing.subscriptionStatus.replace(/_/g, " ") : "Initializing";

  return (
    <div className="adm-bento mgr-home">
      <Heading
        title={backendKpis?.vendorName || vendor.name}
        eyebrow={t("vendorDashboard", locale)}
        description={`${localCategory(
          backendKpis?.directoryRank.category || vendor.category,
          locale
        )} · ${backendKpis?.directoryRank.area || vendor.area || "Addis Ababa"}`}
        actions={
          <Link
            className="adm-action-btn"
            href={`/vendors/${vendor.id}`}
          >
            <ExternalLink size={14} aria-hidden="true" />
            View Public Listing
          </Link>
        }
      />

      {/* 1. Status & Quick Actions Bar */}
      <div className="mgr-home-bar">
        <div className="mgr-home-status-group">
          <span className={`adm-pill ${appMeta.pillClass}`}>{appMeta.label}</span>
          <span
            className={`adm-pill ${
              backendKpis?.visibility.verified ? "adm-pill-accent" : "adm-pill-neutral"
            }`}
          >
            {backendKpis?.visibility.verified ? "Verified" : "Standard"}
          </span>
          {isBoosted && (
            <span className="adm-pill adm-pill-accent">
              Featured · {backendKpis?.visibility.boostDaysRemaining ?? 0}d left
            </span>
          )}
          {isCreditDelisted && (
            <span className="adm-pill adm-pill-danger">
              Listing paused · Top up credit
            </span>
          )}
        </div>

        <div className="mgr-home-quick-actions">
          <Link className="adm-action-btn" href="/vendor/inquiries">
            <MessageSquare size={14} aria-hidden="true" />
            Open Inquiries
            {hasNewInquiries && (
              <span className="mgr-home-action-count">{inq.newCount}</span>
            )}
          </Link>
          <Link className="adm-action-btn" href="/vendor/profile">
            <Pencil size={14} aria-hidden="true" />
            Edit Listing
          </Link>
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
                      Top up your commission credit wallet so customers can discover your business again.
                    </span>
                  </div>
                </div>
                <Link className="mgr-attention-cta" href="/vendor/fee-statements">
                  Top Up Wallet <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
            )}

            {appNeedsAttention && (
              <div className="mgr-attention-row">
                <div className="mgr-attention-main">
                  <span className="mgr-attention-icon" aria-hidden="true">
                    <ShieldCheck size={14} />
                  </span>
                  <div className="mgr-attention-copy">
                    <strong>Application status: {appMeta.label}</strong>
                    <span>
                      {vendor.applicationStatus === "needs_changes"
                        ? "Our team requested updates before your listing can go live."
                        : vendor.applicationStatus === "rejected"
                        ? "Review the note from operations for next steps."
                        : "Your listing is being reviewed by Addis Gathering operations."}
                    </span>
                  </div>
                </div>
                <Link className="mgr-attention-cta" href="/vendor/application">
                  Review Status <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
            )}

            {hasOverdue && (
              <div className="mgr-attention-row">
                <div className="mgr-attention-main">
                  <span className="mgr-attention-icon is-danger" aria-hidden="true">
                    <Wallet size={14} />
                  </span>
                  <div className="mgr-attention-copy">
                    <strong>
                      {billing?.overdueStatementsCount} overdue statement
                      {billing?.overdueStatementsCount === 1 ? "" : "s"} (
                      {formatETB(billing?.overdueStatementsEtb ?? 0, locale)})
                    </strong>
                    <span>Settle overdue items to keep your account in good standing.</span>
                  </div>
                </div>
                <Link className="mgr-attention-cta" href="/vendor/fee-statements">
                  View Billing <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
            )}

            {hasNewInquiries && (
              <div className="mgr-attention-row">
                <div className="mgr-attention-main">
                  <span className="mgr-attention-icon is-teal" aria-hidden="true">
                    <MessageSquare size={14} />
                  </span>
                  <div className="mgr-attention-copy">
                    <strong>
                      {formatNumber(inq.newCount, locale)} new customer{" "}
                      {inq.newCount === 1 ? "inquiry" : "inquiries"}
                    </strong>
                    <span>Fast replies help turn leads into confirmed events.</span>
                  </div>
                </div>
                <Link className="mgr-attention-cta" href="/vendor/inquiries">
                  Reply Now <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
            )}
          </div>
        </section>
      ) : (
        <div className="mgr-caught-up" role="status">
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>You&apos;re all caught up — no unanswered leads or billing issues.</span>
        </div>
      )}

      {/* 3. Four Calm Bento KPI Cards */}
      <div className="adm-kpi-4">
        <Link href="/vendor/inquiries" className="adm-kpi-card">
          <div className="adm-kpi-top">
            <span className="adm-kpi-label-row">
              <MessageSquare size={14} aria-hidden="true" />
              New Inquiries
            </span>
            <span className="adm-icon-circle" aria-hidden="true">
              <ArrowUpRight size={14} />
            </span>
          </div>
          <div className="adm-kpi-bottom">
            <span className="adm-mono mgr-home-kpi-val">
              {formatNumber(inq.newCount, locale)}
            </span>
            <span className="adm-pill adm-pill-accent">
              {inq.conversionRatePct}% converted
            </span>
          </div>
        </Link>

        <Link href="/vendor/inquiries" className="adm-kpi-card">
          <div className="adm-kpi-top">
            <span className="adm-kpi-label-row">
              <Calendar size={14} aria-hidden="true" />
              Upcoming Events
            </span>
            <span className="adm-icon-circle" aria-hidden="true">
              <ArrowUpRight size={14} />
            </span>
          </div>
          <div className="adm-kpi-bottom">
            <span className="adm-mono mgr-home-kpi-val">
              {formatNumber(inq.upcomingConfirmedCount, locale)}
            </span>
            <span className="adm-pill adm-pill-neutral">
              {formatNumber(inq.confirmedCount, locale)} total confirmed
            </span>
          </div>
        </Link>

        <Link href="/vendor/fee-statements" className="adm-kpi-card">
          <div className="adm-kpi-top">
            <span className="adm-kpi-label-row">
              <Wallet size={14} aria-hidden="true" />
              Balance to Collect
            </span>
            <span className="adm-icon-circle" aria-hidden="true">
              <ArrowUpRight size={14} />
            </span>
          </div>
          <div className="adm-kpi-bottom">
            <span className="adm-mono mgr-home-kpi-val">
              {formatETB(inq.outstandingCustomerBalanceEtb, locale)}
            </span>
            <span className="mgr-home-kpi-sub mgr-tabular">
              Settled {formatETB(billing?.settledPaymentsEtb ?? 0, locale)}
            </span>
          </div>
        </Link>

        <Link href="/vendor/fee-statements" className="adm-kpi-card">
          <div className="adm-kpi-top">
            <span className="adm-kpi-label-row">
              <ShieldCheck size={14} aria-hidden="true" />
              Credit Wallet
            </span>
            <span className="adm-icon-circle" aria-hidden="true">
              <ArrowUpRight size={14} />
            </span>
          </div>
          <div className="adm-kpi-bottom">
            <span
              className="adm-mono mgr-home-kpi-val"
              style={isCreditDelisted ? { color: "var(--danger)" } : undefined}
            >
              {formatETB(billing?.creditBalanceEtb ?? 0, locale)}
            </span>
            <span
              className={`adm-pill ${
                isCreditDelisted ? "adm-pill-danger" : "adm-pill-success"
              }`}
            >
              {isCreditDelisted ? "Top up needed" : "Listed"}
            </span>
          </div>
        </Link>
      </div>

      {/* 4. Inquiry & Deal Value Trend */}
      {backendKpis?.inquiryTrend && (
        <BookingTrendChart
          trend={backendKpis.inquiryTrend}
          canViewValue
          title="Inquiry & Deal Value Trend"
          valueLabel="Deal Value"
          countLabel="Inquiries"
          entitySingular="inquiry"
          entityPlural="inquiries"
          confirmedLabel="Confirmed deals"
        />
      )}

      {/* 5. Bottom 2-Column Bento Row */}
      <div className="adm-bento-12">
        <section className="adm-col-6 adm-panel" aria-label="Lead pipeline">
          <div className="adm-panel-head">
            <div>
              <h3 className="adm-panel-title">
                <MessageSquare
                  size={15}
                  style={{ color: "var(--adm-accent)" }}
                  aria-hidden="true"
                />
                Lead Pipeline
              </h3>
              <p className="adm-panel-sub">All customer inquiries &amp; bookings</p>
            </div>
            <Link href="/vendor/inquiries" className="mgr-panel-link">
              Inbox <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>

          <div className="mgr-stat-trio">
            <div className="mgr-stat-cell">
              <span className="mgr-stat-label">Total Leads</span>
              <strong className="adm-mono mgr-stat-value">
                {formatNumber(inq.totalCount, locale)}
              </strong>
            </div>
            <div className="mgr-stat-cell">
              <span className="mgr-stat-label">Active Threads</span>
              <strong className="adm-mono mgr-stat-value">
                {formatNumber(inq.respondedCount, locale)}
              </strong>
            </div>
            <div className="mgr-stat-cell">
              <span className="mgr-stat-label">Confirmed</span>
              <strong className="adm-mono mgr-stat-value">
                {formatNumber(inq.confirmedCount, locale)}
              </strong>
            </div>
          </div>

          <div className="mgr-health-block">
            <div className="mgr-health-row">
              <span className="mgr-health-label">
                Conversion rate · Declined: <strong>{formatNumber(inq.declinedCount, locale)}</strong>
              </span>
              <span className="adm-mono" style={{ fontSize: "12px", fontWeight: 700 }}>
                {inq.conversionRatePct}%
              </span>
            </div>
            <div className="mgr-bar-track">
              <div
                className="mgr-bar-fill"
                style={{ width: `${Math.min(100, Math.max(0, inq.conversionRatePct))}%` }}
              />
            </div>
          </div>
        </section>

        <section className="adm-col-6 adm-panel" aria-label="Directory visibility and billing">
          <div className="adm-panel-head">
            <div>
              <h3 className="adm-panel-title">
                <Award
                  size={15}
                  style={{ color: "var(--adm-accent)" }}
                  aria-hidden="true"
                />
                Directory Rank &amp; Billing
              </h3>
              <p className="adm-panel-sub">Placement, verification &amp; subscription</p>
            </div>
            <Link href="/vendor/fee-statements" className="mgr-panel-link">
              Wallet <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>

          <div className="vnd-kv-list">
            <div className="vnd-kv-row">
              <span className="vnd-kv-label">Category rank</span>
              <span className="vnd-kv-value vnd-tabular">
                {backendKpis?.directoryRank.categoryRank
                  ? `#${backendKpis.directoryRank.categoryRank} of ${backendKpis.directoryRank.totalInCategory}`
                  : "Not ranked yet"}
              </span>
            </div>
            <div className="vnd-kv-row">
              <span className="vnd-kv-label">Overall directory rank</span>
              <span className="vnd-kv-value vnd-tabular">
                {backendKpis?.directoryRank.overallRank
                  ? `#${backendKpis.directoryRank.overallRank} of ${backendKpis.directoryRank.totalVendors}`
                  : "Pending listing"}
              </span>
            </div>
            <div className="vnd-kv-row">
              <span className="vnd-kv-label">Visibility</span>
              <span className="vnd-kv-value">
                {backendKpis?.visibility.verified ? "Verified Partner" : "Standard"} ·{" "}
                {isBoosted
                  ? `Featured (${backendKpis?.visibility.boostDaysRemaining ?? 0}d left)`
                  : "Standard placement"}
              </span>
            </div>
            <div className="vnd-kv-row">
              <span className="vnd-kv-label">Subscription</span>
              <span className="vnd-kv-value">
                {subLabel}
                {billing?.renewalDaysRemaining !== null && billing?.renewalDaysRemaining !== undefined
                  ? ` (${billing.renewalDaysRemaining}d left)`
                  : ""}
              </span>
            </div>
            <div className="vnd-kv-row">
              <span className="vnd-kv-label">Annual fee</span>
              <span className="vnd-kv-value vnd-tabular">
                {formatETB(billing?.annualFeeEtb ?? 0, locale)}
              </span>
            </div>
          </div>
          <p className="adm-panel-sub" style={{ marginTop: "10px", lineHeight: 1.45 }}>
            {backendKpis?.directoryRank.totalInCategory === 1
              ? "Only approved listing in this category so far. "
              : ""}
            Directory order reflects verification, featured placement, profile completeness, and
            recent response activity.
          </p>
        </section>
      </div>
    </div>
  );
}
