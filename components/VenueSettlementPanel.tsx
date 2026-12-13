"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Landmark,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
  XCircle,
} from "lucide-react";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";

interface VenueSettlementPanelProps {
  venueId: string;
  venueName: string;
  onStatusMessage: (msg: { type: "success" | "error"; text: string } | null) => void;
  onBookingsChanged?: () => void;
}

const PROVIDER_LABELS: Record<string, string> = {
  cbe: "Commercial Bank of Ethiopia (CBE)",
  telebirr: "Telebirr Merchant / Wallet",
  awash: "Awash Bank",
  abyssinia: "Bank of Abyssinia",
  dashen: "Dashen Bank",
  other_bank: "Other Bank",
};

export function VenueSettlementPanel({
  venueId,
  venueName,
  onStatusMessage,
  onBookingsChanged,
}: VenueSettlementPanelProps) {
  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState<any | null>(null);
  const [ledger, setLedger] = useState<any[]>([]);
  const [monetizationConfig, setMonetizationConfig] = useState<any | null>(null);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [subscription, setSubscription] = useState<any | null>(null);
  const [platformSettings, setPlatformSettings] = useState<any | null>(null);

  // Receiving account form
  const [provider, setProvider] = useState("cbe");
  const [bankName, setBankName] = useState("");
  const [holderName, setHolderName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [savingAccount, setSavingAccount] = useState(false);

  // Top-up / Subscription / Boost payment form
  const [payPurpose, setPayPurpose] = useState<"credit_topup" | "annual_subscription" | "premium_boost">("credit_topup");
  const [payMethod, setPayMethod] = useState("telebirr");
  const [payAmountEtb, setPayAmountEtb] = useState("5000");
  const [payRef, setPayRef] = useState("");
  const [payReceiptUrl, setPayReceiptUrl] = useState<string | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [submittingPay, setSubmittingPay] = useState(false);
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [creditRes, acctRes, payRes, subRes, settingsRes] = await Promise.all([
        fetch(`/api/credits?partnerType=venue&partnerId=${encodeURIComponent(venueId)}`),
        fetch(`/api/receiving-accounts?partnerType=venue&partnerId=${encodeURIComponent(venueId)}`),
        fetch(`/api/payments?venueId=${encodeURIComponent(venueId)}`),
        fetch("/api/subscriptions"),
        fetch("/api/admin/settlement-settings"),
      ]);

      if (creditRes.ok) {
        const c = await creditRes.json();
        setWallet(c.wallet || null);
        setLedger(Array.isArray(c.ledger) ? c.ledger : []);
        setMonetizationConfig(c.config || null);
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
        setSubscription(
          subs.find((x: any) => x.partnerType === "venue" && x.partnerId === venueId) || null
        );
      }

      if (settingsRes.ok) {
        const st = await settingsRes.json();
        setPlatformSettings(st.settings || null);
      }
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message || "Failed to load wallet and billing data" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venueId]);

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holderName.trim() || !accountNumber.trim()) return;
    setSavingAccount(true);
    onStatusMessage(null);
    try {
      const res = await fetch("/api/receiving-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partnerType: "venue",
          partnerId: venueId,
          provider,
          bankName: provider === "other_bank" ? bankName.trim() || "Bank" : null,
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
      onStatusMessage({
        type: "success",
        text: "Receiving account saved! Customers will see it when paying you directly.",
      });
      await loadData();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setSavingAccount(false);
    }
  };

  const handleSetPrimary = async (accountId: string) => {
    try {
      const res = await fetch(`/api/receiving-accounts/${accountId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPrimary: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to set primary account");
      onStatusMessage({ type: "success", text: "Primary receiving account updated." });
      await loadData();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    }
  };

  const handleDeleteAccount = async (accountId: string) => {
    try {
      const res = await fetch(`/api/receiving-accounts/${accountId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove receiving account");
      onStatusMessage({ type: "success", text: "Receiving account removed." });
      await loadData();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    }
  };

  const handleVerifyCustomerPayment = async (paymentId: string, action: "approve" | "reject") => {
    setBusyPaymentId(paymentId);
    onStatusMessage(null);
    try {
      const res = await fetch(`/api/payments/${paymentId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          rejectionReason: action === "reject" ? "Transfer not received in venue account" : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to process payment verification");
      onStatusMessage({
        type: "success",
        text:
          action === "approve"
            ? "Confirmed Paid! Booking is held and commission cut deducted from your credit wallet."
            : "Customer payment rejected and buyer notified.",
      });
      await loadData();
      onBookingsChanged?.();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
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
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleSubmitPlatformPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payReceiptUrl) {
      onStatusMessage({ type: "error", text: "Upload a receipt screenshot before submitting your transfer." });
      return;
    }
    setSubmittingPay(true);
    onStatusMessage(null);
    try {
      const amount =
        payPurpose === "credit_topup"
          ? Math.max(1, Math.round(Number(payAmountEtb || 0)))
          : payPurpose === "annual_subscription"
          ? Number(platformSettings?.annualVenueSubscriptionEtb ?? 12000)
          : Number(platformSettings?.premiumBoostPriceEtb ?? 2500);

      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: payPurpose,
          provider: payMethod,
          partnerType: "venue",
          partnerId: venueId,
          amountEtb: amount,
          referenceCode: payRef.trim() || undefined,
          receiptImageUrl: payReceiptUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit payment");
      setPayRef("");
      setPayReceiptUrl(null);
      onStatusMessage({
        type: "success",
        text: `Reference '${data.payment.referenceCode}' submitted for Yabota Ops verification.`,
      });
      await loadData();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setSubmittingPay(false);
    }
  };

  const pendingCustomerTransfers = payments.filter(
    (p) =>
      p.status === "pending_verification" &&
      (p.purpose === "booking_deposit" ||
        p.purpose === "booking_balance" ||
        p.purpose === "booking_full")
  );

  const relistingFloorEtb = platformSettings?.relistingFloorEtb ?? 3000;
  const lowThresholdEtb = platformSettings?.lowCreditThresholdEtb ?? 2500;
  const minTopupEtb = platformSettings?.minCreditTopupEtb ?? 1000;
  const balanceEtb = wallet?.balanceEtb ?? 0;
  const isListedByCredit = Boolean(wallet ? wallet.isCreditListed && balanceEtb > 0 : true);
  const topupNeededToRelist = Math.max(minTopupEtb, relistingFloorEtb - balanceEtb);

  if (loading && !wallet) {
    return (
      <div className="card" style={{ padding: "24px", fontSize: "13px", color: "var(--muted)" }}>
        Loading credit wallet, receiving accounts, and payment verifications...
      </div>
    );
  }

  return (
    <div className="card venue-settlement-panel" style={{ padding: "24px", display: "grid", gap: "20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "18px", display: "flex", alignItems: "center", gap: "8px" }}>
            <Wallet size={20} style={{ color: "var(--teal)" }} />
            Credit Wallet, Receiving Accounts &amp; Subscription — {venueName}
          </h3>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            Customers pay directly to your receiving accounts. Your platform commission cut is deducted from your
            prepaid credit wallet on the Total Agreed Price when you Confirm Paid.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={loadData}
          style={{ fontSize: "12px", display: "inline-flex", alignItems: "center", gap: "5px" }}
        >
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {/* Credit Wallet Summary */}
      <div
        className="venue-credit-summary"
        style={{
          padding: "16px",
          borderRadius: "10px",
          border: `1px solid ${!isListedByCredit ? "#fecaca" : balanceEtb <= lowThresholdEtb ? "#fde68a" : "var(--line)"}`,
          background: !isListedByCredit ? "#fef2f2" : balanceEtb <= lowThresholdEtb ? "#fffbeb" : "var(--paper)",
          display: "grid",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
          <div>
            <div style={{ fontSize: "11px", fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>
              Prepaid Commission Credit Balance
            </div>
            <div style={{ fontSize: "26px", fontWeight: 800, color: !isListedByCredit ? "#b91c1c" : "var(--ink)" }}>
              ETB {balanceEtb.toLocaleString()}
            </div>
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            <span
              className="pill"
              style={{
                background: isListedByCredit ? "var(--teal-soft)" : "#fee2e2",
                color: isListedByCredit ? "var(--teal-dark)" : "#991b1b",
                fontWeight: 700,
                fontSize: "11px",
              }}
            >
              {isListedByCredit ? "Publicly Listed & Bookable" : "Delisted (Top Up Required)"}
            </span>
            {monetizationConfig && (
              <>
                <span className="pill" style={{ background: "#fff", color: "#334155", fontSize: "11px" }}>
                  Cut: {monetizationConfig.commissionValue}
                  {monetizationConfig.commissionType === "percentage" ? "%" : " ETB"} ({monetizationConfig.source})
                </span>
                <span className="pill" style={{ background: "#fff", color: "#334155", fontSize: "11px" }}>
                  Min Price Floor: {monetizationConfig.minPriceFloorPct}%
                </span>
              </>
            )}
          </div>
        </div>

        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", fontSize: "12px", color: "var(--muted)" }}>
          <span>Starter Promo: <strong>ETB {(wallet?.promoGrantedEtb ?? 0).toLocaleString()}</strong></span>
          <span>Cash Top-Ups: <strong>ETB {(wallet?.totalTopupEtb ?? 0).toLocaleString()}</strong></span>
          <span>Total Cuts Deducted: <strong>ETB {(wallet?.totalCommissionDeductedEtb ?? 0).toLocaleString()}</strong></span>
          <span>Relisting Floor: <strong>ETB {relistingFloorEtb.toLocaleString()}</strong></span>
        </div>

        {!isListedByCredit && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", padding: "10px 12px", borderRadius: "8px", background: "#fff", border: "1px solid #fecaca", fontSize: "12px", color: "#991b1b" }}>
            <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <AlertTriangle size={15} />
              Your venue is currently delisted. Top up at least{" "}
              <strong>ETB {topupNeededToRelist.toLocaleString()}</strong> to reach the{" "}
              <strong>ETB {relistingFloorEtb.toLocaleString()}</strong> relisting floor.
            </span>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setPayPurpose("credit_topup");
                setPayAmountEtb(String(topupNeededToRelist));
              }}
              style={{ fontSize: "11px", padding: "5px 10px" }}
            >
              Fill ETB {topupNeededToRelist.toLocaleString()} Top-Up
            </button>
          </div>
        )}
      </div>

      {/* Pending Customer Transfers Queue */}
      <div className="venue-payment-queue" style={{ display: "grid", gap: "10px" }}>
        <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 700, display: "flex", alignItems: "center", gap: "6px" }}>
          <Coins size={15} style={{ color: "var(--teal)" }} />
          Customer Payments Awaiting Your Verification ({pendingCustomerTransfers.length})
        </h4>
        {pendingCustomerTransfers.length === 0 ? (
          <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>
            No pending customer transfers right now.
          </p>
        ) : (
          pendingCustomerTransfers.map((p) => {
            const isOverdue = p.verificationDueAt && new Date(p.verificationDueAt).getTime() < Date.now();
            return (
              <div
                key={p.id}
                style={{
                  padding: "12px",
                  borderRadius: "8px",
                  background: isOverdue ? "#fef2f2" : "#fffbeb",
                  border: `1px solid ${isOverdue ? "#fca5a5" : "#fde68a"}`,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "10px",
                  fontSize: "12px",
                }}
              >
                <div style={{ display: "grid", gap: "3px" }}>
                  <div>
                    <strong>Paid Now: ETB {Number(p.amountEtb).toLocaleString()}</strong> ({String(p.provider).toUpperCase()})
                    {p.agreedTotalEtb ? ` · Agreed Total: ETB ${Number(p.agreedTotalEtb).toLocaleString()}` : ""}
                    {` · Ref: `}<code>{p.referenceCode}</code>
                  </div>
                  <div style={{ color: "var(--muted)", fontSize: "11px" }}>
                    Commission on deal: ETB {Number(p.platformFeeEtb || 0).toLocaleString()}
                    {p.customerDisputedAt ? " · CUSTOMER DISPUTED" : ""}
                    {isOverdue ? " · 24h SLA OVERDUE" : ""}
                    {p.receiptImageUrl && (
                      <>
                        {" · "}
                        <ReceiptPreviewLink url={p.receiptImageUrl} label="View Receipt" />
                      </>
                    )}
                  </div>
                </div>
                <div style={{ display: "flex", gap: "6px" }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busyPaymentId === p.id}
                    onClick={() => handleVerifyCustomerPayment(p.id, "approve")}
                    style={{ fontSize: "11px", padding: "5px 10px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                  >
                    <CheckCircle2 size={12} /> Confirm Paid
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busyPaymentId === p.id}
                    onClick={() => handleVerifyCustomerPayment(p.id, "reject")}
                    style={{ fontSize: "11px", padding: "5px 10px", color: "#b91c1c" }}
                  >
                    <XCircle size={12} /> Reject
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Receiving Accounts and Top-Up Actions */}
      <div className="venue-finance-actions">
      <div className="venue-receiving-section" style={{ display: "grid", gap: "10px" }}>
        <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 700, display: "flex", alignItems: "center", gap: "6px" }}>
          <Landmark size={15} style={{ color: "var(--teal)" }} />
          Direct Customer Receiving Accounts ({accounts.length})
        </h4>

        {accounts.length > 0 && (
          <div style={{ display: "grid", gap: "8px" }}>
            {accounts.map((acct) => (
              <div
                key={acct.id}
                style={{
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "8px",
                  fontSize: "13px",
                }}
              >
                <div>
                  <strong>{acct.bankName || PROVIDER_LABELS[acct.provider] || acct.provider.toUpperCase()}</strong> ·{" "}
                  <code>{acct.accountNumber}</code> ({acct.accountHolderName})
                  {acct.isPrimary && (
                    <span className="pill" style={{ marginLeft: "8px", fontSize: "10px", background: "var(--teal-soft)", color: "var(--teal-dark)" }}>
                      Primary
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", gap: "6px" }}>
                  {!acct.isPrimary && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => handleSetPrimary(acct.id)}
                      style={{ fontSize: "11px", padding: "4px 8px" }}
                    >
                      Set Primary
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => handleDeleteAccount(acct.id)}
                    style={{ fontSize: "11px", padding: "4px 8px", color: "#a32a2a" }}
                  >
                    <Trash2 size={12} /> Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={handleAddAccount}
          className="venue-account-form"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: "10px",
            padding: "12px",
            background: "var(--paper)",
            borderRadius: "8px",
            border: "1px solid var(--line)",
            alignItems: "end",
          }}
        >
          <div>
            <label className="label" style={{ fontSize: "11px" }}>Transfer Method</label>
            <select className="field" value={provider} onChange={(e) => setProvider(e.target.value)}>
              <option value="cbe">CBE Bank</option>
              <option value="telebirr">Telebirr</option>
              <option value="awash">Awash Bank</option>
              <option value="abyssinia">Bank of Abyssinia</option>
              <option value="dashen">Dashen Bank</option>
              <option value="other_bank">Other Bank</option>
            </select>
          </div>
          {provider === "other_bank" && (
            <div>
              <label className="label" style={{ fontSize: "11px" }}>Bank Name *</label>
              <input
                className="field"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="e.g. Nib Bank"
                required
              />
            </div>
          )}
          <div>
            <label className="label" style={{ fontSize: "11px" }}>Account Holder Name *</label>
            <input
              className="field"
              value={holderName}
              onChange={(e) => setHolderName(e.target.value)}
              placeholder="e.g. Skylight Hospitality PLC"
              required
            />
          </div>
          <div>
            <label className="label" style={{ fontSize: "11px" }}>Account / Phone Number *</label>
            <input
              className="field"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              placeholder="e.g. 1000234567890"
              required
            />
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={savingAccount} style={{ width: "100%", fontSize: "12px" }}>
              <Plus size={14} /> {savingAccount ? "Saving..." : "Add Receiving Account"}
            </button>
          </div>
        </form>
      </div>

      {/* Top Up Credit, Annual Subscription, Optional Boost */}
      <form
        className="venue-platform-form"
        onSubmit={handleSubmitPlatformPayment}
        style={{
          padding: "14px",
          borderRadius: "8px",
          border: "1px solid var(--line)",
          background: "var(--paper)",
          display: "grid",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
          <strong style={{ fontSize: "13px", display: "flex", alignItems: "center", gap: "6px" }}>
            <Sparkles size={15} style={{ color: "var(--teal)" }} />
            Top Up Credit Wallet · Subscription (
            {subscription ? (subscription.effectiveStatus || subscription.status).replace(/_/g, " ") : "onboarding grace"}
            ) · Boost
          </strong>
          {platformSettings && (
            <span style={{ fontSize: "11px", color: "var(--muted)" }}>
              Yabota Telebirr: <code>{platformSettings.platformTelebirrMerchantCode}</code> (
              {platformSettings.platformTelebirrPhone}) · CBE:{" "}
              <code>{platformSettings.platformCbeAccountNumber}</code>
            </span>
          )}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "10px", alignItems: "end" }}>
          <div>
            <label className="label" style={{ fontSize: "11px" }}>Pay For</label>
            <select
              className="field"
              value={payPurpose}
              onChange={(e) => setPayPurpose(e.target.value as any)}
            >
              <option value="credit_topup">Credit Wallet Top-Up (Min ETB {minTopupEtb.toLocaleString()})</option>
              <option value="annual_subscription">
                Annual Subscription (ETB {Number(platformSettings?.annualVenueSubscriptionEtb ?? 12000).toLocaleString()})
              </option>
              <option value="premium_boost">
                Optional Premium Boost (ETB {Number(platformSettings?.premiumBoostPriceEtb ?? 2500).toLocaleString()})
              </option>
            </select>
          </div>
          {payPurpose === "credit_topup" && (
            <div>
              <label className="label" style={{ fontSize: "11px" }}>Top-Up Amount (ETB) *</label>
              <input
                type="number"
                min={minTopupEtb}
                className="field"
                value={payAmountEtb}
                onChange={(e) => setPayAmountEtb(e.target.value)}
                required
              />
            </div>
          )}
          <div>
            <label className="label" style={{ fontSize: "11px" }}>Method</label>
            <select
              className="field"
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
            >
              <option value="telebirr">Telebirr</option>
              <option value="cbe">CBE Transfer</option>
              <option value="awash">Awash Bank</option>
              <option value="abyssinia">Bank of Abyssinia</option>
              <option value="dashen">Dashen Bank</option>
            </select>
          </div>
          <div>
            <label className="label" style={{ fontSize: "11px" }}>Transfer Reference (optional)</label>
            <input
              className="field"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="e.g. FT26330..."
            />
          </div>
          <div>
            <label className="label" style={{ fontSize: "11px" }}>Receipt Photo *</label>
            <label className="btn btn-secondary" style={{ width: "100%", fontSize: "11px", textAlign: "center", cursor: "pointer" }}>
              <Upload size={12} style={{ display: "inline", marginRight: "4px" }} />
              {uploadingReceipt ? "Uploading..." : payReceiptUrl ? "Uploaded ✓" : "Upload Receipt *"}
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
            {payReceiptUrl && (
              <div style={{ marginTop: "4px" }}>
                <ReceiptPreviewLink url={payReceiptUrl} label="Preview" style={{ fontSize: "11px" }} />
              </div>
            )}
          </div>
          <div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submittingPay || uploadingReceipt || !payReceiptUrl}
              style={{ width: "100%", fontSize: "12px" }}
            >
              {submittingPay ? "Submitting..." : "Submit Payment Ref"}
            </button>
          </div>
        </div>
      </form>
      </div>

      {/* Credit Ledger History */}
      <div className="venue-ledger" style={{ padding: "12px", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--paper)" }}>
        <h4 style={{ margin: "0 0 8px", fontSize: "13px", fontWeight: 700 }}>
          Credit Wallet Ledger ({ledger.length})
        </h4>
        {ledger.length === 0 ? (
          <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>No credit wallet entries yet.</p>
        ) : (
          <div style={{ display: "grid", gap: "6px", fontSize: "12px" }}>
            {ledger.slice(0, 12).map((entry) => (
              <div
                key={entry.id}
                style={{
                  padding: "8px 10px",
                  background: "#fff",
                  borderRadius: "6px",
                  border: "1px solid var(--line)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "6px",
                }}
              >
                <div>
                  <strong style={{ color: Number(entry.amountEtb ?? 0) >= 0 ? "#166534" : "#b91c1c" }}>
                    {Number(entry.amountEtb ?? 0) >= 0 ? "+" : ""}ETB {Number(entry.amountEtb ?? 0).toLocaleString()}
                  </strong>{" "}
                  · <span className="pill" style={{ fontSize: "10px" }}>{String(entry.entryType).replace(/_/g, " ")}</span>
                  {entry.note ? ` · ${entry.note}` : ""}
                </div>
                <div style={{ color: "var(--muted)", fontSize: "11px" }}>
                  Balance after: <strong>ETB {Number(entry.balanceAfterEtb || 0).toLocaleString()}</strong> ·{" "}
                  {new Date(entry.createdAt).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
