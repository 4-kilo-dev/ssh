"use client";

import React, { useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import { ArrowLeft } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatDate, formatETB } from "@/lib/format";
import { t } from "@/lib/i18n";
import { ListState } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { DemoNotice, Heading, useListLoading } from "./shared";

export function VendorFeeStatements() {
  const { locale, fees, previewVendorId } = useDemo();
  const loading = useListLoading();
  const [statusFilter, setStatusFilter] = useState("");
  const [serverStatements, setServerStatements] = useState<any[] | null>(null);
  const [serverSubscriptions, setServerSubscriptions] = useState<any[]>([]);
  const [platformSettings, setPlatformSettings] = useState<any>(null);
  const [myVendors, setMyVendors] = useState<any[]>([]);
  const [payPurpose, setPayPurpose] = useState<
    "annual_subscription" | "premium_boost" | "fee_statement"
  >("annual_subscription");
  const [targetStatementId, setTargetStatementId] = useState("");
  const [payProvider, setPayProvider] = useState<"telebirr" | "cbe">("telebirr");
  const [payRef, setPayRef] = useState("");
  const [payFeedback, setPayFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  const loadVendorBilling = async () => {
    try {
      const [stRes, subRes, setRes, venRes] = await Promise.all([
        fetch("/api/fee-statements"),
        fetch("/api/subscriptions"),
        fetch("/api/admin/settlement-settings"),
        fetch("/api/vendors?mine=true"),
      ]);
      if (stRes.ok && subRes.ok) {
        const stData = await stRes.json();
        const subData = await subRes.json();
        setServerStatements(Array.isArray(stData.statements) ? stData.statements : []);
        setServerSubscriptions(Array.isArray(subData.subscriptions) ? subData.subscriptions : []);
      }
      if (setRes.ok) setPlatformSettings((await setRes.json()).settings || null);
      if (venRes.ok) {
        const venData = await venRes.json();
        setMyVendors(Array.isArray(venData.vendors) ? venData.vendors : []);
      }
    } catch {
      /* Fallback to demo statements when unauthenticated. */
    }
  };

  useEffect(() => {
    loadVendorBilling();
  }, []);

  async function submitVendorPayment(e: React.FormEvent) {
    e.preventDefault();
    const vendorId = myVendors[0]?.id;
    if (!vendorId) {
      setPayFeedback({ type: "error", text: "Sign in as the vendor owner to submit billing payments." });
      return;
    }
    setPayFeedback(null);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: payPurpose,
          provider: payProvider,
          partnerType: "vendor",
          partnerId: vendorId,
          targetReferenceId: payPurpose === "fee_statement" ? targetStatementId : undefined,
          referenceCode: payRef.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Payment submission failed");
      setPayRef("");
      setPayFeedback({
        type: "success",
        text: `Transfer reference '${data.payment.referenceCode}' submitted for Yabota verification.`,
      });
      loadVendorBilling();
    } catch (err: unknown) {
      setPayFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Payment submission failed",
      });
    }
  }

  if (serverStatements !== null && myVendors.length > 0) {
    const sub = serverSubscriptions[0] || null;
    return (
      <div className="page-stack">
        <Heading
          title={t("feeStatements", locale)}
          description="Subscriptions, fee statements, and optional boost billing."
        />

        <div className="kpi-grid-2">
          <section className="card" style={{ display: "grid", gap: "8px" }}>
            <h2>Annual Subscription &amp; Receiving Details</h2>
            <p>
              Status: <strong>{sub ? sub.status.replace(/_/g, " ") : "onboarding grace"}</strong> · Annual
              Fee:{" "}
              <strong>
                {formatETB(sub?.annualFeeEtb ?? platformSettings?.annualVendorSubscriptionEtb ?? 6000, locale)}
              </strong>
              {sub?.currentPeriodEnd
                ? ` · Period Ends: ${new Date(sub.currentPeriodEnd).toLocaleDateString()}`
                : ""}
            </p>
            {platformSettings && (
              <p className="small-note">
                Pay Yabota via Telebirr Merchant <code>{platformSettings.platformTelebirrMerchantCode}</code> (
                {platformSettings.platformTelebirrPhone}) or CBE{" "}
                <code>{platformSettings.platformCbeAccountNumber}</code> ({platformSettings.platformCbeAccountHolder}
                ).
              </p>
            )}
          </section>

          <form className="card form-card" onSubmit={submitVendorPayment}>
            <h2>Submit Subscription, Statement or Boost Payment</h2>
            {payFeedback && (
              <div className={payFeedback.type === "error" ? "error-message" : "success-message"}>
                {payFeedback.text}
              </div>
            )}
            <div className="form-grid-2col">
              <div>
                <label className="label" htmlFor="vendor-pay-purpose">
                  Payment For
                </label>
                <select
                  id="vendor-pay-purpose"
                  className="field"
                  value={payPurpose}
                  onChange={(e) =>
                    setPayPurpose(e.target.value as "annual_subscription" | "premium_boost" | "fee_statement")
                  }
                >
                  <option value="annual_subscription">
                    Annual Subscription (
                    {formatETB(platformSettings?.annualVendorSubscriptionEtb ?? 6000, locale)})
                  </option>
                  <option value="premium_boost">
                    Optional Premium Boost ({formatETB(platformSettings?.premiumBoostPriceEtb ?? 2500, locale)} /{" "}
                    {platformSettings?.premiumBoostDurationDays ?? 30}d)
                  </option>
                  {serverStatements.some((s) => s.status === "open" || s.status === "overdue") && (
                    <option value="fee_statement">Pay Open Fee Statement</option>
                  )}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="vendor-pay-provider">
                  Method
                </label>
                <select
                  id="vendor-pay-provider"
                  className="field"
                  value={payProvider}
                  onChange={(e) => setPayProvider(e.target.value as "telebirr" | "cbe")}
                >
                  <option value="telebirr">Telebirr</option>
                  <option value="cbe">CBE Bank Transfer</option>
                </select>
              </div>
              {payPurpose === "fee_statement" && (
                <div className="form-grid-full">
                  <label className="label" htmlFor="vendor-stmt-select">
                    Fee Statement
                  </label>
                  <select
                    id="vendor-stmt-select"
                    className="field"
                    value={targetStatementId}
                    onChange={(e) => setTargetStatementId(e.target.value)}
                    required
                  >
                    <option value="">Select statement...</option>
                    {serverStatements
                      .filter((s) => s.status === "open" || s.status === "overdue")
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.id.slice(0, 8)} · {formatETB(s.totalAmountEtb - s.paidAmountEtb, locale)}
                        </option>
                      ))}
                  </select>
                </div>
              )}
              <div className="form-grid-full">
                <label className="label" htmlFor="vendor-pay-ref">
                  Transfer Reference / FT Code
                </label>
                <input
                  id="vendor-pay-ref"
                  className="field"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="e.g. FT26330..."
                  required
                />
              </div>
              <div className="form-grid-full">
                <button className="btn btn-primary" type="submit">
                  Submit Transfer Reference
                </button>
              </div>
            </div>
          </form>
        </div>

        <section className="card">
          <h2>Fee Statements ({serverStatements.length})</h2>
          {serverStatements.length === 0 ? (
            <p className="muted">No fee statements issued yet.</p>
          ) : (
            <div className="stacked-list">
              {serverStatements.map((s) => (
                <article className="card fee-row" key={s.id}>
                  <div>
                    <p className="eyebrow">
                      {new Date(s.periodStart).toLocaleDateString()} –{" "}
                      {new Date(s.periodEnd).toLocaleDateString()}
                    </p>
                    <h3>{s.partnerName || "Fee Statement"}</h3>
                    {s.notes && <p className="muted">{s.notes}</p>}
                  </div>
                  <div className="fee-row-side">
                    <StatusBadge
                      status={s.status === "paid" ? "Paid" : s.status === "waived" ? "Waived" : "Outstanding"}
                      locale={locale}
                    />
                    <strong>{formatETB(s.totalAmountEtb, locale)}</strong>
                    {(s.status === "open" || s.status === "overdue") && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          setPayPurpose("fee_statement");
                          setTargetStatementId(s.id);
                        }}
                      >
                        Select to Pay
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  const mine = fees
    .filter((fee) => fee.vendorId === previewVendorId)
    .filter((fee) => !statusFilter || fee.status === statusFilter);

  return (
    <div className="page-stack">
      <Heading title={t("feeStatements", locale)} description={t("sampleStatementsHelp", locale)} />
      <DemoNotice />
      <div className="list-filters">
        <label className="label" htmlFor="fee-status">
          {t("feeStatus", locale)}
        </label>
        <select
          id="fee-status"
          className="field"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">{t("all", locale)}</option>
          {["Outstanding", "Paid", "Waived"].map((value) => (
            <option key={value} value={value}>
              {t(value.toLowerCase(), locale)}
            </option>
          ))}
        </select>
      </div>
      <ListState locale={locale} items={mine.length} loading={loading} noResults={Boolean(statusFilter)} emptyKey="noFees">
        <div className="stacked-list">
          {mine.map((fee) => (
            <article className="card fee-row" key={fee.id}>
              <div>
                <p className="eyebrow">
                  {t("sample", locale)} · {formatDate(fee.date, locale)}
                </p>
                <h2>
                  {t("feeStatement", locale)} · {fee.id}
                </h2>
                <p className="muted">
                  {t("inquiry", locale)} {fee.inquiryId}
                </p>
              </div>
              <div className="fee-row-side">
                <StatusBadge status={fee.status} locale={locale} />
                <strong>{formatETB(fee.amount, locale)}</strong>
                <Link className="btn btn-secondary" href={`/vendor/fee-statements/${fee.id}`}>
                  {t("viewDetails", locale)}
                </Link>
              </div>
            </article>
          ))}
        </div>
      </ListState>
    </div>
  );
}

export function VendorFeeStatementDetail({ statementId }: { statementId: string }) {
  const { locale, fees, inquiries, vendors, previewVendorId } = useDemo();
  const fee = fees.find((item) => item.id === statementId && item.vendorId === previewVendorId);
  if (!fee) {
    return (
      <section className="card">
        <DemoNotice />
        <h1>{t("feeNotFound", locale)}</h1>
        <Link className="btn btn-secondary" href="/vendor/fee-statements">
          {t("feeStatements", locale)}
        </Link>
      </section>
    );
  }
  const inquiry = inquiries.find((item) => item.id === fee.inquiryId);
  return (
    <div className="page-stack">
      <div className="breadcrumbs">
        <Link href="/vendor/fee-statements">{t("feeStatements", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{fee.id}</span>
      </div>
      <DemoNotice />
      <section className="card fee-detail-card">
        <div className="card-title-row">
          <div>
            <p className="eyebrow">
              {t("sample", locale)} · {t("feeStatement", locale)}
            </p>
            <h1>{fee.id}</h1>
          </div>
          <StatusBadge status={fee.status} locale={locale} />
        </div>
        <dl className="detail-list">
          <div>
            <dt>{t("vendor", locale)}</dt>
            <dd>{vendors.find((item) => item.id === fee.vendorId)?.name || "—"}</dd>
          </div>
          <div>
            <dt>{t("inquiry", locale)}</dt>
            <dd>{inquiry?.id || fee.inquiryId}</dd>
          </div>
          <div>
            <dt>{t("date", locale)}</dt>
            <dd>{formatDate(fee.date, locale)}</dd>
          </div>
          <div>
            <dt>{t("feeAmount", locale)}</dt>
            <dd>{formatETB(fee.amount, locale)}</dd>
          </div>
        </dl>
        <p className="inline-notice">
          {t("demoNotice", locale)} · {t("sampleStatement", locale)}
        </p>
        <Link className="btn btn-secondary" href="/vendor/fee-statements">
          <ArrowLeft size={15} aria-hidden="true" />
          {t("back", locale)}
        </Link>
      </section>
    </div>
  );
}
