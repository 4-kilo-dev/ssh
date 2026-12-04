"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Link } from "@/lib/nav";
import {
  ArrowRight,
  Award,
  Bell,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  Eye,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { Heading, localCategory } from "./shared";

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
  };
}

interface OwnedVendor {
  id: string;
  name: string;
  category: string;
  area: string | null;
  status: "pending" | "active" | "suspended";
  applicationStatus: "pending" | "needs_changes" | "approved" | "rejected";
}

function VendorSidebar({ appStatusKey, unreadNotifications, collapsed, onToggle }: { appStatusKey: string; unreadNotifications: number; collapsed: boolean; onToggle: () => void }) {
  const pathname = usePathname();
  const items = [
    ["/vendor/inquiries", MessageCircle, "Inquiries", "Review and respond to customer requests."],
    ["/vendor/fee-statements", CircleDollarSign, "Credits & Receiving Accounts", "Top up credits, bank/Telebirr accounts & subscription"],
    ["/vendor/profile", MessageCircle, "Edit your vendor listing", "Edit your public vendor profile and services"],
    ["/vendor/application", CheckCircle2, "Application status", appStatusKey === "approved" ? "Approved" : appStatusKey.replace("_", " ")],
    ["/vendor/listing-preview", Eye, "Customer-facing listing preview", "View how customers see your listing"],
    ["/vendor/notifications", Bell, "Notifications", unreadNotifications > 0 ? `${unreadNotifications} unread` : "All caught up"],
    ["/vendor/settings", Settings, "Vendor account settings", "Manage your account preferences"],
  ] as const;

  return <aside className={`vendor-sidebar${collapsed ? " is-collapsed" : ""}`} aria-label="Vendor tools">
    <div className="vendor-sidebar-heading"><strong>Vendor tools</strong><small>Manage your business</small></div>
    <nav className="vendor-sidebar-nav">
      {items.map(([href, Icon, title, description]) => <Link key={href} href={href} className={pathname === href || pathname.startsWith(`${href}/`) ? "active" : ""}><Icon size={17} aria-hidden="true" /><span><strong>{title}</strong><small>{description}</small></span><ArrowRight size={15} aria-hidden="true" /></Link>)}
    </nav>
    <button className="vendor-sidebar-toggle" type="button" onClick={onToggle} aria-expanded={!collapsed} aria-label={collapsed ? "Expand vendor tools" : "Collapse vendor tools"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
      {collapsed ? <PanelLeftOpen size={17} aria-hidden="true" /> : <PanelLeftClose size={17} aria-hidden="true" />}<span>{collapsed ? "Expand" : "Collapse"}</span>
    </button>
  </aside>;
}

export function VendorHome() {
  const { locale } = useDemo();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [myVendors, setMyVendors] = useState<OwnedVendor[]>([]);
  const [backendKpis, setBackendKpis] = useState<VendorBackendKpis | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState<number>(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetch("/api/vendors?mine=true"),
      fetch("/api/vendors/me/kpis"),
      fetch("/api/notifications?limit=10"),
    ])
      .then(async ([vRes, kpiRes, notifRes]) => {
        if (cancelled) return;
        const vData = vRes.ok ? await vRes.json() : { vendors: [] };
        const kpiData = kpiRes.ok ? await kpiRes.json() : null;
        const notifData = notifRes.ok ? await notifRes.json() : null;
        setMyVendors(Array.isArray(vData.vendors) ? vData.vendors : []);
        if (kpiData?.hasProfile && kpiData?.kpis) {
          setBackendKpis(kpiData.kpis);
        }
        if (typeof notifData?.unread === "number") {
          setUnreadNotifications(notifData.unread);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <section className="card" style={{ padding: "32px", textAlign: "center" }}>
        <p className="muted">Loading vendor dashboard...</p>
      </section>
    );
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
  };
  const handledCount = inq.respondedCount + inq.confirmedCount + inq.declinedCount;
  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className={`vendor-dashboard-layout${sidebarCollapsed ? " is-collapsed" : ""}`}>
      <VendorSidebar appStatusKey={appStatusKey} unreadNotifications={unreadNotifications} collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed((value) => !value)} />
      <div className="vendor-dashboard-content"><div className="page-stack">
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
                  {backendKpis.directoryRank.totalInCategory} · Overall:{" "}
                  <strong>#{backendKpis.directoryRank.overallRank}</strong> /{" "}
                  {backendKpis.directoryRank.totalVendors}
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

      </div></div></div>
  );
}
