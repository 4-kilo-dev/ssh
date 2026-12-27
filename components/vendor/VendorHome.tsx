"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import {
  ArrowRight,
  Award,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  MessageCircle,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { Heading, localCategory } from "./shared";
import { BookingTrendChart } from "@/components/admin/charts/BookingTrendChart";
import type { BookingTrendData } from "@/components/admin/types";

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

interface OwnedVendor {
  id: string;
  name: string;
  category: string;
  area: string | null;
  status: "pending" | "active" | "suspended";
  applicationStatus: "pending" | "needs_changes" | "approved" | "rejected";
}

export function VendorHome() {
  const { locale } = useDemo();
  const [loading, setLoading] = useState(true);
  const [myVendors, setMyVendors] = useState<OwnedVendor[]>([]);
  const [backendKpis, setBackendKpis] = useState<VendorBackendKpis | null>(null);

  const loadVendorHome = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    Promise.all([
      fetch("/api/vendors?mine=true"),
      fetch("/api/vendors/me/kpis"),
    ])
      .then(async ([vRes, kpiRes]) => {
        const vData = vRes.ok ? await vRes.json() : { vendors: [] };
        const kpiData = kpiRes.ok ? await kpiRes.json() : null;
        setMyVendors(Array.isArray(vData.vendors) ? vData.vendors : []);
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
    return <LoadingSkeleton label="Loading vendor dashboard…" rows={6} />;
  }

  if (myVendors.length === 0) {
    return (
      <div className="page-stack">
        <Heading
          title={t("vendorDashboard", locale)}
          description="Set up your vendor business listing to appear in the directory and receive customer inquiries."
        />
        <section className="card">
          <h2>Create your vendor listing</h2>
          <p className="muted">
            Submit your business profile for review so customers planning events in Addis Ababa can discover and contact you.
          </p>
          <div className="form-actions">
            <Link className="btn btn-primary" href="/vendor/apply">
              {t("vendorApplyTitle", locale)} <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const vendor = myVendors[0];
  const appStatus = vendor.applicationStatus;
  const appStatusKey =
    appStatus === "needs_changes"
      ? "needsChanges"
      : appStatus === "approved"
      ? "approved"
      : appStatus === "rejected"
      ? "rejected"
      : "pending";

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
  const handledCount = inq.respondedCount + inq.confirmedCount + inq.declinedCount;
  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="page-stack">
      <Heading
        title={t("vendorDashboard", locale)}
        description={`${backendKpis?.vendorName || vendor.name} · ${localCategory(
          backendKpis?.directoryRank.category || vendor.category,
          locale
        )}`}
      />

      <section className="dashboard-hero" aria-label={t("newInquiries", locale)}>
        <div className="dashboard-hero-figure">
          <span className="dashboard-hero-number">{formatNumber(inq.newCount, locale)}</span>
          <span className="dashboard-hero-label">{t("newInquiries", locale)}</span>
        </div>
      </section>

      <section className="kpi-band-stack" aria-label="Vendor Performance KPIs">
        <div className="kpi-grid-4">
          <article className="kpi-metric-card accent-teal">
            <div className="kpi-metric-label">
              <span>Lead Funnel &amp; Acceptance</span>
              <TrendingUp size={14} aria-hidden="true" />
            </div>
            <div className="kpi-metric-value">{inq.conversionRatePct}% converted</div>
            <div className="kpi-metric-sub">
              New unanswered: <strong>{formatNumber(inq.newCount, locale)}</strong> · Active threads:{" "}
              <strong>{formatNumber(inq.respondedCount, locale)}</strong>
              <br />
              Confirmed: <strong>{formatNumber(inq.confirmedCount, locale)}</strong> · Total leads:{" "}
              {formatNumber(inq.totalCount, locale)} ({handledCount} handled)
            </div>
          </article>

          <article className="kpi-metric-card accent-teal">
            <div className="kpi-metric-label">
              <span>Upcoming Confirmed Dates</span>
              <CalendarDays size={14} aria-hidden="true" />
            </div>
            <div className="kpi-metric-value">
              {formatNumber(inq.upcomingConfirmedCount, locale)} events
            </div>
            <div className="kpi-metric-sub">
              Confirmed active events from {todayIso} · Declined:{" "}
              <strong>{formatNumber(inq.declinedCount, locale)}</strong>
            </div>
          </article>

          <article className="kpi-metric-card accent-gold">
            <div className="kpi-metric-label">
              <span>Directory Visibility &amp; Rank</span>
              <Award size={14} aria-hidden="true" />
            </div>
            <div className="kpi-metric-value">
              {backendKpis && backendKpis.directoryRank.categoryRank
                ? `#${backendKpis.directoryRank.categoryRank} in ${localCategory(
                    backendKpis.directoryRank.category,
                    locale
                  )}`
                : vendor.area || "Pending listing"}
            </div>
            <div className="kpi-metric-sub">
              {backendKpis && backendKpis.directoryRank.overallRank ? (
                <>
                  Category: <strong>#{backendKpis.directoryRank.categoryRank}</strong> /{" "}
                  {backendKpis.directoryRank.totalInCategory} eligible listings · Overall:{" "}
                  <strong>#{backendKpis.directoryRank.overallRank}</strong> /{" "}
                  {backendKpis.directoryRank.totalVendors}
                  <br />Directory order uses featured placement, featured score, verification, then listing creation date.
                  <br />
                  {backendKpis.visibility.verified ? "Verified Partner" : "Standard Verification"} ·{" "}
                  {backendKpis.visibility.boostStatus === "boosted"
                    ? `Featured (${backendKpis.visibility.boostDaysRemaining ?? 0}d left)`
                    : "Standard placement"}
                </>
              ) : (
                <>Application status: {appStatus.replace("_", " ")}</>
              )}
            </div>
          </article>

          <article className="kpi-metric-card accent-teal">
            <div className="kpi-metric-label">
              <span>Customer Balance Due</span>
              <CircleDollarSign size={14} aria-hidden="true" />
            </div>
            <div className="kpi-metric-value">
              {formatETB(backendKpis?.inquiries?.outstandingCustomerBalanceEtb ?? 0, locale)}
            </div>
            <div className="kpi-metric-sub">
              Confirmed paid amounts deducted · remaining to collect across inquiries
            </div>
          </article>

          <article className="kpi-metric-card accent-amber">
            <div className="kpi-metric-label">
              <span>Credit Wallet &amp; Subscription</span>
              <ShieldCheck size={14} aria-hidden="true" />
            </div>
            <div
              className="kpi-metric-value"
              style={{
                color:
                  backendKpis && backendKpis.billing.isCreditListed === false
                    ? "#b91c1c"
                    : "inherit",
              }}
            >
              {formatETB(backendKpis?.billing.creditBalanceEtb ?? 0, locale)}
            </div>
            <div className="kpi-metric-sub">
              {backendKpis ? (
                <>
                  Status:{" "}
                  <strong>
                    {backendKpis.billing.isCreditListed === false ? "Delisted (Top up needed)" : "Credit Listed"}
                  </strong>
                  <br />
                  Sub: <strong>{backendKpis.billing.subscriptionStatus.replace(/_/g, " ")}</strong>
                  {backendKpis.billing.renewalDaysRemaining !== null
                    ? ` (${backendKpis.billing.renewalDaysRemaining}d left)`
                    : ""}
                  {" · "}Annual: {formatETB(backendKpis.billing.annualFeeEtb, locale)}
                </>
              ) : (
                <>Starter credit wallet initializing.</>
              )}
            </div>
          </article>
        </div>
      </section>

      {backendKpis?.inquiryTrend && (
        <div className="adm-bento">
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
        </div>
      )}

      <div className="stats-grid">
        <article className="card stat-card">
          <span>{t("newInquiries", locale)}</span>
          <strong>{formatNumber(inq.newCount, locale)}</strong>
          <MessageCircle aria-hidden="true" />
        </article>
        <article className="card stat-card">
          <span>{t("confirmedBookings", locale)}</span>
          <strong>{formatNumber(inq.confirmedCount, locale)}</strong>
          <CheckCircle2 aria-hidden="true" />
        </article>
        <article className="card stat-card">
          <span>Commission Credits</span>
          <strong>{formatETB(backendKpis?.billing.creditBalanceEtb ?? 0, locale)}</strong>
          <CircleDollarSign aria-hidden="true" />
        </article>
      </div>

    </div>
  );
}
