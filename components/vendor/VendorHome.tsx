"use client";

import React, { useEffect, useState } from "react";
import { Link, useRouter } from "@/lib/nav";
import {
  ArrowRight,
  Award,
  Bell,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  MessageCircle,
  Settings,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatDate, formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, ListState, type FormStatus } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { DemoNotice, Heading, localCategory, useListLoading } from "./shared";

interface VendorBackendKpis {
  vendorId: string;
  vendorName: string;
  directoryRank: {
    overallRank: number;
    totalVendors: number;
    categoryRank: number;
    totalInCategory: number;
    category: string;
    area: string;
  };
  visibility: {
    verified: boolean;
    boostStatus: string;
    boostScore: number;
    boostDaysRemaining: number | null;
  };
  billing: {
    subscriptionStatus: string;
    renewalDaysRemaining: number | null;
    annualFeeEtb: number;
    openStatementsCount: number;
    openStatementsEtb: number;
    overdueStatementsCount: number;
    overdueStatementsEtb: number;
    settledPaymentsEtb: number;
  };
}

export function VendorHome() {
  const { locale, inquiries, fees, vendors, previewVendorId } = useDemo();
  const [backendKpis, setBackendKpis] = useState<VendorBackendKpis | null>(null);

  useEffect(() => {
    fetch("/api/vendors/me/kpis")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.hasProfile && data?.kpis) {
          setBackendKpis(data.kpis);
        }
      })
      .catch(() => {});
  }, []);

  const vendor = vendors.find((item) => item.id === previewVendorId);
  const applicationStatus =
    vendor?.applicationStatus || (vendor?.status === "Active" ? "Approved" : "Pending");
  const mine = inquiries.filter((item) => item.vendorId === previewVendorId);
  const myFees = fees.filter((fee) => fee.vendorId === previewVendorId);

  const newCount = mine.filter((item) => item.status === "New").length;
  const respondedCount = mine.filter((item) => item.status === "Responded").length;
  const confirmedCount = mine.filter((item) => item.status === "Confirmed").length;
  const declinedCount = mine.filter((item) => item.status === "Declined").length;
  const decidedOrActive = respondedCount + confirmedCount + declinedCount;
  const conversionRatePct =
    mine.length > 0 ? Math.round((confirmedCount / mine.length) * 100) : 0;

  const todayIso = new Date().toISOString().slice(0, 10);
  const upcomingDatesCount = mine.filter(
    (item) => item.status === "Confirmed" && item.eventDate >= todayIso
  ).length;
  const outstandingDemo = myFees
    .filter((fee) => fee.status === "Outstanding")
    .reduce((sum, fee) => sum + fee.amount, 0);

  return (
    <div className="page-stack">
      <Heading
        title={t("vendorDashboard", locale)}
        description={`${backendKpis?.vendorName || vendor?.name || ""} · ${localCategory(
          backendKpis?.directoryRank.category || vendor?.category || "",
          locale
        )}`}
      />

      <section className="dashboard-hero" aria-label={t("newInquiries", locale)}>
        <div className="dashboard-hero-figure">
          <span className="dashboard-hero-number">{formatNumber(newCount, locale)}</span>
          <span className="dashboard-hero-label">{t("newInquiries", locale)}</span>
        </div>
      </section>

      {/* Role-Specific Vendor KPI Dashboard */}
      <section className="kpi-band-stack" aria-label="Vendor Performance KPIs">
        <div className="kpi-grid-4">
          <article className="kpi-metric-card accent-teal">
            <div className="kpi-metric-label">
              <span>Lead Funnel &amp; Acceptance</span>
              <TrendingUp size={14} aria-hidden="true" />
            </div>
            <div className="kpi-metric-value">{conversionRatePct}% converted</div>
            <div className="kpi-metric-sub">
              New unanswered: <strong>{formatNumber(newCount, locale)}</strong> · Active threads:{" "}
              <strong>{formatNumber(respondedCount, locale)}</strong>
              <br />
              Confirmed: <strong>{formatNumber(confirmedCount, locale)}</strong> · Total leads:{" "}
              {formatNumber(mine.length, locale)} ({decidedOrActive} handled)
            </div>
          </article>

          <article className="kpi-metric-card accent-teal">
            <div className="kpi-metric-label">
              <span>Upcoming Confirmed Dates</span>
              <CalendarDays size={14} aria-hidden="true" />
            </div>
            <div className="kpi-metric-value">{formatNumber(upcomingDatesCount, locale)} events</div>
            <div className="kpi-metric-sub">
              Confirmed active calendar events ahead of {todayIso} · Declined:{" "}
              <strong>{formatNumber(declinedCount, locale)}</strong>
            </div>
          </article>

          <article className="kpi-metric-card accent-gold">
            <div className="kpi-metric-label">
              <span>Directory Visibility &amp; Rank</span>
              <Award size={14} aria-hidden="true" />
            </div>
            <div className="kpi-metric-value">
              {backendKpis
                ? `#${backendKpis.directoryRank.categoryRank} in ${localCategory(
                    backendKpis.directoryRank.category,
                    locale
                  )}`
                : vendor?.area || "Standard"}
            </div>
            <div className="kpi-metric-sub">
              {backendKpis ? (
                <>
                  Category: <strong>#{backendKpis.directoryRank.categoryRank}</strong> /{" "}
                  {backendKpis.directoryRank.totalInCategory} · Overall:{" "}
                  <strong>#{backendKpis.directoryRank.overallRank}</strong> /{" "}
                  {backendKpis.directoryRank.totalVendors}
                  <br />
                  {backendKpis.visibility.verified ? "Verified Partner" : "Unverified"} ·{" "}
                  {backendKpis.visibility.boostStatus === "boosted"
                    ? `Boosted (${backendKpis.visibility.boostDaysRemaining ?? 0}d left)`
                    : "Standard placement"}
                </>
              ) : (
                <>Area: {vendor?.area || "Addis Ababa"} · Complete live sign-in for live ranking metrics</>
              )}
            </div>
          </article>

          <article className="kpi-metric-card accent-amber">
            <div className="kpi-metric-label">
              <span>Billing &amp; Subscription</span>
              <ShieldCheck size={14} aria-hidden="true" />
            </div>
            <div className="kpi-metric-value">
              {backendKpis
                ? formatETB(backendKpis.billing.openStatementsEtb, locale)
                : formatETB(outstandingDemo, locale)}
            </div>
            <div className="kpi-metric-sub">
              {backendKpis ? (
                <>
                  Sub: <strong>{backendKpis.billing.subscriptionStatus.replace(/_/g, " ")}</strong>
                  {backendKpis.billing.renewalDaysRemaining !== null
                    ? ` (${backendKpis.billing.renewalDaysRemaining}d left)`
                    : ""}
                  <br />
                  Open stmts: <strong>{backendKpis.billing.openStatementsCount}</strong> · Overdue:{" "}
                  <strong
                    style={{
                      color: backendKpis.billing.overdueStatementsCount > 0 ? "#b91c1c" : "inherit",
                    }}
                  >
                    {backendKpis.billing.overdueStatementsCount}
                  </strong>{" "}
                  · Settled: {formatETB(backendKpis.billing.settledPaymentsEtb, locale)}
                </>
              ) : (
                <>Open sample fee balance: {formatETB(outstandingDemo, locale)}</>
              )}
            </div>
          </article>
        </div>
      </section>

      <div className="stats-grid">
        <article className="card stat-card">
          <span>{t("newInquiries", locale)}</span>
          <strong>{formatNumber(newCount, locale)}</strong>
          <MessageCircle aria-hidden="true" />
        </article>
        <article className="card stat-card">
          <span>{t("confirmedBookings", locale)}</span>
          <strong>{formatNumber(confirmedCount, locale)}</strong>
          <CheckCircle2 aria-hidden="true" />
        </article>
        <article className="card stat-card">
          <span>{t("feesDue", locale)}</span>
          <strong>
            {formatETB(backendKpis ? backendKpis.billing.openStatementsEtb : outstandingDemo, locale)}
          </strong>
          <CircleDollarSign aria-hidden="true" />
        </article>
      </div>

      <div className="quick-links">
        <Link className="card quick-link" href="/vendor/inquiries">
          <MessageCircle aria-hidden="true" />
          <span>
            <strong>{t("inquiries", locale)}</strong>
            <small>{t("reviewVendorInquiries", locale)}</small>
          </span>
          <ArrowRight aria-hidden="true" />
        </Link>
        <Link className="card quick-link" href="/vendor/fee-statements">
          <CircleDollarSign aria-hidden="true" />
          <span>
            <strong>{t("feeStatements", locale)}</strong>
            <small>{t("viewSampleStatements", locale)}</small>
          </span>
          <ArrowRight aria-hidden="true" />
        </Link>
        <Link className="card quick-link" href="/vendor/profile">
          <MessageCircle aria-hidden="true" />
          <span>
            <strong>{t("vendorListingEditorTitle", locale)}</strong>
            <small>{t("vendorListingEditorHelp", locale)}</small>
          </span>
          <ArrowRight aria-hidden="true" />
        </Link>
        <Link className="card quick-link" href="/vendor/application">
          <CheckCircle2 aria-hidden="true" />
          <span>
            <strong>{t("applicationStatus", locale)}</strong>
            <small>
              {t(
                applicationStatus === "Needs changes" ? "needsChanges" : applicationStatus.toLowerCase(),
                locale
              )}
            </small>
          </span>
          <ArrowRight aria-hidden="true" />
        </Link>
        <Link className="card quick-link" href="/vendor/listing-preview">
          <ArrowRight aria-hidden="true" />
          <span>
            <strong>{t("vendorPreviewTitle", locale)}</strong>
            <small>{t("vendorListingEditorHelp", locale)}</small>
          </span>
          <ArrowRight aria-hidden="true" />
        </Link>
        <Link className="card quick-link" href="/vendor/notifications">
          <Bell aria-hidden="true" />
          <span>
            <strong>{t("notificationsTitle", locale)}</strong>
            <small>{t("sampleStaticContent", locale)}</small>
          </span>
          <ArrowRight aria-hidden="true" />
        </Link>
        <Link className="card quick-link" href="/vendor/settings">
          <Settings aria-hidden="true" />
          <span>
            <strong>{t("vendorAccountSettingsTitle", locale)}</strong>
            <small>{t("vendorNotificationSettings", locale)}</small>
          </span>
          <ArrowRight aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

export function VendorSignInPreview() {
  const { locale, setRole } = useDemo();
  const router = useRouter();
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("0911000000");
  const [otp, setOtp] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === "phone") {
      if (!/^(?:09\d{8}|\+2519\d{8})$/.test(phone.replace(/\s/g, ""))) {
        setError(t("vPhoneError", locale));
        setStatus("error");
        setMessage(t("fixFields", locale));
        return;
      }
      setError("");
      setStatus("loading");
      setMessage("");
      window.setTimeout(() => {
        setStep("otp");
        setStatus("success");
        setMessage(t("vDemoOtpNote", locale));
      }, 240);
      return;
    }
    if (otp !== "246810") {
      setError(t("vOtpError", locale));
      setStatus("error");
      setMessage(t("failedTry", locale));
      return;
    }
    setError("");
    setStatus("loading");
    setMessage("");
    window.setTimeout(() => {
      setRole("vendor");
      setStatus("success");
      setMessage(t("vSignInSuccess", locale));
      window.setTimeout(() => router.push("/vendor"), 250);
    }, 240);
  }

  return (
    <div className="page-stack narrow-form">
      <Heading title={t("vSignInTitle", locale)} description={t("vSignInDescription", locale)} />
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card" onSubmit={send} noValidate>
          {step === "phone" ? (
            <>
              <label className="label" htmlFor="vendor-phone">
                {t("vPhoneLabel", locale)}
              </label>
              <input
                id="vendor-phone"
                className={`field ${error ? "field-error" : ""}`}
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                aria-invalid={!!error}
                aria-describedby={error ? "vendor-phone-error" : undefined}
              />
              {error && (
                <p id="vendor-phone-error" className="field-error-text">
                  {error}
                </p>
              )}
              <p className="small-note">{t("vSignInDescription", locale)}</p>
              <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
                {t("vContinue", locale)} <ArrowRight size={15} aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              <label className="label" htmlFor="vendor-otp">
                {t("vOtpLabel", locale)}
              </label>
              <input
                id="vendor-otp"
                className={`field ${error ? "field-error" : ""}`}
                inputMode="numeric"
                autoComplete="one-time-code"
                value={otp}
                onChange={(event) => setOtp(event.target.value)}
                aria-invalid={!!error}
                aria-describedby={error ? "vendor-otp-error" : "vendor-demo-otp-note"}
              />
              {error && (
                <p id="vendor-otp-error" className="field-error-text">
                  {error}
                </p>
              )}
              <p id="vendor-demo-otp-note" className="inline-notice">
                {t("vDemoOtpNote", locale)} <strong>{t("vOtpExample", locale)}</strong>
              </p>
              <div className="form-actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() => {
                    setStep("phone");
                    setStatus("idle");
                    setMessage("");
                    setError("");
                  }}
                >
                  {t("back", locale)}
                </button>
                <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
                  {t("vVerify", locale)}
                </button>
              </div>
            </>
          )}
        </form>
      </FormState>
    </div>
  );
}

