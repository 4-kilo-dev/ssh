"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Landmark,
  Plus,
  Sparkles,
  Trash2,
  Wallet,
  XCircle,
} from "lucide-react";

interface VenueSettlementPanelProps {
  venueId: string;
  venueName: string;
  onStatusMessage: (msg: { type: "success" | "error"; text: string }) => void;
  onBookingsChanged?: () => void;
}

export function VenueSettlementPanel({
  venueId,
  venueName,
  onStatusMessage,
  onBookingsChanged,
}: VenueSettlementPanelProps) {
  const [payoutAccounts, setPayoutAccounts] = useState<any[]>([]);
  const [config, setConfig] = useState<any>(null);
  const [payouts, setPayouts] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any[]>([]);
  const [venuePayments, setVenuePayments] = useState<any[]>([]);
  const [statements, setStatements] = useState<any[]>([]);
  const [subscription, setSubscription] = useState<any>(null);
  const [platformSettings, setPlatformSettings] = useState<any>(null);

  // Add payout account form
  const [provider, setProvider] = useState<"cbe" | "telebirr">("cbe");
  const [holderName, setHolderName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [merchantCode, setMerchantCode] = useState("");
  const [savingAccount, setSavingAccount] = useState(false);

  // Partner B2B payment submission (subscription / boost / fee statement)
  const [payPurpose, setPayPurpose] = useState<
    "annual_subscription" | "premium_boost" | "fee_statement"
  >("annual_subscription");
  const [targetStatementId, setTargetStatementId] = useState("");
  const [payMethod, setPayMethod] = useState<"telebirr" | "cbe">("telebirr");
  const [payRef, setPayRef] = useState("");
  const [submittingPay, setSubmittingPay] = useState(false);
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const [acctRes, outRes, payRes, stmtRes, subRes, setRes] = await Promise.all([
        fetch(`/api/venues/${venueId}/payout-accounts`),
        fetch(`/api/venues/${venueId}/payouts`),
        fetch(`/api/payments?venueId=${encodeURIComponent(venueId)}`),
        fetch("/api/fee-statements"),
        fetch("/api/subscriptions"),
        fetch("/api/admin/settlement-settings"),
      ]);

      if (acctRes.ok) {
        const d = await acctRes.json();
        setPayoutAccounts(Array.isArray(d.payoutAccounts) ? d.payoutAccounts : []);
        setConfig(d.settlementConfig || null);
      }
      if (outRes.ok) {
        const d = await outRes.json();
        setPayouts(Array.isArray(d.payouts) ? d.payouts : []);
        setLedger(Array.isArray(d.commissionLedger) ? d.commissionLedger : []);
        if (d.config) setConfig(d.config);
      }
      if (payRes.ok) {
        const d = await payRes.json();
        setVenuePayments(Array.isArray(d.payments) ? d.payments : []);
      }
      if (stmtRes.ok) {
        const d = await stmtRes.json();
        setStatements(
          (Array.isArray(d.statements) ? d.statements : []).filter(
            (s: any) => s.partnerType === "venue" && s.partnerId === venueId
          )
        );
      }
      if (subRes.ok) {
        const d = await subRes.json();
        const mine = (Array.isArray(d.subscriptions) ? d.subscriptions : []).find(
          (s: any) => s.partnerType === "venue" && s.partnerId === venueId
        );
        setSubscription(mine || null);
      }
      if (setRes.ok) {
        const d = await setRes.json();
        setPlatformSettings(d.settings || null);
      }
    } catch {
      /* handled silently on initial load */
    }
  };

  useEffect(() => {
    if (venueId) {
      loadData();
    }
  }, [venueId]);

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holderName.trim() || !accountNumber.trim()) return;
    setSavingAccount(true);
    try {
      const res = await fetch(`/api/venues/${venueId}/payout-accounts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          accountHolderName: holderName.trim(),
          accountNumber: accountNumber.trim(),
          merchantCode: merchantCode.trim() || null,
          isPrimary: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add payout account");
      setHolderName("");
      setAccountNumber("");
      setMerchantCode("");
      onStatusMessage({
        type: "success",
        text: "Payout account added! Yabota operations will verify it for payouts and direct transfers.",
      });
      await loadData();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setSavingAccount(false);
    }
  };

  const handleDeleteAccount = async (accountId: string) => {
    try {
      const res = await fetch(`/api/venues/${venueId}/payout-accounts/${accountId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete payout account");
      onStatusMessage({ type: "success", text: "Payout account removed." });
      await loadData();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    }
  };

  const handleVerifyDirectDeposit = async (paymentId: string, action: "approve" | "reject") => {
    setBusyPaymentId(paymentId);
    try {
      const res = await fetch(`/api/payments/${paymentId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to verify direct customer deposit");
      onStatusMessage({
        type: "success",
        text:
          action === "approve"
            ? "Customer deposit verified and booking confirmed!"
            : "Customer deposit reference rejected.",
      });
      await loadData();
      onBookingsChanged?.();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleSubmitBillingPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payRef.trim()) return;
    setSubmittingPay(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: payPurpose,
          provider: payMethod,
          partnerType: "venue",
          partnerId: venueId,
          targetReferenceId: payPurpose === "fee_statement" ? targetStatementId : undefined,
          referenceCode: payRef.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit billing payment");
      setPayRef("");
      onStatusMessage({
        type: "success",
        text: `Reference '${data.payment.referenceCode}' submitted for Yabota verification.`,
      });
      await loadData();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setSubmittingPay(false);
    }
  };

  const pendingDirectDeposits = venuePayments.filter(
    (p) => p.collector === "venue" && p.status === "pending_verification"
  );

  const modeDescription =
    config?.effectiveSettlementMode === "gateway_split"
      ? "Gateway Split: Payments split automatically to your verified subaccount at checkout."
      : config?.effectiveSettlementMode === "direct_to_venue"
      ? "Direct to Venue: Customers transfer deposits directly to your verified account, and Yabota invoices commission via fee statements."
      : "Yabota Collected & Routed: Customers pay Yabota's Telebirr/CBE account, and Yabota routes net payouts (after commission) to your verified account.";

  return (
    <div className="card" style={{ padding: "24px", display: "grid", gap: "18px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "18px", display: "flex", alignItems: "center", gap: "8px" }}>
            <Wallet size={20} style={{ color: "var(--teal)" }} />
            Payout Accounts, Settlements &amp; Subscription — {venueName}
          </h3>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            {modeDescription}
          </p>
        </div>
        {config && (
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            <span className="pill" style={{ background: "var(--teal-soft)", color: "var(--teal-dark)", fontWeight: 700, fontSize: "11px" }}>
              Mode: {config.effectiveSettlementMode}
            </span>
            <span className="pill" style={{ background: "#f1f5f9", color: "#334155", fontSize: "11px" }}>
              Commission: {config.commissionValue}
              {config.commissionType === "percentage" ? "%" : " ETB"} ({config.commissionBasis})
            </span>
          </div>
        )}
      </div>

      {/* Direct-to-Venue Pending Customer Deposits */}
      {pendingDirectDeposits.length > 0 && (
        <div style={{ padding: "14px", borderRadius: "8px", background: "#fffbeb", border: "1px solid #fde68a", display: "grid", gap: "8px" }}>
          <strong style={{ fontSize: "13px", color: "#92400e" }}>
            Pending Customer Transfers Paid Directly to Your Account ({pendingDirectDeposits.length})
          </strong>
          {pendingDirectDeposits.map((p) => (
            <div
              key={p.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                fontSize: "12px",
                background: "#fff",
                padding: "8px 10px",
                borderRadius: "6px",
                border: "1px solid #fcd34d",
              }}
            >
              <div>
                <strong>ETB {Number(p.amountEtb).toLocaleString()}</strong> ({p.provider.toUpperCase()}) · Ref:{" "}
                <code>{p.referenceCode}</code> · Commission: ETB {Number(p.platformFeeEtb).toLocaleString()}
              </div>
              <div style={{ display: "flex", gap: "6px" }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busyPaymentId === p.id}
                  onClick={() => handleVerifyDirectDeposit(p.id, "approve")}
                  style={{ fontSize: "11px", padding: "4px 9px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                >
                  <CheckCircle2 size={12} /> Confirm Deposit
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busyPaymentId === p.id}
                  onClick={() => handleVerifyDirectDeposit(p.id, "reject")}
                  style={{ fontSize: "11px", padding: "4px 9px", color: "#b91c1c" }}
                >
                  <XCircle size={12} /> Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Payout Accounts */}
      <div style={{ display: "grid", gap: "10px" }}>
        <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 700, display: "flex", alignItems: "center", gap: "6px" }}>
          <Landmark size={15} style={{ color: "var(--teal)" }} />
          CBE &amp; Telebirr Receiving Accounts ({payoutAccounts.length})
        </h4>
        {payoutAccounts.length > 0 && (
          <div style={{ display: "grid", gap: "8px" }}>
            {payoutAccounts.map((acct) => (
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
                  <strong>{acct.provider.toUpperCase()}</strong> · <code>{acct.accountNumber}</code> ({acct.accountHolderName})
                  {acct.merchantCode ? ` · Merchant: ${acct.merchantCode}` : ""}
                  <span className="pill" style={{ marginLeft: "8px", fontSize: "10px" }}>
                    {acct.verified ? "Verified" : "Pending Verification"}
                  </span>
                  {acct.gatewaySubaccountId && (
                    <span className="pill" style={{ marginLeft: "6px", fontSize: "10px", background: "var(--teal-soft)", color: "var(--teal-dark)" }}>
                      Split: {acct.gatewayProvider || "gateway"} ({acct.gatewaySubaccountId})
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => handleDeleteAccount(acct.id)}
                  style={{ fontSize: "11px", padding: "4px 8px", color: "#a32a2a" }}
                >
                  <Trash2 size={12} /> Remove
                </button>
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={handleAddAccount}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
            gap: "10px",
            padding: "12px",
            background: "var(--paper)",
            borderRadius: "8px",
            border: "1px solid var(--line)",
            alignItems: "end",
          }}
        >
          <div>
            <label className="label" style={{ fontSize: "11px" }}>Method</label>
            <select
              className="field"
              value={provider}
              onChange={(e) => setProvider(e.target.value as "cbe" | "telebirr")}
            >
              <option value="cbe">CBE Bank Account</option>
              <option value="telebirr">Telebirr Merchant / Wallet</option>
            </select>
          </div>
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
            <label className="label" style={{ fontSize: "11px" }}>Merchant Code (optional)</label>
            <input
              className="field"
              value={merchantCode}
              onChange={(e) => setMerchantCode(e.target.value)}
              placeholder="Telebirr merchant code"
            />
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={savingAccount} style={{ width: "100%", fontSize: "12px" }}>
              <Plus size={14} /> {savingAccount ? "Saving..." : "Add Payout Account"}
            </button>
          </div>
        </form>
      </div>

      {/* Routed Payouts & Commission History */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "14px" }}>
        <div style={{ padding: "12px", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--paper)" }}>
          <h4 style={{ margin: "0 0 8px", fontSize: "13px", fontWeight: 700 }}>
            Routed Payouts from Yabota ({payouts.length})
          </h4>
          {payouts.length === 0 ? (
            <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>No payouts queued or disbursed yet.</p>
          ) : (
            <div style={{ display: "grid", gap: "6px", fontSize: "12px" }}>
              {payouts.map((po) => (
                <div key={po.id} style={{ padding: "8px", background: "#fff", borderRadius: "6px", border: "1px solid var(--line)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "6px" }}>
                    <strong>Net ETB {Number(po.netPayoutEtb).toLocaleString()}</strong>
                    <span className="pill" style={{ fontSize: "10px" }}>{po.status}</span>
                  </div>
                  <div style={{ color: "var(--muted)", fontSize: "11px" }}>
                    Gross ETB {Number(po.grossCollectedEtb).toLocaleString()} − Comm ETB {Number(po.commissionWithheldEtb).toLocaleString()}
                    {po.transferReference ? ` · Ref: ${po.transferReference}` : ""}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ padding: "12px", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--paper)" }}>
          <h4 style={{ margin: "0 0 8px", fontSize: "13px", fontWeight: 700 }}>
            Commission Ledger ({ledger.length}) &amp; Fee Statements ({statements.length})
          </h4>
          {ledger.length === 0 && statements.length === 0 ? (
            <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>No commission entries yet.</p>
          ) : (
            <div style={{ display: "grid", gap: "6px", fontSize: "12px" }}>
              {statements.map((st) => (
                <div key={st.id} style={{ padding: "8px", background: "#fff", borderRadius: "6px", border: "1px solid var(--line)" }}>
                  <strong>Statement: ETB {Number(st.totalAmountEtb).toLocaleString()}</strong> ·{" "}
                  <span className="pill" style={{ fontSize: "10px" }}>{st.status}</span>
                </div>
              ))}
              {ledger.slice(0, 5).map((cl) => (
                <div key={cl.id} style={{ padding: "8px", background: "#fff", borderRadius: "6px", border: "1px solid var(--line)" }}>
                  Comm: <strong>ETB {Number(cl.commissionEtb).toLocaleString()}</strong> ({cl.collectionMethod}) · {cl.status}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Annual Subscription & Optional Boost Payment */}
      <form
        onSubmit={handleSubmitBillingPayment}
        style={{
          padding: "14px",
          borderRadius: "8px",
          border: "1px solid var(--line)",
          background: "var(--paper)",
          display: "grid",
          gap: "10px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
          <strong style={{ fontSize: "13px", display: "flex", alignItems: "center", gap: "6px" }}>
            <Sparkles size={15} style={{ color: "var(--teal)" }} />
            Annual Subscription ({subscription ? subscription.status.replace(/_/g, " ") : "onboarding grace"}) &amp; Optional Boost
          </strong>
          {platformSettings && (
            <span style={{ fontSize: "11px", color: "var(--muted)" }}>
              Yabota Telebirr: <code>{platformSettings.platformTelebirrMerchantCode}</code> · CBE:{" "}
              <code>{platformSettings.platformCbeAccountNumber}</code>
            </span>
          )}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "10px", alignItems: "end" }}>
          <div>
            <label className="label" style={{ fontSize: "11px" }}>Pay For</label>
            <select
              className="field"
              value={payPurpose}
              onChange={(e) => setPayPurpose(e.target.value as any)}
            >
              <option value="annual_subscription">
                Annual Subscription (ETB {Number(platformSettings?.annualVenueSubscriptionEtb ?? 12000).toLocaleString()})
              </option>
              <option value="premium_boost">
                Optional Premium Boost (ETB {Number(platformSettings?.premiumBoostPriceEtb ?? 2500).toLocaleString()})
              </option>
              {statements.some((s) => s.status === "open" || s.status === "overdue") && (
                <option value="fee_statement">Open Commission Fee Statement</option>
              )}
            </select>
          </div>
          {payPurpose === "fee_statement" && (
            <div>
              <label className="label" style={{ fontSize: "11px" }}>Statement</label>
              <select
                className="field"
                value={targetStatementId}
                onChange={(e) => setTargetStatementId(e.target.value)}
                required
              >
                <option value="">Select statement...</option>
                {statements
                  .filter((s) => s.status === "open" || s.status === "overdue")
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id.slice(0, 8)} · ETB {s.totalAmountEtb - s.paidAmountEtb}
                    </option>
                  ))}
              </select>
            </div>
          )}
          <div>
            <label className="label" style={{ fontSize: "11px" }}>Method</label>
            <select
              className="field"
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as any)}
            >
              <option value="telebirr">Telebirr</option>
              <option value="cbe">CBE Transfer</option>
            </select>
          </div>
          <div>
            <label className="label" style={{ fontSize: "11px" }}>Transfer Reference *</label>
            <input
              className="field"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="e.g. FT26330..."
              required
            />
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={submittingPay} style={{ width: "100%", fontSize: "12px" }}>
              {submittingPay ? "Submitting..." : "Submit Payment Ref"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
