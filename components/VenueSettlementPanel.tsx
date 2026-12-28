"use client";

import "@/app/styles/manager-bento.css";
import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  RefreshCw,
  Wallet,
  XCircle,
} from "lucide-react";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";
import { formatEtbAmount } from "@/lib/format";
import { uploadReceiptFile, verifyPaymentTransfer } from "@/lib/client-payments";
import {
  VenueCreditLedgerSection,
  VenuePlatformPaymentForm,
  VenueReceivingAccountsSection,
} from "@/components/manager/VenueSettlementSections";

interface VenueSettlementPanelProps {
  venueId: string;
  venueName: string;
  onStatusMessage: (msg: { type: "success" | "error"; text: string } | null) => void;
  onBookingsChanged?: () => void;
}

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
  const [payPurpose, setPayPurpose] = useState<"credit_topup" | "annual_subscription" | "premium_boost">(
    "credit_topup"
  );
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
      onStatusMessage({
        type: "error",
        text: err.message || "Failed to load payments and wallet data",
      });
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
        text: "Receiving account saved. Customers will see it when paying you directly.",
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
      const res = await fetch(`/api/receiving-accounts/${accountId}`, { method: "DELETE" });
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
      await verifyPaymentTransfer({
        paymentId,
        action,
        rejectionReason: action === "reject" ? "Transfer not received in venue account" : undefined,
      });
      onStatusMessage({
        type: "success",
        text:
          action === "approve"
            ? "Payment confirmed. Booking is held and commission deducted from your credit wallet."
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
      const url = await uploadReceiptFile(file);
      setPayReceiptUrl(url);
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleSubmitPlatformPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payReceiptUrl) {
      onStatusMessage({
        type: "error",
        text: "Upload a receipt screenshot before submitting your transfer.",
      });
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
        text: `Reference '${data.payment.referenceCode}' submitted for Addis Gathering verification.`,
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
      <div className="card vsp-loading">
        Loading payments, receiving accounts, and credit wallet…
      </div>
    );
  }

  const walletTone = !isListedByCredit
    ? "is-danger"
    : balanceEtb <= lowThresholdEtb
      ? "is-warning"
      : "";

  return (
    <div className="card venue-settlement-panel vsp-panel">
      <div className="mgr-section-head">
        <div>
          <h3 className="vsp-title">
            <Wallet size={20} className="vsp-icon-accent" aria-hidden="true" />
            Payments &amp; Wallet — {venueName}
          </h3>
          <p className="vsp-subtitle">
            Customers transfer directly to your bank or Telebirr accounts. Commission is deducted from your credit balance when you confirm a payment.
          </p>
        </div>
        <button type="button" className="btn btn-secondary vsp-btn-sm" onClick={loadData}>
          <RefreshCw size={13} aria-hidden="true" /> Refresh
        </button>
      </div>

      <section className="vsp-section" aria-label="Customer transfers to confirm">
        <h4 className="vsp-section-title">
          <Coins size={15} className="vsp-icon-accent" aria-hidden="true" />
          Customer Transfers to Confirm ({pendingCustomerTransfers.length})
        </h4>
        {pendingCustomerTransfers.length === 0 ? (
          <p className="vsp-empty">No pending customer transfers right now.</p>
        ) : (
          pendingCustomerTransfers.map((p) => {
            const isOverdue =
              p.verificationDueAt && new Date(p.verificationDueAt).getTime() < Date.now();
            return (
              <div
                key={p.id}
                className={`${isOverdue ? "mgr-alert-danger" : "mgr-alert-warn"} vsp-transfer-row`}
              >
                <div className="vsp-transfer-copy">
                  <div className="mgr-tabular">
                    <strong>Paid Now: {formatEtbAmount(p.amountEtb)}</strong> (
                    {String(p.provider).toUpperCase()})
                    {p.agreedTotalEtb ? ` · Agreed: ${formatEtbAmount(p.agreedTotalEtb)}` : ""}
                    {" · Ref: "}
                    <code>{p.referenceCode}</code>
                  </div>
                  <div className="vsp-transfer-meta">
                    Commission on deal: {formatEtbAmount(p.platformFeeEtb || 0)}
                    {p.customerDisputedAt ? " · Customer disputed" : ""}
                    {isOverdue ? " · Over 24h overdue" : ""}
                    {p.receiptImageUrl && (
                      <>
                        {" · "}
                        <ReceiptPreviewLink url={p.receiptImageUrl} label="View Receipt" />
                      </>
                    )}
                  </div>
                </div>
                <div className="vsp-actions">
                  <button
                    type="button"
                    className="btn btn-primary vsp-btn-xs"
                    disabled={busyPaymentId === p.id}
                    onClick={() => handleVerifyCustomerPayment(p.id, "approve")}
                  >
                    <CheckCircle2 size={12} aria-hidden="true" /> Confirm Paid
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary mgr-btn-danger vsp-btn-xs"
                    disabled={busyPaymentId === p.id}
                    onClick={() => handleVerifyCustomerPayment(p.id, "reject")}
                  >
                    <XCircle size={12} aria-hidden="true" /> Reject
                  </button>
                </div>
              </div>
            );
          })
        )}
      </section>

      <section className={`vsp-wallet-card ${walletTone}`} aria-label="Credit wallet balance">
        <div className="vsp-wallet-head">
          <div>
            <div className="vsp-wallet-eyebrow">Prepaid Commission Credit Balance</div>
            <div className={`mgr-tabular vsp-wallet-amount ${!isListedByCredit ? "is-danger" : ""}`}>
              {formatEtbAmount(balanceEtb)}
            </div>
          </div>

          <div className="vsp-actions">
            <span className={`mgr-pill ${isListedByCredit ? "is-published" : "is-draft"}`}>
              {isListedByCredit ? "Listed & Bookable" : "Delisted — Top Up Required"}
            </span>
            {monetizationConfig && (
              <span className="mgr-pill is-teal mgr-tabular">
                Fee: {monetizationConfig.commissionValue}
                {monetizationConfig.commissionType === "percentage" ? "%" : " ETB"}
              </span>
            )}
          </div>
        </div>

        <div className="mgr-tabular vsp-wallet-stats">
          <span>
            Starter Promo: <strong>{formatEtbAmount(wallet?.promoGrantedEtb ?? 0)}</strong>
          </span>
          <span>
            Top-Ups: <strong>{formatEtbAmount(wallet?.totalTopupEtb ?? 0)}</strong>
          </span>
          <span>
            Commission Deducted:{" "}
            <strong>{formatEtbAmount(wallet?.totalCommissionDeductedEtb ?? 0)}</strong>
          </span>
          <span>
            Relisting Floor: <strong>{formatEtbAmount(relistingFloorEtb)}</strong>
          </span>
        </div>

        {!isListedByCredit && (
          <div className="mgr-alert-danger vsp-relist-banner">
            <span className="vsp-relist-copy">
              <AlertTriangle size={15} aria-hidden="true" />
              Top up at least <strong>{formatEtbAmount(topupNeededToRelist)}</strong> to reach the relisting floor.
            </span>
            <button
              type="button"
              className="btn btn-primary vsp-btn-xs"
              onClick={() => {
                setPayPurpose("credit_topup");
                setPayAmountEtb(String(topupNeededToRelist));
              }}
            >
              Fill Top-Up Amount
            </button>
          </div>
        )}
      </section>

      <div className="venue-finance-actions">
        <VenueReceivingAccountsSection
          accounts={accounts}
          provider={provider}
          setProvider={setProvider}
          bankName={bankName}
          setBankName={setBankName}
          holderName={holderName}
          setHolderName={setHolderName}
          accountNumber={accountNumber}
          setAccountNumber={setAccountNumber}
          savingAccount={savingAccount}
          onAddAccount={handleAddAccount}
          onSetPrimary={handleSetPrimary}
          onDeleteAccount={handleDeleteAccount}
        />

        <VenuePlatformPaymentForm
          subscription={subscription}
          platformSettings={platformSettings}
          minTopupEtb={minTopupEtb}
          payPurpose={payPurpose}
          setPayPurpose={setPayPurpose}
          payMethod={payMethod}
          setPayMethod={setPayMethod}
          payAmountEtb={payAmountEtb}
          setPayAmountEtb={setPayAmountEtb}
          payRef={payRef}
          setPayRef={setPayRef}
          payReceiptUrl={payReceiptUrl}
          uploadingReceipt={uploadingReceipt}
          submittingPay={submittingPay}
          onReceiptUpload={handleReceiptUpload}
          onSubmit={handleSubmitPlatformPayment}
        />
      </div>

      <VenueCreditLedgerSection ledger={ledger} />
    </div>
  );
}