export function AdminRevenueScreen() {
  const { locale, fees, vendors } = useDemo();
  const loading = useListLoading();
  const outstanding = fees
    .filter((fee) => fee.status === "Outstanding")
    .reduce((sum, fee) => sum + fee.amount, 0);
  const collected = fees
    .filter((fee) => fee.status === "Paid")
    .reduce((sum, fee) => sum + fee.amount, 0);
  const total = fees.reduce((sum, fee) => sum + fee.amount, 0);
  return (
    <div className="page-stack">
      <Heading title={t("adminRevenueTitle", locale)} description={t("adminRevenueDescription", locale)} />
      <DemoNotice />
      <div className="stats-grid">
        <article className="card stat-card">
          <span>{t("revenueBilled", locale)}</span>
          <strong>{formatETB(total, locale)}</strong>
          <CircleDollarSign aria-hidden="true" />
        </article>
        <article className="card stat-card">
          <span>{t("revenueCollected", locale)}</span>
          <strong>{formatETB(collected, locale)}</strong>
          <CheckCircle2 aria-hidden="true" />
        </article>
        <article className="card stat-card">
          <span>{t("revenueOutstanding", locale)}</span>
          <strong>{formatETB(outstanding, locale)}</strong>
          <CircleDollarSign aria-hidden="true" />
        </article>
      </div>
      <ListState locale={locale} items={fees.length} loading={loading} noResults={false} emptyKey="noFees">
        <div className="stacked-list">
          {fees.map((fee) => (
            <article className="card fee-row" key={fee.id}>
              <div>
                <p className="eyebrow">
                  {t("sample", locale)} · {formatDate(fee.date, locale)}
                </p>
                <h2>
                  {t("feeStatement", locale)} · {fee.id}
                </h2>
                <p className="muted">
                  {vendors.find((item) => item.id === fee.vendorId)?.name || t("vendor", locale)} ·{" "}
                  {t("inquiry", locale)} {fee.inquiryId}
                </p>
              </div>
              <div className="fee-row-side">
                <StatusBadge status={fee.status} locale={locale} />
                <strong>{formatETB(fee.amount, locale)}</strong>
              </div>
            </article>
          ))}
        </div>
      </ListState>
    </div>
  );
}
