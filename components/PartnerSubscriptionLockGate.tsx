"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, LockKeyhole, RefreshCw, Upload, Wallet } from "lucide-react";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";
import { useSession } from "@/components/SessionProvider";
import { PAYMENT_PROVIDERS, uploadReceiptFile } from "@/lib/client-payments";
import "@/app/styles/vendor-bento.css";

interface SubscriptionEntry {
  id: string;
  partnerType: "venue" | "vendor";
  partnerId: string;
  partnerName?: string;
  status: string;
  effectiveStatus: string;
  isLocked: boolean;
  annualFeeEtb: number;
  currentPeriodEnd: string | null;
}

interface CreditWalletEntry {
  partnerType: "venue" | "vendor";
  partnerId: string;
  balanceEtb: number;
  isCreditListed: boolean;
}

interface PlatformSettingsSummary {
  annualVenueSubscriptionEtb?: number;
  annualVendorSubscriptionEtb?: number;
  platformTelebirrMerchantCode?: string;
  platformTelebirrPhone?: string;
  platformCbeAccountNumber?: string;
  platformCbeAccountHolder?: string;
}

interface PartnerSubscriptionLockGateProps {
  partnerType: "venue" | "vendor";
  partnerId?: string | null;
  children: React.ReactNode;
}

export function PartnerSubscriptionLockGate({
  partnerType,
  partnerId,
  children,
}: PartnerSubscriptionLockGateProps) {
  const { account } = useSession();
  const [loading, setLoading] = useState(true);
  const [subscription, setSubscription] = useState<SubscriptionEntry | null>(null);
  const [wallet, setWallet] = useState<CreditWalletEntry | null>(null);
  const [settings, setSettings] = useState<PlatformSettingsSummary | null>(null);
  const [pendingSubPayment, setPendingSubPayment] = useState<any | null>(null);

  const [provider, setProvider] = useState("telebirr");
  const [referenceCode, setReferenceCode] = useState("");
  const [receiptImageUrl, setReceiptImageUrl] = useState<string | null>(null);
  const [receiptNote, setReceiptNote] = useState("");
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  const isOpsOrAdmin = account?.role === "super_admin" || account?.role === "ops_admin";

  const loadGateState = async () => {
    if (!account || isOpsOrAdmin) {
      setLoading(false);
      return;
    }

    try {
      const creditUrl = partnerId
        ? `/api/credits?partnerType=${partnerType}&partnerId=${encodeURIComponent(partnerId)}`
        : "/api/credits";

      const [subRes, creditRes, settingsRes, payRes] = await Promise.all([
        fetch("/api/subscriptions"),
        fetch(creditUrl),
        fetch("/api/admin/settlement-settings"),
        fetch("/api/payments?purpose=annual_subscription"),
      ]);

      if (settingsRes.ok) {
        const sData = await settingsRes.json();
        setSettings(sData.settings || null);
      }

      let matchedSub: SubscriptionEntry | null = null;
      if (subRes.ok) {
        const subData = await subRes.json();
        const list: SubscriptionEntry[] = Array.isArray(subData.subscriptions)
          ? subData.subscriptions
          : [];
        matchedSub =
          list.find(
            (s) =>
              s.partnerType === partnerType && (!partnerId || s.partnerId === partnerId)
          ) ?? null;
        setSubscription(matchedSub);
      }

      if (creditRes.ok) {
        const cData = await creditRes.json();
        if (cData.wallet) {
          setWallet(cData.wallet);
        } else if (Array.isArray(cData.wallets)) {
          const matchedWallet =
            cData.wallets.find(
              (w: CreditWalletEntry) =>
                w.partnerType === partnerType && (!partnerId || w.partnerId === partnerId)
            ) ?? null;
          setWallet(matchedWallet);
        }
      }

      if (payRes.ok) {
        const pData = await payRes.json();
        const list = Array.isArray(pData.payments) ? pData.payments : [];
        const targetId = partnerId || matchedSub?.partnerId;
        const pending =
          list.find(
            (p: any) =>
              p.status === "pending_verification" &&
              p.purpose === "annual_subscription" &&
              p.partnerType === partnerType &&
              (!targetId || p.partnerId === targetId)
          ) ?? null;
        setPendingSubPayment(pending);
      }
    } catch {
      // Fail open to UI if transient fetch failure; API endpoints still hard-enforce 403 SUBSCRIPTION_LOCKED.
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    loadGateState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.id, account?.role, partnerType, partnerId]);

  if (!account || isOpsOrAdmin) {
    return <>{children}</>;
  }

  const effectiveStatus = subscription?.effectiveStatus ?? subscription?.status ?? "none";
  const isLocked = Boolean(
    subscription &&
      (subscription.isLocked ||
        effectiveStatus === "past_due" ||
        effectiveStatus === "suspended")
  );

  if (loading || !isLocked) {
    return <>{children}</>;
  }

  const targetPartnerId = partnerId || subscription?.partnerId || "";
  const annualFeeEtb =
    subscription?.annualFeeEtb ??
    (partnerType === "venue"
      ? settings?.annualVenueSubscriptionEtb ?? 12000
      : settings?.annualVendorSubscriptionEtb ?? 6000);

  const handleReceiptUpload = async (file: File) => {
    setUploadingReceipt(true);
    setFeedback(null);
    try {
      const url = await uploadReceiptFile(file);
      setReceiptImageUrl(url);
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message || "Receipt upload failed" });
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleRenewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetPartnerId) return;
    if (!receiptImageUrl) {
      setFeedback({
        type: "error",
        text: "Upload a receipt screenshot before submitting your transfer.",
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "annual_subscription",
          provider,
          partnerType,
          partnerId: targetPartnerId,
          amountEtb: annualFeeEtb,
          referenceCode: referenceCode.trim() || undefined,
          receiptImageUrl,
          receiptNote: receiptNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit subscription payment");
      setReferenceCode("");
      setReceiptNote("");
      setReceiptImageUrl(null);
      setFeedback({
        type: "success",
        text: `Reference '${data.payment?.referenceCode || referenceCode}' submitted! Ops Admin will verify and unlock your workspace shortly.`,
      });
      await loadGateState();
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message || "Failed to submit renewal" });
    } finally {
      setSubmitting(false);
    }
  };

  const hasPositiveCredits = Boolean(wallet && wallet.balanceEtb > 0);

  return (
    <div className="vnd-lock-wrap">
      <section className="vnd-lock-card">
        <div className="vnd-lock-head">
          <div className="vnd-lock-brand">
            <div className="vnd-lock-icon" aria-hidden="true">
              <LockKeyhole size={22} />
            </div>
            <div>
              <span className="adm-pill adm-pill-danger">
                Subscription locked · {effectiveStatus.replace(/_/g, " ").toUpperCase()}
              </span>
              <h2 className="vnd-lock-title">
                Annual Subscription Required —{" "}
                {subscription?.partnerName || (partnerType === "venue" ? "Venue" : "Vendor")}
              </h2>
            </div>
          </div>

          <button type="button" className="btn btn-secondary" onClick={loadGateState}>
            <RefreshCw size={13} aria-hidden="true" /> Check Status
          </button>
        </div>

        <p className="vnd-lock-desc">
          Your promotional or annual subscription period has ended. Management tools and public
          discovery are paused until the annual fee is settled, even if you hold positive
          commission credits.
        </p>

        <div className="vnd-lock-stats">
          <div className="vnd-lock-stat">
            <div className="vnd-lock-stat-label">
              <Wallet size={13} aria-hidden="true" /> Preserved Commission Credit Balance
            </div>
            <div
              className={`vnd-tabular vnd-lock-stat-val ${
                hasPositiveCredits ? "is-positive" : "is-danger"
              }`}
            >
              ETB {(wallet?.balanceEtb ?? 0).toLocaleString()}
            </div>
            <div className="vnd-lock-stat-note">
              Safely preserved &amp; reactivates automatically once renewed.
            </div>
          </div>

          <div className="vnd-lock-stat">
            <div className="vnd-lock-stat-label">Annual Subscription Fee</div>
            <div className="vnd-tabular vnd-lock-stat-val">
              ETB {annualFeeEtb.toLocaleString()} / year
            </div>
            <div className="vnd-lock-stat-note">
              {subscription?.currentPeriodEnd
                ? `Ended: ${new Date(subscription.currentPeriodEnd).toLocaleDateString()}`
                : "Immediate 365-day activation upon Ops verification"}
            </div>
          </div>
        </div>

        {settings && (
          <div className="vnd-lock-platform">
            <strong>Pay Addis Gathering Platform Account:</strong>
            <span>
              • Telebirr Merchant: <code>{settings.platformTelebirrMerchantCode}</code> (Phone:{" "}
              <code>{settings.platformTelebirrPhone}</code>)
            </span>
            <span>
              • CBE Transfer: <code>{settings.platformCbeAccountNumber}</code> (
              {settings.platformCbeAccountHolder})
            </span>
          </div>
        )}

        {pendingSubPayment && (
          <div className="vnd-banner is-warning" role="status">
            <div className="vnd-banner-main">
              <AlertTriangle size={16} className="vnd-banner-icon" aria-hidden="true" />
              <span>
                Pending Verification: Transfer{" "}
                <strong className="vnd-tabular">
                  ETB {Number(pendingSubPayment.amountEtb).toLocaleString()}
                </strong>{" "}
                via {String(pendingSubPayment.provider).toUpperCase()} (Ref:{" "}
                <code>{pendingSubPayment.referenceCode}</code>) is awaiting Addis Gathering Ops
                approval.
              </span>
            </div>
          </div>
        )}

        {feedback && (
          <div
            className={`vnd-banner ${feedback.type === "error" ? "is-error" : "is-success"}`}
            role="status"
          >
            <span>{feedback.text}</span>
          </div>
        )}

        <form onSubmit={handleRenewSubmit} className="vnd-lock-form">
          <strong className="vnd-lock-form-title">
            <CheckCircle2 size={16} style={{ color: "var(--teal)" }} aria-hidden="true" />
            Submit Annual Subscription Transfer Reference
          </strong>

          <div className="vnd-lock-grid">
            <div>
              <label className="label">Transfer Method</label>
              <select
                className="field"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
              >
                {PAYMENT_PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Amount (ETB)</label>
              <input className="field" value={annualFeeEtb} readOnly />
            </div>
            <div>
              <label className="label">Transaction Reference (optional)</label>
              <input
                className="field"
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                placeholder="e.g. FT26330..."
              />
            </div>
          </div>

          <div className="vnd-lock-grid">
            <div>
              <label className="label">Receipt Screenshot *</label>
              <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                <label className="btn btn-secondary vnd-upload-label">
                  <Upload size={13} aria-hidden="true" />
                  {uploadingReceipt
                    ? "Uploading..."
                    : receiptImageUrl
                    ? "Receipt Uploaded"
                    : "Upload Receipt *"}
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleReceiptUpload(file);
                    }}
                  />
                </label>
                {receiptImageUrl && <ReceiptPreviewLink url={receiptImageUrl} label="View" />}
              </div>
            </div>
            <div>
              <label className="label">Note (Optional)</label>
              <input
                className="field"
                value={receiptNote}
                onChange={(e) => setReceiptNote(e.target.value)}
                placeholder="Sender name or branch"
              />
            </div>
            <div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting || uploadingReceipt || !receiptImageUrl}
                style={{ width: "100%" }}
              >
                {submitting ? "Submitting..." : "Submit Renewal Reference"}
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
