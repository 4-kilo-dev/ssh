"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Coins,
  Landmark,
  Plus,
  Trash2,
  Upload,
  Wallet,
  XCircle,
} from "lucide-react";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";
import { useDemo } from "@/lib/store";
import { formatETB } from "@/lib/format";
import { t } from "@/lib/i18n";
import { Heading } from "./shared";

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

  // Receiving account form
  const [acctProvider, setAcctProvider] = useState("telebirr");
  const [bankName, setBankName] = useState("");
  const [holderName, setHolderName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [savingAccount, setSavingAccount] = useState(false);

  // Top-up / subscription / boost payment form
  const [payPurpose, setPayPurpose] = useState<"credit_topup" | "annual_subscription" | "premium_boost">("credit_topup");
  const [payProvider, setPayProvider] = useState("telebirr");
  const [payAmountEtb, setPayAmountEtb] = useState("5000");
  const [payRef, setPayRef] = useState("");
  const [payReceiptUrl, setPayReceiptUrl] = useState<string | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(null);

  const loadBilling = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [vRes, creditRes, acctRes, payRes, subRes, setRes] = await Promise.all([
        fetch("/api/vendors?mine=true"),
        fetch("/api/credits"),
        fetch("/api/receiving-accounts"),
        fetch("/api/payments"),
        fetch("/api/subscriptions"),
        fetch("/api/admin/settlement-settings"),
      ]);

      let activeVendorId: string | null = null;
      if (vRes.ok) {
        const vData = await vRes.json();
        const mine = Array.isArray(vData.vendors) ? vData.vendors : [];
        if (mine.length > 0) {
          activeVendorId = mine[0].id;
          setVendorId(mine[0].id);
          setVendorName(mine[0].name);
        }
      }

      if (creditRes.ok) {
        const cData = await creditRes.json();
        const wallets = Array.isArray(cData.wallets) ? cData.wallets : [];
        const matched =
          wallets.find((w: any) => w.partnerType === "vendor" && (!activeVendorId || w.partnerId === activeVendorId)) ??
          wallets[0] ??
          null;
        setWallet(matched);
        if (matched) {
          const detailRes = await fetch(
            `/api/credits?partnerType=${matched.partnerType}&partnerId=${encodeURIComponent(matched.partnerId)}`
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
    loadBilling(false);
  }, [loadBilling]);

  useRealtimeSubscription(["payments", "credits", "vendors"], () => {
    loadBilling(true);
  });

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holderName.trim() || !accountNumber.trim() || !vendorId) return;
    setSavingAccount(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/receiving-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partnerType: "vendor",
          partnerId: vendorId,
          provider: acctProvider,
          bankName: acctProvider === "other_bank" ? bankName.trim() || "Bank" : null,
          accountHolderName: holderName.trim(),
          accountNumber: accountNumber.trim(),
          isPrimary: accounts.length === 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add receiving account");
      setHolderName("");
      setAccountNumber("");
      setBankName("");
      setFeedback({ type: "success", text: "Receiving account saved for direct customer transfers." });
      await loadBilling();
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setSavingAccount(false);
    }
  };

  const handleDeleteAccount = async (accountId: string) => {
    setFeedback(null);
    try {
      const res = await fetch(`/api/receiving-accounts/${accountId}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete receiving account");
      setFeedback({ type: "success", text: "Receiving account removed." });
      await loadBilling();
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    }
  };

  const handleVerifyCustomerPayment = async (paymentId: string, action: "approve" | "reject") => {
    setBusyPaymentId(paymentId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/payments/${paymentId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          rejectionReason: action === "reject" ? "Transfer not received" : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to verify transfer");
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
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/uploads/receipt", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setPayReceiptUrl(data.url);
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setUploadingReceipt(false);
    }
  };

  const submitVendorPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payReceiptUrl) {
      setFeedback({ type: "error", text: "Upload a receipt screenshot before submitting your transfer." });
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
        text: `Payment reference '${data.payment.referenceCode}' submitted for Yabota Ops verification.`,
      });
      await loadBilling();
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    }
  };

  if (loading) {
    return (
      <section className="card" style={{ padding: "32px", textAlign: "center" }}>
        <p className="muted">Loading credits wallet &amp; billing...</p>
      </section>
    );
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

  return (
    <div className="page-stack vendor-content-page vendor-billing-page">
      <Heading
        title="Credit Wallet, Receiving Accounts & Billing"
        description={`${vendorName} · Direct customer payments, prepaid commission credits & annual subscription.`}
      />

      {feedback && (
        <div className={feedback.type === "error" ? "error-message" : "success-message"}>
          {feedback.text}
        </div>
      )}

      {/* Wallet + Subscription Summary */}
      <div className="kpi-grid-2">
        <section className="card" style={{ display: "grid", gap: "10px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <h2 style={{ display: "flex", alignItems: "center", gap: "6px", margin: 0 }}>
              <Wallet size={18} /> Commission Credit Wallet
            </h2>
            <span
              className="pill"
              style={{
                background: isListed ? "var(--teal-soft)" : "#fee2e2",
                color: isListed ? "var(--teal-dark)" : "#991b1b",
                fontWeight: 700,
              }}
            >
              {isListed ? "Listed" : "Delisted"}
            </span>
          </div>
          <div style={{ fontSize: "26px", fontWeight: 800, color: !isListed ? "#b91c1c" : "inherit" }}>
            {formatETB(balanceEtb, locale)}
          </div>
          <p className="small-note" style={{ margin: 0 }}>
            Starter grant: {formatETB(wallet?.promoGrantedEtb ?? 0, locale)} · Cash top-ups:{" "}
            {formatETB(wallet?.totalTopupEtb ?? 0, locale)} · Total deducted:{" "}
            {formatETB(wallet?.totalCommissionDeductedEtb ?? 0, locale)}
          </p>
          {monetizationConfig && (
            <p className="small-note" style={{ margin: 0 }}>
              Active cut: <strong>{monetizationConfig.commissionValue}{monetizationConfig.commissionType === "percentage" ? "%" : " ETB"}</strong> ·
              Min agreed floor: <strong>{monetizationConfig.minPriceFloorPct}%</strong>
            </p>
          )}
          {!isListed && (
            <div className="error-message" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span>
                <AlertTriangle size={14} style={{ display: "inline", marginRight: "4px" }} />
                Top up at least {formatETB(topupNeeded, locale)} to reach the ETB {relistingFloorEtb.toLocaleString()} relisting floor.
              </span>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setPayPurpose("credit_topup");
                  setPayAmountEtb(String(topupNeeded));
                }}
              >
                Use ETB {topupNeeded.toLocaleString()}
              </button>
            </div>
          )}
        </section>

        <section className="card" style={{ display: "grid", gap: "8px" }}>
          <h2>Annual Subscription &amp; Yabota Accounts</h2>
          <p>
            Status: <strong>{subscription ? (subscription.effectiveStatus || subscription.status).replace(/_/g, " ") : "onboarding grace"}</strong> · Annual Fee:{" "}
            <strong>{formatETB(subscription?.annualFeeEtb ?? platformSettings?.annualVendorSubscriptionEtb ?? 6000, locale)}</strong>
            {subscription?.currentPeriodEnd
              ? ` · Period Ends: ${new Date(subscription.currentPeriodEnd).toLocaleDateString()}`
              : ""}
          </p>
          {platformSettings && (
            <p className="small-note">
              Pay Yabota via Telebirr Merchant <code>{platformSettings.platformTelebirrMerchantCode}</code> (
              {platformSettings.platformTelebirrPhone}) or CBE{" "}
              <code>{platformSettings.platformCbeAccountNumber}</code> ({platformSettings.platformCbeAccountHolder}).
            </p>
          )}
        </section>
      </div>

      {/* Pending Customer Transfers Queue */}
      {pendingCustomerTransfers.length > 0 && (
        <section className="card" style={{ display: "grid", gap: "10px", background: "#fffbeb", borderColor: "#fde68a" }}>
          <h2 style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <Coins size={18} /> Pending Customer Transfers ({pendingCustomerTransfers.length})
          </h2>
          {pendingCustomerTransfers.map((p) => (
            <div
              key={p.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                padding: "10px 12px",
                background: "#fff",
                borderRadius: "8px",
                border: "1px solid #fcd34d",
              }}
            >
              <div>
                <strong>{formatETB(p.amountEtb, locale)}</strong> ({String(p.provider).toUpperCase()}) · Ref:{" "}
                <code>{p.referenceCode}</code> · Agreed Total: {formatETB(p.agreedTotalEtb ?? p.amountEtb, locale)}
                {p.receiptImageUrl && (
                  <>
                    {" · "}
                    <ReceiptPreviewLink url={p.receiptImageUrl} label="Receipt" />
                  </>
                )}
              </div>
              <div style={{ display: "flex", gap: "6px" }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busyPaymentId === p.id}
                  onClick={() => handleVerifyCustomerPayment(p.id, "approve")}
                >
                  <CheckCircle2 size={14} /> Confirm Paid
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busyPaymentId === p.id}
                  onClick={() => handleVerifyCustomerPayment(p.id, "reject")}
                >
                  <XCircle size={14} /> Reject
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Receiving Accounts + Submit Payment */}
      <div className="kpi-grid-2">
        <section className="card" style={{ display: "grid", gap: "12px" }}>
          <h2 style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <Landmark size={18} /> Receiving Bank &amp; Telebirr Accounts ({accounts.length})
          </h2>
          {accounts.map((a) => (
            <div key={a.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 10px", background: "var(--paper)", borderRadius: "6px", border: "1px solid var(--line)" }}>
              <div>
                <strong>{a.bankName || a.provider.toUpperCase()}</strong> · <code>{a.accountNumber}</code> ({a.accountHolderName})
                {a.isPrimary && <span className="pill" style={{ marginLeft: "6px", fontSize: "10px" }}>Primary</span>}
              </div>
              <button type="button" className="btn btn-secondary" onClick={() => handleDeleteAccount(a.id)}>
                <Trash2 size={13} />
              </button>
            </div>
          ))}

          <form onSubmit={handleAddAccount} className="form-grid-2col">
            <div>
              <label className="label">Transfer Method</label>
              <select className="field" value={acctProvider} onChange={(e) => setAcctProvider(e.target.value)}>
                <option value="telebirr">Telebirr</option>
                <option value="cbe">CBE Bank</option>
                <option value="awash">Awash Bank</option>
                <option value="abyssinia">Bank of Abyssinia</option>
                <option value="dashen">Dashen Bank</option>
                <option value="other_bank">Other Bank</option>
              </select>
            </div>
            {acctProvider === "other_bank" && (
              <div>
                <label className="label">Bank Name *</label>
                <input className="field" value={bankName} onChange={(e) => setBankName(e.target.value)} required />
              </div>
            )}
            <div>
              <label className="label">Account Holder Name *</label>
              <input className="field" value={holderName} onChange={(e) => setHolderName(e.target.value)} required />
            </div>
            <div>
              <label className="label">Account / Phone Number *</label>
              <input className="field" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} required />
            </div>
            <div className="form-grid-full">
              <button type="submit" className="btn btn-primary" disabled={savingAccount}>
                <Plus size={14} /> {savingAccount ? "Saving..." : "Add Receiving Account"}
              </button>
            </div>
          </form>
        </section>

        <form className="card form-card" onSubmit={submitVendorPayment}>
          <h2>Submit Credit Top-Up, Subscription or Boost</h2>
          <div className="form-grid-2col">
            <div>
              <label className="label" htmlFor="vendor-pay-purpose">Payment For</label>
              <select
                id="vendor-pay-purpose"
                className="field"
                value={payPurpose}
                onChange={(e) => setPayPurpose(e.target.value as any)}
              >
                <option value="credit_topup">Credit Wallet Top-Up (Min {formatETB(minTopupEtb, locale)})</option>
                <option value="annual_subscription">
                  Annual Subscription ({formatETB(platformSettings?.annualVendorSubscriptionEtb ?? 6000, locale)})
                </option>
                <option value="premium_boost">
                  Premium Boost ({formatETB(platformSettings?.premiumBoostPriceEtb ?? 2500, locale)})
                </option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="vendor-pay-provider">Method</label>
              <select
                id="vendor-pay-provider"
                className="field"
                value={payProvider}
                onChange={(e) => setPayProvider(e.target.value)}
              >
                <option value="telebirr">Telebirr</option>
                <option value="cbe">CBE Bank Transfer</option>
                <option value="awash">Awash Bank</option>
                <option value="abyssinia">Bank of Abyssinia</option>
                <option value="dashen">Dashen Bank</option>
              </select>
            </div>
            {payPurpose === "credit_topup" && (
              <div>
                <label className="label" htmlFor="vendor-pay-amount">Amount (ETB)</label>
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
            <div className={payPurpose === "credit_topup" ? "" : "form-grid-full"}>
              <label className="label" htmlFor="vendor-pay-ref">Transfer Reference / FT Code (optional)</label>
              <input
                id="vendor-pay-ref"
                className="field"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="e.g. FT26330..."
              />
            </div>
            <div className="form-grid-full">
              <label className="btn btn-secondary" style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "6px" }}>
                <Upload size={14} />
                {uploadingReceipt ? "Uploading..." : payReceiptUrl ? "Receipt Uploaded ✓" : "Upload Receipt *"}
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleReceiptUpload(f);
                  }}
                />
              </label>
            </div>
            <div className="form-grid-full">
              <button className="btn btn-primary" type="submit" disabled={uploadingReceipt || !payReceiptUrl}>
                Submit Transfer Reference
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Credit Wallet Ledger */}
      <section className="card">
        <h2>Credit Ledger History ({ledger.length})</h2>
        {ledger.length === 0 ? (
          <p className="muted">No credit wallet movements yet.</p>
        ) : (
          <div className="stacked-list">
            {ledger.map((entry) => (
              <article className="card fee-row" key={entry.id}>
                <div>
                  <p className="eyebrow">{String(entry.entryType).replace(/_/g, " ")}</p>
                  <h3>{entry.note || "Credit adjustment"}</h3>
                  <p className="muted">{new Date(entry.createdAt).toLocaleString()}</p>
                </div>
                <div className="fee-row-side">
                  <strong style={{ color: Number.isFinite(Number(entry.amountEtb)) && Number(entry.amountEtb) < 0 ? "#b91c1c" : "#166534" }}>
                    {Number.isFinite(Number(entry.amountEtb)) && Number(entry.amountEtb) < 0 ? "" : "+"}
                    {formatETB(Number.isFinite(Number(entry.amountEtb)) ? Number(entry.amountEtb) : 0, locale)}
                  </strong>
                  <span className="small-note">Balance: {formatETB(entry.balanceAfterEtb, locale)}</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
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
    return (
      <section className="card" style={{ padding: "32px", textAlign: "center" }}>
        <p className="muted">Loading billing record...</p>
      </section>
    );
  }

  return (
    <div className="page-stack vendor-content-page vendor-billing-detail-page">
      <div className="breadcrumbs">
        <Link href="/vendor/fee-statements">Credits &amp; Billing</Link>
        <span aria-hidden="true">/</span>
        <span>{statementId.slice(0, 8)}</span>
      </div>
      <section className="card fee-detail-card">
        {entry ? (
          <>
            <h1>Payment {entry.referenceCode}</h1>
            <dl className="detail-list">
              <div>
                <dt>Purpose</dt>
                <dd>{String(entry.purpose).replace(/_/g, " ")}</dd>
              </div>
              <div>
                <dt>Amount</dt>
                <dd>{formatETB(entry.amountEtb, locale)}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{entry.status}</dd>
              </div>
            </dl>
          </>
        ) : (
          <>
            <h1>Fee statements were upgraded to Prepaid Credit Wallets</h1>
            <p className="muted">
              Manage your prepaid commission credits, receiving accounts, and annual subscription directly from the wallet dashboard.
            </p>
          </>
        )}
        <Link className="btn btn-secondary" href="/vendor/fee-statements">
          <ArrowLeft size={15} aria-hidden="true" />
          {t("back", locale)}
        </Link>
      </section>
    </div>
  );
}
