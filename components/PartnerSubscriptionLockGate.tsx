"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, LockKeyhole, RefreshCw, Upload, Wallet } from "lucide-react";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";
import { useSession } from "@/components/SessionProvider";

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
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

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
              s.partnerType === partnerType &&
              (!partnerId || s.partnerId === partnerId)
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
                w.partnerType === partnerType &&
                (!partnerId || w.partnerId === partnerId)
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
      ? (settings?.annualVenueSubscriptionEtb ?? 12000)
      : (settings?.annualVendorSubscriptionEtb ?? 6000));

  const handleReceiptUpload = async (file: File) => {
    setUploadingReceipt(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/uploads/receipt", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to upload receipt");
      setReceiptImageUrl(data.url);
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
      setFeedback({ type: "error", text: "Upload a receipt screenshot before submitting your transfer." });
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

  return (
    <div style={{ maxWidth: "740px", margin: "24px auto", display: "grid", gap: "16px" }}>
      <section
        className="card"
        style={{
          padding: "24px",
          border: "1px solid #fecaca",
          background: "#fff",
          display: "grid",
          gap: "16px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "10px",
                background: "#fee2e2",
                color: "#b91c1c",
                display: "grid",
                placeItems: "center",
                flexShrink: 0,
              }}
            >
              <LockKeyhole size={22} />
            </div>
            <div>
              <span className="pill" style={{ background: "#fee2e2", color: "#991b1b", fontSize: "11px", fontWeight: 700 }}>
                SUBSCRIPTION LOCKED ({effectiveStatus.replace(/_/g, " ").toUpperCase()})
              </span>
              <h2 style={{ margin: "4px 0 0", fontSize: "20px" }}>
                Annual Subscription Required — {subscription?.partnerName || (partnerType === "venue" ? "Venue" : "Vendor")}
              </h2>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadGateState}
            style={{ fontSize: "12px", display: "inline-flex", alignItems: "center", gap: "5px" }}
          >
            <RefreshCw size={13} /> Check Status
          </button>
        </div>

        <p style={{ margin: 0, fontSize: "14px", color: "var(--muted)", lineHeight: 1.55 }}>
          Your promotional / annual subscription period has ended. Under platform rules, management tools and public
          discovery are paused until the annual fee is settled, even if you hold positive commission credits.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "12px" }}>
          <div style={{ padding: "12px 14px", borderRadius: "8px", background: "var(--paper)", border: "1px solid var(--line)" }}>
            <div style={{ fontSize: "11px", color: "var(--muted)", display: "flex", alignItems: "center", gap: "6px" }}>
              <Wallet size={13} /> Preserved Commission Credit Balance
            </div>
            <div style={{ fontSize: "20px", fontWeight: 800, marginTop: "4px", color: wallet && wallet.balanceEtb > 0 ? "var(--teal-dark)" : "#b91c1c" }}>
              ETB {(wallet?.balanceEtb ?? 0).toLocaleString()}
            </div>
            <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "2px" }}>
              Safely preserved &amp; reactivates automatically once renewed.
            </div>
          </div>

          <div style={{ padding: "12px 14px", borderRadius: "8px", background: "var(--paper)", border: "1px solid var(--line)" }}>
            <div style={{ fontSize: "11px", color: "var(--muted)" }}>Annual Subscription Fee</div>
            <div style={{ fontSize: "20px", fontWeight: 800, marginTop: "4px" }}>
              ETB {annualFeeEtb.toLocaleString()} / year
            </div>
            <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "2px" }}>
              {subscription?.currentPeriodEnd
                ? `Ended: ${new Date(subscription.currentPeriodEnd).toLocaleDateString()}`
                : "Immediate 365-day activation upon Ops verification"}
            </div>
          </div>
        </div>

        {settings && (
          <div style={{ padding: "12px 14px", borderRadius: "8px", background: "#f0fdfa", border: "1px solid #99f6e4", fontSize: "13px" }}>
            <strong>Pay Yabota Platform Account:</strong>
            <div style={{ marginTop: "6px", display: "grid", gap: "4px" }}>
              <span>
                • Telebirr Merchant: <code>{settings.platformTelebirrMerchantCode}</code> (Phone:{" "}
                <code>{settings.platformTelebirrPhone}</code>)
              </span>
              <span>
                • CBE Transfer: <code>{settings.platformCbeAccountNumber}</code> ({settings.platformCbeAccountHolder})
              </span>
            </div>
          </div>
        )}

        {pendingSubPayment && (
          <div style={{ padding: "12px 14px", borderRadius: "8px", background: "#fffbeb", border: "1px solid #fde68a", display: "flex", gap: "8px", alignItems: "center", fontSize: "13px", color: "#92400e" }}>
            <AlertTriangle size={16} />
            <span>
              Pending Verification: Transfer <strong>ETB {Number(pendingSubPayment.amountEtb).toLocaleString()}</strong>{" "}
              via {String(pendingSubPayment.provider).toUpperCase()} (Ref: <code>{pendingSubPayment.referenceCode}</code>)
              is awaiting Yabota Ops approval.
            </span>
          </div>
        )}

        {feedback && (
          <div className={feedback.type === "error" ? "error-message" : "success-message"}>
            {feedback.text}
          </div>
        )}

        <form onSubmit={handleRenewSubmit} style={{ display: "grid", gap: "12px", borderTop: "1px solid var(--line)", paddingTop: "14px" }}>
          <strong style={{ fontSize: "14px", display: "flex", alignItems: "center", gap: "6px" }}>
            <CheckCircle2 size={16} style={{ color: "var(--teal)" }} />
            Submit Annual Subscription Transfer Reference
          </strong>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px" }}>
            <div>
              <label className="label" style={{ fontSize: "12px" }}>Transfer Method</label>
              <select
                className="field"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
              >
                <option value="telebirr">Telebirr</option>
                <option value="cbe">CBE Bank Transfer</option>
                <option value="awash">Awash Bank</option>
                <option value="abyssinia">Bank of Abyssinia</option>
                <option value="dashen">Dashen Bank</option>
                <option value="other_bank">Other Bank</option>
              </select>
            </div>
            <div>
              <label className="label" style={{ fontSize: "12px" }}>Amount (ETB)</label>
              <input className="field" value={annualFeeEtb} readOnly />
            </div>
            <div>
              <label className="label" style={{ fontSize: "12px" }}>Transaction Reference (optional)</label>
              <input
                className="field"
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                placeholder="e.g. FT26330..."
              />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "10px", alignItems: "end" }}>
            <div>
              <label className="label" style={{ fontSize: "12px" }}>Receipt Screenshot *</label>
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <label className="btn btn-secondary" style={{ fontSize: "12px", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "5px" }}>
                  <Upload size={13} />
                  {uploadingReceipt ? "Uploading..." : receiptImageUrl ? "Receipt Uploaded ✓" : "Upload Receipt *"}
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
                {receiptImageUrl && (
                  <ReceiptPreviewLink
                    url={receiptImageUrl}
                    label="View"
                    style={{ fontSize: "12px" }}
                  />
                )}
              </div>
            </div>
            <div>
              <label className="label" style={{ fontSize: "12px" }}>Note (Optional)</label>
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
