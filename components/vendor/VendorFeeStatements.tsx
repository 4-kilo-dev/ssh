"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Coins,
  Upload,
  Wallet,
  XCircle,
} from "lucide-react";
import { Link } from "@/lib/nav";
import {
  PLATFORM_PAYMENT_PROVIDERS,
  uploadReceiptFile,
  verifyPaymentTransfer,
} from "@/lib/client-payments";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { useDemo } from "@/lib/store";
import { formatETB } from "@/lib/format";
import { t } from "@/lib/i18n";
import { fetchOwnedVendor, Heading } from "./shared";
import { VendorReceivingAccountsCard } from "./VendorReceivingAccountsCard";
import { VendorCreditLedgerCard } from "./VendorCreditLedgerCard";

export function VendorFeeStatements() {
  const { locale } = useDemo();
  const [loading, setLoading] = useState(true);
  const [vendorId, setVendorId] = useState<string | null>(null);
  const [vendorName, setVendorName] = useState<string>("Vendor");
  const [wallet, setWallet] = useState<any | null>(null);
  const [ledger, setLedger] = useState<any[]>([]);
  const [monetizationConfig, setMonetizationConfig] = useState<any | null>(null);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [subscription, setSubscription] = useState<any | null>(null);
  const [platformSettings, setPlatformSettings] = useState<any | null>(null);

  const [payPurpose, setPayPurpose] = useState<
    "credit_topup" | "annual_subscription" | "premium_boost"
  >("credit_topup");
  const [payProvider, setPayProvider] = useState("telebirr");
  const [payAmountEtb, setPayAmountEtb] = useState("5000");
  const [payRef, setPayRef] = useState("");
  const [payReceiptUrl, setPayReceiptUrl] = useState<string | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(
    null
  );

  const loadBilling = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [owned, creditRes, acctRes, payRes, subRes, setRes] = await Promise.all([
        fetchOwnedVendor(),
        fetch("/api/credits"),
        fetch("/api/receiving-accounts"),
        fetch("/api/payments"),
        fetch("/api/subscriptions"),
        fetch("/api/admin/settlement-settings"),
      ]);

      const activeVendorId = owned?.id ?? null;
      if (owned) {
        setVendorId(owned.id);
        setVendorName(owned.name);
      }

      if (creditRes.ok) {
        const cData = await creditRes.json();
        const wallets = Array.isArray(cData.wallets) ? cData.wallets : [];
        const matched =
          wallets.find(
            (w: any) =>
              w.partnerType === "vendor" && (!activeVendorId || w.partnerId === activeVendorId)
          ) ??
          wallets[0] ??
          null;
        setWallet(matched);
        if (matched) {
          const detailRes = await fetch(
            `/api/credits?partnerType=${matched.partnerType}&partnerId=${encodeURIComponent(
              matched.partnerId
            )}`
          );
          if (detailRes.ok) {
            const det = await detailRes.json();
            setWallet(det.wallet || matched);
            setLedger(Array.isArray(det.ledger) ? det.ledger : []);
            setMonetizationConfig(det.config || null);
          }
        }
      }

      if (acctRes.ok) {
        const a = await acctRes.json();
        setAccounts(Array.isArray(a.accounts) ? a.accounts : []);
      }

      if (payRes.ok) {
        const p = await payRes.json();
        setPayments(Array.isArray(p.payments) ? p.payments : []);
      }

      if (subRes.ok) {
        const s = await subRes.json();
        const subs = Array.isArray(s.subscriptions) ? s.subscriptions : [];
        setSubscription(subs.find((x: any) => x.partnerType === "vendor") ?? subs[0] ?? null);
      }

      if (setRes.ok) {
        const st = await setRes.json();
        setPlatformSettings(st.settings || null);
      }
    } catch {
      // ignore transient
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBilling(false);
  }, [loadBilling]);

  useRealtimeSubscription(["payments", "credits", "vendors"], () => {
    void loadBilling(true);
  });

  const handleVerifyCustomerPayment = async (paymentId: string, action: "approve" | "reject") => {
    setBusyPaymentId(paymentId);
    setFeedback(null);
    try {
      await verifyPaymentTransfer({
        paymentId,
        action,
        rejectionReason: action === "reject" ? "Transfer not received" : undefined,
      });
      setFeedback({
        type: "success",
        text:
          action === "approve"
            ? "Confirmed Paid! Booking is held and commission cut deducted from your wallet."
            : "Customer payment reference rejected.",
      });
      await loadBilling();
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleReceiptUpload = async (file: File) => {
    setUploadingReceipt(true);
    try {
      const url = await uploadReceiptFile(file);
      setPayReceiptUrl(url);
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setUploadingReceipt(false);
    }
  };

  const submitVendorPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payReceiptUrl) {
      setFeedback({
        type: "error",
        text: "Upload a receipt screenshot before submitting your transfer.",
      });
      return;
    }
    setFeedback(null);
    const partnerId = vendorId || subscription?.partnerId;
    if (!partnerId) {
      setFeedback({ type: "error", text: "Create your vendor profile first." });
      return;
    }

    const amountEtb =
      payPurpose === "credit_topup"
        ? Math.max(1, Math.round(Number(payAmountEtb || 0)))
        : payPurpose === "annual_subscription"
          ? Number(platformSettings?.annualVendorSubscriptionEtb ?? 6000)
          : Number(platformSettings?.premiumBoostPriceEtb ?? 2500);

    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: payPurpose,
          provider: payProvider,
          partnerType: "vendor",
          partnerId,
          amountEtb,
          referenceCode: payRef.trim() || undefined,
          receiptImageUrl: payReceiptUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit payment");
      setPayRef("");
      setPayReceiptUrl(null);
      setFeedback({
        type: "success",
        text: `Payment reference '${data.payment.referenceCode}' submitted for Addis Gathering Ops verification.`,
      });
      await loadBilling();
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    }
  };

  if (loading) {
    return <LoadingSkeleton label="Loading credits wallet & billing…" rows={5} compact />;
  }

  const relistingFloorEtb = platformSettings?.relistingFloorEtb ?? 3000;
  const minTopupEtb = platformSettings?.minCreditTopupEtb ?? 1000;
  const balanceEtb = wallet?.balanceEtb ?? 0;
  const isListed = Boolean(wallet ? wallet.isCreditListed && balanceEtb > 0 : true);
  const topupNeeded = Math.max(minTopupEtb, relistingFloorEtb - balanceEtb);
  const pendingCustomerTransfers = payments.filter(
    (p) =>
      p.status === "pending_verification" &&
      (p.purpose === "booking_deposit" ||
        p.purpose === "booking_balance" ||
        p.purpose === "booking_full" ||
        p.purpose === "vendor_deal_payment")
  );
  const subStatusRaw = subscription
    ? String(subscription.effectiveStatus || subscription.status)
    : "onboarding_grace";
  const subIsHealthy = subStatusRaw === "active" || subStatusRaw === "onboarding_grace";

  return (
    <div className="adm-bento vnd-stack vendor-content-page vendor-billing-page">
      <Heading
        title="Payments & Wallet"
        description={`${vendorName} · Direct customer transfers, prepaid commission credits, and annual subscription.`}
      />

      {feedback && (
        <div
          className={`vnd-banner ${feedback.type === "error" ? "is-error" : "is-success"}`}
          role="status"
        >
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="adm-bento-12">
        <section className="adm-col-6 adm-panel vnd-stack">
          <div className="adm-panel-head">
            <div>
              <h2 className="adm-panel-title">
                <Wallet size={16} style={{ color: "var(--adm-accent)" }} aria-hidden="true" />
                Commission Credit Wallet
              </h2>
              <p className="adm-panel-sub">Prepaid balance deducted when deals confirm</p>
            </div>
            <span className={`adm-pill ${isListed ? "adm-pill-success" : "adm-pill-danger"}`}>
              {isListed ? "Listed" : "Paused"}
            </span>
          </div>

          <div className={`adm-mono vnd-wallet-balance ${!isListed ? "is-danger" : ""}`}>
            {formatETB(balanceEtb, locale)}
          </div>

          <div className="mgr-stat-trio">
            <div className="mgr-stat-cell">
              <span className="mgr-stat-label">Starter Grant</span>
              <strong className="adm-mono mgr-stat-value">
                {formatETB(wallet?.promoGrantedEtb ?? 0, locale)}
              </strong>
            </div>
            <div className="mgr-stat-cell">
              <span className="mgr-stat-label">Top-Ups</span>
              <strong className="adm-mono mgr-stat-value">
                {formatETB(wallet?.totalTopupEtb ?? 0, locale)}
              </strong>
            </div>
            <div className="mgr-stat-cell">
              <span className="mgr-stat-label">Deducted</span>
              <strong className="adm-mono mgr-stat-value">
                {formatETB(wallet?.totalCommissionDeductedEtb ?? 0, locale)}
              </strong>
            </div>
          </div>

          {monetizationConfig && (
            <p className="vnd-muted" style={{ margin: 0 }}>
              Active cut:{" "}
              <strong className="vnd-tabular">
                {monetizationConfig.commissionValue}
                {monetizationConfig.commissionType === "percentage" ? "%" : " ETB"}
              </strong>{" "}
              · Minimum agreed floor:{" "}
              <strong className="vnd-tabular">{monetizationConfig.minPriceFloorPct}%</strong>
            </p>
          )}

          {!isListed && (
            <div className="vnd-banner is-error">
              <div className="vnd-banner-main">
                <AlertTriangle size={15} className="vnd-banner-icon" aria-hidden="true" />
                <span>
                  Top up at least {formatETB(topupNeeded, locale)} to reach the{" "}
                  <span className="vnd-tabular">ETB {relistingFloorEtb.toLocaleString()}</span>{" "}
                  relisting floor.
                </span>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setPayPurpose("credit_topup");
                  setPayAmountEtb(String(topupNeeded));
                }}
              >
                Pre-fill ETB {topupNeeded.toLocaleString()}
              </button>
            </div>
          )}
        </section>

        <section className="adm-col-6 adm-panel vnd-stack">
          <div className="adm-panel-head">
            <div>
              <h2 className="adm-panel-title">Subscription &amp; Platform Accounts</h2>
              <p className="adm-panel-sub">Annual fee and Addis Gathering transfer details</p>
            </div>
            <span className={`adm-pill ${subIsHealthy ? "adm-pill-accent" : "adm-pill-warning"}`}>
              {subStatusRaw.replace(/_/g, " ")}
            </span>
          </div>

          <div className="vnd-kv-list">
            <div className="vnd-kv-row">
              <span className="vnd-kv-label">Annual fee</span>
              <span className="vnd-kv-value vnd-tabular">
                {formatETB(
                  subscription?.annualFeeEtb ??
                    platformSettings?.annualVendorSubscriptionEtb ??
                    6000,
                  locale
                )}
              </span>
            </div>
            <div className="vnd-kv-row">
              <span className="vnd-kv-label">Current period ends</span>
              <span className="vnd-kv-value vnd-tabular">
                {subscription?.currentPeriodEnd
                  ? new Date(subscription.currentPeriodEnd).toLocaleDateString()
                  : "Onboarding grace"}
              </span>
            </div>
          </div>

          {platformSettings && (
            <div className="vnd-platform-box">
              <strong>Pay Addis Gathering via:</strong>
              <span>
                Telebirr Merchant <code>{platformSettings.platformTelebirrMerchantCode}</code> (
                {platformSettings.platformTelebirrPhone})
              </span>
              <span>
                CBE <code>{platformSettings.platformCbeAccountNumber}</code> (
                {platformSettings.platformCbeAccountHolder})
              </span>
            </div>
          )}
        </section>
      </div>

      {pendingCustomerTransfers.length > 0 && (
        <section className="vnd-pending-box" aria-label="Pending customer transfers">
          <h2 className="vnd-pending-head">
            <Coins size={17} aria-hidden="true" />
            Pending Customer Transfers ({pendingCustomerTransfers.length})
          </h2>
          {pendingCustomerTransfers.map((p) => (
            <div key={p.id} className="vnd-pending-row">
              <div>
                <strong className="vnd-tabular">{formatETB(p.amountEtb, locale)}</strong> (
                {String(p.provider).toUpperCase()}) · Ref: <code>{p.referenceCode}</code> · Agreed
                Total:{" "}
                <span className="vnd-tabular">
                  {formatETB(p.agreedTotalEtb ?? p.amountEtb, locale)}
                </span>
                {p.receiptImageUrl && (
                  <>
                    {" · "}
                    <ReceiptPreviewLink url={p.receiptImageUrl} label="Receipt" />
                  </>
                )}
              </div>
              <div className="vnd-pending-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busyPaymentId === p.id}
                  onClick={() => handleVerifyCustomerPayment(p.id, "approve")}
                >
                  <CheckCircle2 size={14} aria-hidden="true" /> Confirm Paid
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busyPaymentId === p.id}
                  onClick={() => handleVerifyCustomerPayment(p.id, "reject")}
                >
                  <XCircle size={14} aria-hidden="true" /> Reject
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="adm-bento-12">
        <VendorReceivingAccountsCard
          vendorId={vendorId}
          accounts={accounts}
          onSaved={() => loadBilling()}
          onFeedback={setFeedback}
        />

        <form className="adm-col-6 adm-panel vnd-stack" onSubmit={submitVendorPayment}>
          <div className="adm-panel-head">
            <div>
              <h2 className="adm-panel-title">Submit Transfer to Addis Gathering</h2>
              <p className="adm-panel-sub">Top up credits, renew subscription, or feature listing</p>
            </div>
          </div>

          <div className="vnd-form-grid">
            <div>
              <label className="label" htmlFor="vendor-pay-purpose">
                Payment For
              </label>
              <select
                id="vendor-pay-purpose"
                className="field"
                value={payPurpose}
                onChange={(e) => setPayPurpose(e.target.value as any)}
              >
                <option value="credit_topup">
                  Credit Wallet Top-Up (Min {formatETB(minTopupEtb, locale)})
                </option>
                <option value="annual_subscription">
                  Annual Subscription (
                  {formatETB(platformSettings?.annualVendorSubscriptionEtb ?? 6000, locale)})
                </option>
                <option value="premium_boost">
                  Featured Boost (
                  {formatETB(platformSettings?.premiumBoostPriceEtb ?? 2500, locale)})
                </option>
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
                onChange={(e) => setPayProvider(e.target.value)}
              >
                {PLATFORM_PAYMENT_PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            {payPurpose === "credit_topup" && (
              <div>
                <label className="label" htmlFor="vendor-pay-amount">
                  Amount (ETB)
                </label>
                <input
                  id="vendor-pay-amount"
                  type="number"
                  min={minTopupEtb}
                  className="field"
                  value={payAmountEtb}
                  onChange={(e) => setPayAmountEtb(e.target.value)}
                  required
                />
              </div>
            )}
            <div className={payPurpose === "credit_topup" ? "" : "vnd-form-full"}>
              <label className="label" htmlFor="vendor-pay-ref">
                Transfer Reference / FT Code (optional)
              </label>
              <input
                id="vendor-pay-ref"
                className="field"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="e.g. FT26330..."
              />
            </div>
            <div
              className="vnd-form-full"
              style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}
            >
              <label className="btn btn-secondary vnd-upload-label">
                <Upload size={14} aria-hidden="true" />
                {uploadingReceipt
                  ? "Uploading..."
                  : payReceiptUrl
                    ? "Receipt Uploaded"
                    : "Upload Receipt *"}
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleReceiptUpload(f);
                  }}
                />
              </label>
              {payReceiptUrl && <ReceiptPreviewLink url={payReceiptUrl} label="Preview receipt" />}
            </div>
            <div className="vnd-form-full">
              <button
                className="btn btn-primary"
                type="submit"
                disabled={uploadingReceipt || !payReceiptUrl}
              >
                Submit Transfer Reference
              </button>
            </div>
          </div>
        </form>
      </div>

      <VendorCreditLedgerCard ledger={ledger} locale={locale} />
    </div>
  );
}

export function VendorFeeStatementDetail({ statementId }: { statementId: string }) {
  const { locale } = useDemo();
  const [loading, setLoading] = useState(true);
  const [entry, setEntry] = useState<any | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/payments")
      .then((res) => (res.ok ? res.json() : { payments: [] }))
      .then((data) => {
        if (!cancelled) {
          const list = Array.isArray(data.payments) ? data.payments : [];
          setEntry(list.find((p: any) => p.id === statementId) ?? null);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [statementId]);

  if (loading) {
    return <LoadingSkeleton label="Loading billing record…" rows={4} compact />;
  }

  return (
    <div className="adm-bento vnd-stack vendor-content-page vendor-billing-detail-page">
      <div className="breadcrumbs">
        <Link href="/vendor/fee-statements">Payments &amp; Wallet</Link>
        <span aria-hidden="true">/</span>
        <span>{statementId.slice(0, 8)}</span>
      </div>

      <section className="adm-panel vnd-stack">
        {entry ? (
          <>
            <h1 style={{ margin: 0, fontSize: "20px" }}>Payment {entry.referenceCode}</h1>
            <div className="vnd-kv-list">
              <div className="vnd-kv-row">
                <span className="vnd-kv-label">Purpose</span>
                <span className="vnd-kv-value">{String(entry.purpose).replace(/_/g, " ")}</span>
              </div>
              <div className="vnd-kv-row">
                <span className="vnd-kv-label">Amount</span>
                <span className="vnd-kv-value vnd-tabular">
                  {formatETB(entry.amountEtb, locale)}
                </span>
              </div>
              <div className="vnd-kv-row">
                <span className="vnd-kv-label">Status</span>
                <span className="adm-pill adm-pill-neutral">{entry.status}</span>
              </div>
            </div>
          </>
        ) : (
          <>
            <h1 style={{ margin: 0, fontSize: "20px" }}>
              Fee statements were upgraded to Prepaid Credit Wallets
            </h1>
            <p className="vnd-muted" style={{ margin: 0 }}>
              Manage your prepaid commission credits, receiving accounts, and annual subscription
              directly from the wallet dashboard.
            </p>
          </>
        )}
        <div>
          <Link className="btn btn-secondary" href="/vendor/fee-statements">
            <ArrowLeft size={15} aria-hidden="true" />
            {t("back", locale)}
          </Link>
        </div>
      </section>
    </div>
  );
}
