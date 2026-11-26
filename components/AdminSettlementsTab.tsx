"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowRightLeft,
  BadgeCheck,
  Building2,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Landmark,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wallet,
  XCircle,
} from "lucide-react";

interface VenueItem {
  id: string;
  name: string;
  area: string;
  type: string;
  settlementMode?: string | null;
  commissionTypeOverride?: string | null;
  commissionValueOverride?: number | null;
  verified?: boolean;
  boostStatus?: string;
}

interface AdminSettlementsTabProps {
  accountRole: string;
  venues: VenueItem[];
  onRefreshDirectory: () => void;
  onStatusMessage: (msg: { type: "success" | "error"; text: string }) => void;
}

export function AdminSettlementsTab({
  accountRole,
  venues,
  onRefreshDirectory,
  onStatusMessage,
}: AdminSettlementsTabProps) {
  const isSuperAdmin = accountRole === "super_admin";

  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<any>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [payouts, setPayouts] = useState<any[]>([]);
  const [statements, setStatements] = useState<any[]>([]);
  const [subscriptions, setSubscriptions] = useState<any[]>([]);

  // Global settings form
  const [savingSettings, setSavingSettings] = useState(false);

  // Per-venue override & payout account inspection
  const [selectedVenueId, setSelectedVenueId] = useState<string>("");
  const [venueOverrideMode, setVenueOverrideMode] = useState<string>("");
  const [venueOverrideCommType, setVenueOverrideCommType] = useState<string>("");
  const [venueOverrideCommVal, setVenueOverrideCommVal] = useState<string>("");
  const [venuePayoutAccounts, setVenuePayoutAccounts] = useState<any[]>([]);
  const [subaccountInputs, setSubaccountInputs] = useState<
    Record<string, { gatewayProvider: string; gatewaySubaccountId: string }>
  >({});

  // Payout transfer reference inputs
  const [payoutRefInputs, setPayoutRefInputs] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [setRes, payRes, outRes, stmtRes, subRes] = await Promise.all([
        fetch("/api/admin/settlement-settings"),
        fetch("/api/payments"),
        fetch("/api/admin/payouts"),
        fetch("/api/fee-statements"),
        fetch("/api/subscriptions"),
      ]);

      if (setRes.ok) {
        const d = await setRes.json();
        setSettings(d.settings || null);
      }
      if (payRes.ok) {
        const d = await payRes.json();
        setPayments(Array.isArray(d.payments) ? d.payments : []);
      }
      if (outRes.ok) {
        const d = await outRes.json();
        setPayouts(Array.isArray(d.payouts) ? d.payouts : []);
      }
      if (stmtRes.ok) {
        const d = await stmtRes.json();
        setStatements(Array.isArray(d.statements) ? d.statements : []);
      }
      if (subRes.ok) {
        const d = await subRes.json();
        setSubscriptions(Array.isArray(d.subscriptions) ? d.subscriptions : []);
      }
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message || "Failed to load settlement data" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (!selectedVenueId && venues.length > 0) {
      setSelectedVenueId(venues[0].id);
    }
  }, [venues, selectedVenueId]);

  useEffect(() => {
    const v = venues.find((item) => item.id === selectedVenueId);
    if (!v) return;
    setVenueOverrideMode(v.settlementMode ?? "");
    setVenueOverrideCommType(v.commissionTypeOverride ?? "");
    setVenueOverrideCommVal(
      v.commissionValueOverride !== null && v.commissionValueOverride !== undefined
        ? String(v.commissionValueOverride)
        : ""
    );

    fetch(`/api/venues/${v.id}/payout-accounts`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const list = Array.isArray(data?.payoutAccounts) ? data.payoutAccounts : [];
        setVenuePayoutAccounts(list);
        const inputs: Record<string, { gatewayProvider: string; gatewaySubaccountId: string }> = {};
        for (const a of list) {
          inputs[a.id] = {
            gatewayProvider: a.gatewayProvider || "chapa",
            gatewaySubaccountId: a.gatewaySubaccountId || "",
          };
        }
        setSubaccountInputs(inputs);
      })
      .catch(() => setVenuePayoutAccounts([]));
  }, [selectedVenueId, venues]);

  const handleSaveGlobalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings || !isSuperAdmin) return;
    setSavingSettings(true);
    try {
      const res = await fetch("/api/admin/settlement-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update settings");
      setSettings(data.settings);
      onStatusMessage({ type: "success", text: "Platform settlement policy updated." });
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleVerifyPayment = async (paymentId: string, action: "approve" | "reject") => {
    setBusyId(paymentId);
    try {
      const rejectionReason =
        action === "reject"
          ? window.prompt("Reason for rejecting reference code:", "Invalid reference / mismatch") ||
            "Rejected by operations"
          : undefined;
      const res = await fetch(`/api/payments/${paymentId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, rejectionReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to verify payment");
      onStatusMessage({
        type: "success",
        text: `Payment ${action === "approve" ? "approved & settled" : "rejected"}.`,
      });
      await loadAll();
      onRefreshDirectory();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleSimulateSplit = async (paymentId: string) => {
    setBusyId(paymentId);
    try {
      const res = await fetch(`/api/payments/${paymentId}/simulate-split`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: "charge.success" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Split simulation failed");
      onStatusMessage({
        type: "success",
        text: "Signed gateway split webhook processed — commission & payout settled atomically.",
      });
      await loadAll();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleDisbursePayout = async (
    payoutId: string,
    status: "processing" | "paid"
  ) => {
    const transferReference = payoutRefInputs[payoutId]?.trim() || "";
    if (status === "paid" && !transferReference) {
      onStatusMessage({
        type: "error",
        text: "Enter the outbound CBE FT or Telebirr reference before marking Paid.",
      });
      return;
    }

    setBusyId(payoutId);
    try {
      const res = await fetch(`/api/admin/payouts/${payoutId}/disburse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          transferReference: status === "paid" ? transferReference : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update payout");
      onStatusMessage({
        type: "success",
        text: status === "paid" ? `Venue payout disbursed (${transferReference}).` : "Marked as processing.",
      });
      await loadAll();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveVenueOverride = async () => {
    if (!selectedVenueId) return;
    setBusyId(`venue-${selectedVenueId}`);
    try {
      const res = await fetch(`/api/venues/${selectedVenueId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settlementMode: venueOverrideMode || "",
          commissionTypeOverride: venueOverrideCommType || "",
          commissionValueOverride: venueOverrideCommVal || "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save venue settlement override");
      onStatusMessage({ type: "success", text: `Updated settlement override for '${data.venue.name}'.` });
      onRefreshDirectory();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleVenueVerifyOrBoost = async (
    venueId: string,
    kind: "verify" | "boost",
    nextVal: boolean
  ) => {
    setBusyId(`${kind}-${venueId}`);
    try {
      const res = await fetch(
        kind === "verify" ? `/api/venues/${venueId}/verify` : `/api/venues/${venueId}/boost`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            kind === "verify"
              ? { verified: nextVal }
              : { boostStatus: nextVal ? "boosted" : "standard", durationDays: 30 }
          ),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update venue badge");
      onStatusMessage({
        type: "success",
        text: kind === "verify" ? "Venue verification badge updated." : "Venue boost placement updated.",
      });
      onRefreshDirectory();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyPayoutAccount = async (acctId: string, verified: boolean) => {
    if (!selectedVenueId) return;
    const sub = subaccountInputs[acctId] || { gatewayProvider: "chapa", gatewaySubaccountId: "" };
    setBusyId(acctId);
    try {
      const res = await fetch(`/api/venues/${selectedVenueId}/payout-accounts/${acctId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          verified,
          gatewayProvider: sub.gatewayProvider || null,
          gatewaySubaccountId: sub.gatewaySubaccountId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update payout account");
      setVenuePayoutAccounts((prev) =>
        prev.map((a) => (a.id === acctId ? data.payoutAccount : a))
      );
      onStatusMessage({
        type: "success",
        text: verified ? "Venue payout account verified." : "Venue payout account unverified.",
      });
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleGenerateVenueStatement = async () => {
    if (!selectedVenueId) return;
    setBusyId(`stmt-gen-${selectedVenueId}`);
    try {
      const res = await fetch("/api/fee-statements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "from_ledger", venueId: selectedVenueId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate fee statement");
      onStatusMessage({
        type: "success",
        text: `Generated fee statement for ETB ${data.statement.totalAmountEtb.toLocaleString()}.`,
      });
      await loadAll();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleSubscriptionStatusChange = async (
    partnerType: "venue" | "vendor",
    partnerId: string,
    status: "onboarding_grace" | "active" | "past_due" | "suspended"
  ) => {
    setBusyId(`sub-${partnerId}`);
    try {
      const res = await fetch("/api/subscriptions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partnerType, partnerId, status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update subscription");
      onStatusMessage({ type: "success", text: `Subscription status updated to '${status}'.` });
      await loadAll();
      onRefreshDirectory();
    } catch (err: any) {
      onStatusMessage({ type: "error", text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const selectedVenue = venues.find((v) => v.id === selectedVenueId) || null;
  const pendingPayments = payments.filter((p) => p.status === "pending_verification");
  const pendingPayouts = payouts.filter(
    (p) => p.status === "pending_payout" || p.status === "processing"
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
        <div>
          <h2 style={{ fontSize: "18px", fontWeight: 700, margin: 0, display: "flex", alignItems: "center", gap: "8px" }}>
            <Wallet size={20} style={{ color: "var(--teal)" }} />
            Settlements, Payouts &amp; Revenue Controls
          </h2>
          <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--muted)" }}>
            Switch smoothly between Yabota-Collected Routing, Direct-to-Venue, and Automated Gateway Split.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="btn btn-secondary"
          style={{ fontSize: "12px", padding: "6px 12px", display: "inline-flex", alignItems: "center", gap: "6px" }}
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          Refresh Ledger
        </button>
      </div>

      {/* 1. Global Settlement & Pricing Policy */}
      {settings && (
        <form
          onSubmit={handleSaveGlobalSettings}
          className="card"
          style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
            <div>
              <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
                <Landmark size={16} style={{ color: "var(--teal)" }} />
                Platform Settlement Mode, Commission &amp; Collection Accounts
              </h3>
              <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--muted)" }}>
                Default settlement applies to every venue without an explicit per-venue override.
              </p>
            </div>
            {!isSuperAdmin && (
              <span className="pill" style={{ fontSize: "11px", background: "#f1f5f9", color: "#475569" }}>
                Read-Only (Super Admin Only)
              </span>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "12px" }}>
            <div>
              <label className="label">Default Settlement Mode</label>
              <select
                className="field"
                disabled={!isSuperAdmin}
                value={settings.defaultSettlementMode}
                onChange={(e) => setSettings({ ...settings, defaultSettlementMode: e.target.value })}
              >
                <option value="platform_collected">1. Yabota Collects &amp; Routes (Escrow)</option>
                <option value="direct_to_venue">2. Direct to Venue + Statements</option>
                <option value="gateway_split">3. Automated Gateway Split</option>
              </select>
            </div>
            <div>
              <label className="label">Commission Type</label>
              <select
                className="field"
                disabled={!isSuperAdmin}
                value={settings.defaultCommissionType}
                onChange={(e) => setSettings({ ...settings, defaultCommissionType: e.target.value })}
              >
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed Flat Fee (ETB)</option>
              </select>
            </div>
            <div>
              <label className="label">
                Commission Value ({settings.defaultCommissionType === "percentage" ? "%" : "ETB"})
              </label>
              <input
                type="number"
                min={0}
                className="field"
                disabled={!isSuperAdmin}
                value={settings.defaultCommissionValue}
                onChange={(e) =>
                  setSettings({ ...settings, defaultCommissionValue: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <label className="label">Commission Basis</label>
              <select
                className="field"
                disabled={!isSuperAdmin}
                value={settings.defaultCommissionBasis}
                onChange={(e) => setSettings({ ...settings, defaultCommissionBasis: e.target.value })}
              >
                <option value="payment">Per Deposit / Payment</option>
                <option value="subtotal">Full Booking Subtotal</option>
              </select>
            </div>
            <div>
              <label className="label">Annual Venue Fee (ETB)</label>
              <input
                type="number"
                min={0}
                className="field"
                disabled={!isSuperAdmin}
                value={settings.annualVenueSubscriptionEtb}
                onChange={(e) =>
                  setSettings({ ...settings, annualVenueSubscriptionEtb: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <label className="label">Annual Vendor Fee (ETB)</label>
              <input
                type="number"
                min={0}
                className="field"
                disabled={!isSuperAdmin}
                value={settings.annualVendorSubscriptionEtb}
                onChange={(e) =>
                  setSettings({ ...settings, annualVendorSubscriptionEtb: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <label className="label">Boost Price (ETB / {settings.premiumBoostDurationDays}d)</label>
              <input
                type="number"
                min={0}
                className="field"
                disabled={!isSuperAdmin}
                value={settings.premiumBoostPriceEtb}
                onChange={(e) =>
                  setSettings({ ...settings, premiumBoostPriceEtb: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <label className="label">Yabota CBE Account Number</label>
              <input
                className="field"
                disabled={!isSuperAdmin}
                value={settings.platformCbeAccountNumber}
                onChange={(e) =>
                  setSettings({ ...settings, platformCbeAccountNumber: e.target.value })
                }
              />
            </div>
            <div>
              <label className="label">Yabota CBE Account Holder</label>
              <input
                className="field"
                disabled={!isSuperAdmin}
                value={settings.platformCbeAccountHolder}
                onChange={(e) =>
                  setSettings({ ...settings, platformCbeAccountHolder: e.target.value })
                }
              />
            </div>
            <div>
              <label className="label">Yabota Telebirr Merchant</label>
              <input
                className="field"
                disabled={!isSuperAdmin}
                value={settings.platformTelebirrMerchantCode}
                onChange={(e) =>
                  setSettings({ ...settings, platformTelebirrMerchantCode: e.target.value })
                }
              />
            </div>
            <div>
              <label className="label">Yabota Telebirr Phone</label>
              <input
                className="field"
                disabled={!isSuperAdmin}
                value={settings.platformTelebirrPhone}
                onChange={(e) =>
                  setSettings({ ...settings, platformTelebirrPhone: e.target.value })
                }
              />
            </div>
          </div>

          {isSuperAdmin && (
            <div style={{ marginTop: "12px", display: "flex", justifyContent: "flex-end" }}>
              <button type="submit" className="btn btn-primary" disabled={savingSettings} style={{ fontSize: "12px" }}>
                {savingSettings ? "Saving..." : "Save Global Settlement Policy"}
              </button>
            </div>
          )}
        </form>
      )}

      {/* 2. Inbound Payment Verification Queue */}
      <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
        <h3 style={{ margin: "0 0 10px", fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
          <CreditCard size={16} style={{ color: "var(--teal)" }} />
          Inbound Payments &amp; Verification Queue ({pendingPayments.length} pending · {payments.length} total)
        </h3>
        {payments.length === 0 ? (
          <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>No payment submissions yet.</p>
        ) : (
          <div style={{ display: "grid", gap: "10px" }}>
            {payments.slice(0, 20).map((p) => (
              <div
                key={p.id}
                style={{
                  padding: "12px",
                  borderRadius: "8px",
                  border: "1px solid var(--line)",
                  background: p.status === "pending_verification" ? "#fffbeb" : "#fafbf9",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "10px",
                }}
              >
                <div style={{ fontSize: "12px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <strong>ETB {Number(p.amountEtb).toLocaleString()}</strong>
                    <span className="pill" style={{ fontSize: "10px" }}>{p.purpose}</span>
                    <span className="pill" style={{ fontSize: "10px" }}>{p.settlementMode}</span>
                    <span className="pill" style={{ fontSize: "10px" }}>{p.status}</span>
                  </div>
                  <div style={{ color: "var(--muted)", marginTop: "4px" }}>
                    {p.venueName || "Platform"} · Payer: {p.payerName || "User"} ({p.payerPhone || "—"}) · Ref:{" "}
                    <code>{p.referenceCode}</code> · Fee: ETB {Number(p.platformFeeEtb).toLocaleString()}
                  </div>
                </div>

                {p.status === "pending_verification" && (
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                    {p.collector === "gateway" ? (
                      isSuperAdmin && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={busyId === p.id}
                          onClick={() => handleSimulateSplit(p.id)}
                          style={{ fontSize: "11px", padding: "5px 10px" }}
                        >
                          Simulate Signed Split Webhook
                        </button>
                      )
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={busyId === p.id}
                          onClick={() => handleVerifyPayment(p.id, "approve")}
                          style={{ fontSize: "11px", padding: "5px 10px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                        >
                          <CheckCircle2 size={13} /> Verify &amp; Settle
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busyId === p.id}
                          onClick={() => handleVerifyPayment(p.id, "reject")}
                          style={{ fontSize: "11px", padding: "5px 10px", color: "#b91c1c" }}
                        >
                          <XCircle size={13} /> Reject
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Outbound Venue Payouts Queue (platform_collected routing) */}
      <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
        <h3 style={{ margin: "0 0 10px", fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
          <ArrowRightLeft size={16} style={{ color: "var(--teal)" }} />
          Venue Payouts Queue ({pendingPayouts.length} waiting disbursement · {payouts.length} total)
        </h3>
        {payouts.length === 0 ? (
          <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>
            No venue payouts queued yet. Approving a platform-collected booking deposit automatically creates one here.
          </p>
        ) : (
          <div style={{ display: "grid", gap: "10px" }}>
            {payouts.map((po) => (
              <div
                key={po.id}
                style={{
                  padding: "12px",
                  borderRadius: "8px",
                  border: "1px solid var(--line)",
                  background: "#fafbf9",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "10px",
                }}
              >
                <div style={{ fontSize: "12px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <strong>{po.venueName}</strong>
                    <span className="pill" style={{ fontSize: "10px" }}>{po.status}</span>
                    <span>
                      Gross ETB {Number(po.grossCollectedEtb).toLocaleString()} − Comm ETB{" "}
                      {Number(po.commissionWithheldEtb).toLocaleString()} ={" "}
                      <strong>Net ETB {Number(po.netPayoutEtb).toLocaleString()}</strong>
                    </span>
                  </div>
                  <div style={{ color: "var(--muted)", marginTop: "4px" }}>
                    Destination:{" "}
                    {po.destinationAccount
                      ? `${po.destinationAccount.provider.toUpperCase()} ${po.destinationAccount.accountNumber} (${po.destinationAccount.accountHolderName})`
                      : "No payout account on file"}
                    {po.transferReference ? ` · Transfer Ref: ${po.transferReference}` : ""}
                  </div>
                </div>

                {(po.status === "pending_payout" || po.status === "processing") && (
                  <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                    {po.status === "pending_payout" && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyId === po.id}
                        onClick={() => handleDisbursePayout(po.id, "processing")}
                        style={{ fontSize: "11px", padding: "5px 9px" }}
                      >
                        Mark Processing
                      </button>
                    )}
                    {isSuperAdmin && (
                      <>
                        <input
                          className="field"
                          placeholder="Outbound CBE FT / Telebirr Ref"
                          value={payoutRefInputs[po.id] ?? ""}
                          onChange={(e) =>
                            setPayoutRefInputs({ ...payoutRefInputs, [po.id]: e.target.value })
                          }
                          style={{ width: "185px", fontSize: "11px", padding: "5px 8px" }}
                        />
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={busyId === po.id}
                          onClick={() => handleDisbursePayout(po.id, "paid")}
                          style={{ fontSize: "11px", padding: "5px 10px" }}
                        >
                          Mark Paid
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. Per-Venue Settlement Override, Payout Account Verification & Statement Generator */}
      <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
        <h3 style={{ margin: "0 0 12px", fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
          <Building2 size={16} style={{ color: "var(--teal)" }} />
          Per-Venue Settlement Override, Payout Verification &amp; Badges
        </h3>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "10px", marginBottom: "12px" }}>
          <div>
            <label className="label">Select Venue</label>
            <select
              className="field"
              value={selectedVenueId}
              onChange={(e) => setSelectedVenueId(e.target.value)}
            >
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.area})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Settlement Override</label>
            <select
              className="field"
              value={venueOverrideMode}
              onChange={(e) => setVenueOverrideMode(e.target.value)}
            >
              <option value="">Inherit Global Default</option>
              <option value="platform_collected">Yabota Collects &amp; Routes</option>
              <option value="direct_to_venue">Direct to Venue + Invoice</option>
              <option value="gateway_split">Automated Gateway Split</option>
            </select>
          </div>
          <div>
            <label className="label">Commission Override Type</label>
            <select
              className="field"
              value={venueOverrideCommType}
              onChange={(e) => setVenueOverrideCommType(e.target.value)}
            >
              <option value="">Inherit Platform Default</option>
              <option value="percentage">Percentage (%)</option>
              <option value="fixed">Fixed (ETB)</option>
            </select>
          </div>
          <div>
            <label className="label">Commission Override Value</label>
            <input
              type="number"
              min={0}
              className="field"
              placeholder="Inherit"
              value={venueOverrideCommVal}
              onChange={(e) => setVenueOverrideCommVal(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "14px" }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!selectedVenueId || busyId === `venue-${selectedVenueId}`}
            onClick={handleSaveVenueOverride}
            style={{ fontSize: "12px" }}
          >
            Save Venue Settlement Override
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!selectedVenueId || busyId === `stmt-gen-${selectedVenueId}`}
            onClick={handleGenerateVenueStatement}
            style={{ fontSize: "12px" }}
          >
            <DollarSign size={13} /> Generate Direct Commission Statement
          </button>
          {isSuperAdmin && selectedVenue && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busyId === `verify-${selectedVenue.id}`}
                onClick={() =>
                  handleToggleVenueVerifyOrBoost(
                    selectedVenue.id,
                    "verify",
                    !selectedVenue.verified
                  )
                }
                style={{ fontSize: "12px" }}
              >
                <BadgeCheck size={13} />{" "}
                {selectedVenue.verified ? "Remove Verified Badge" : "Grant Verified Badge"}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busyId === `boost-${selectedVenue.id}`}
                onClick={() =>
                  handleToggleVenueVerifyOrBoost(
                    selectedVenue.id,
                    "boost",
                    selectedVenue.boostStatus !== "boosted"
                  )
                }
                style={{ fontSize: "12px" }}
              >
                <Sparkles size={13} />{" "}
                {selectedVenue.boostStatus === "boosted" ? "Remove Boost" : "Grant 30d Boost"}
              </button>
            </>
          )}
        </div>

        {/* Venue Payout Accounts */}
        {selectedVenue && (
          <div style={{ paddingTop: "10px", borderTop: "1px dashed var(--line)" }}>
            <strong style={{ fontSize: "13px" }}>
              Payout Accounts for {selectedVenue.name} ({venuePayoutAccounts.length})
            </strong>
            {venuePayoutAccounts.length === 0 ? (
              <p style={{ fontSize: "12px", color: "var(--muted)", margin: "6px 0 0" }}>
                Venue has not added any CBE or Telebirr payout accounts yet.
              </p>
            ) : (
              <div style={{ display: "grid", gap: "8px", marginTop: "8px" }}>
                {venuePayoutAccounts.map((acct) => (
                  <div
                    key={acct.id}
                    style={{
                      padding: "10px",
                      borderRadius: "8px",
                      border: "1px solid var(--line)",
                      background: "#fafbf9",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "8px",
                      fontSize: "12px",
                    }}
                  >
                    <div>
                      <strong>{acct.provider.toUpperCase()}</strong> · <code>{acct.accountNumber}</code> ({acct.accountHolderName})
                      <span className="pill" style={{ marginLeft: "6px", fontSize: "10px" }}>
                        {acct.verified ? "Verified" : "Unverified"}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                      <select
                        className="field"
                        value={subaccountInputs[acct.id]?.gatewayProvider || "chapa"}
                        onChange={(e) =>
                          setSubaccountInputs({
                            ...subaccountInputs,
                            [acct.id]: {
                              ...(subaccountInputs[acct.id] || { gatewaySubaccountId: "" }),
                              gatewayProvider: e.target.value,
                            },
                          })
                        }
                        style={{ width: "120px", fontSize: "11px", padding: "4px 6px" }}
                      >
                        <option value="chapa">Chapa</option>
                        <option value="arifpay">ArifPay</option>
                        <option value="santimpay">SantimPay</option>
                      </select>
                      <input
                        className="field"
                        placeholder="Split Subaccount ID"
                        value={subaccountInputs[acct.id]?.gatewaySubaccountId || ""}
                        onChange={(e) =>
                          setSubaccountInputs({
                            ...subaccountInputs,
                            [acct.id]: {
                              ...(subaccountInputs[acct.id] || { gatewayProvider: "chapa" }),
                              gatewaySubaccountId: e.target.value,
                            },
                          })
                        }
                        style={{ width: "155px", fontSize: "11px", padding: "4px 6px" }}
                      />
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busyId === acct.id}
                        onClick={() => handleVerifyPayoutAccount(acct.id, true)}
                        style={{ fontSize: "11px", padding: "4px 8px" }}
                      >
                        Verify &amp; Save Subaccount
                      </button>
                      {acct.verified && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busyId === acct.id}
                          onClick={() => handleVerifyPayoutAccount(acct.id, false)}
                          style={{ fontSize: "11px", padding: "4px 8px" }}
                        >
                          Unverify
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 5. Fee Statements & Annual Subscriptions */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "16px" }}>
        <div className="card" style={{ padding: "16px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
          <h3 style={{ margin: "0 0 10px", fontSize: "15px", fontWeight: 600 }}>
            Direct-to-Venue &amp; Vendor Fee Statements ({statements.length})
          </h3>
          {statements.length === 0 ? (
            <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>No fee statements issued yet.</p>
          ) : (
            <div style={{ display: "grid", gap: "8px" }}>
              {statements.map((st) => (
                <div
                  key={st.id}
                  style={{
                    padding: "10px",
                    border: "1px solid var(--line)",
                    borderRadius: "8px",
                    fontSize: "12px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                  }}
                >
                  <div>
                    <strong>{st.partnerName}</strong> ({st.partnerType}) ·{" "}
                    <strong>ETB {Number(st.totalAmountEtb).toLocaleString()}</strong>
                    <div style={{ color: "var(--muted)" }}>
                      Status: {st.status} · Paid: ETB {Number(st.paidAmountEtb).toLocaleString()}
                    </div>
                  </div>
                  {isSuperAdmin && st.status !== "paid" && st.status !== "waived" && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={async () => {
                        await fetch(`/api/fee-statements/${st.id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ status: "waived" }),
                        });
                        await loadAll();
                      }}
                      style={{ fontSize: "11px", padding: "4px 8px" }}
                    >
                      Waive
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card" style={{ padding: "16px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
          <h3 style={{ margin: "0 0 10px", fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
            <ShieldCheck size={16} style={{ color: "var(--teal)" }} />
            Partner Annual Subscriptions ({subscriptions.length})
          </h3>
          {selectedVenue && (
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "10px" }}>
              <span style={{ fontSize: "11px", color: "var(--muted)", alignSelf: "center" }}>
                Quick Set ({selectedVenue.name}):
              </span>
              {(["onboarding_grace", "past_due", ...(isSuperAdmin ? ["active", "suspended"] : [])] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    className="btn btn-secondary"
                    disabled={busyId === `sub-${selectedVenue.id}`}
                    onClick={() => handleSubscriptionStatusChange("venue", selectedVenue.id, st as any)}
                    style={{ fontSize: "10px", padding: "3px 7px" }}
                  >
                    {st}
                  </button>
                )
              )}
            </div>
          )}
          {subscriptions.length === 0 ? (
            <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>
              No explicit subscription records yet (partners start visible until suspended).
            </p>
          ) : (
            <div style={{ display: "grid", gap: "8px" }}>
              {subscriptions.map((sub) => (
                <div
                  key={sub.id}
                  style={{
                    padding: "10px",
                    border: "1px solid var(--line)",
                    borderRadius: "8px",
                    fontSize: "12px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                  }}
                >
                  <div>
                    <strong>{sub.partnerName}</strong> ({sub.partnerType}) ·{" "}
                    <span className="pill" style={{ fontSize: "10px" }}>{sub.status}</span>
                    <div style={{ color: "var(--muted)" }}>
                      ETB {Number(sub.annualFeeEtb).toLocaleString()} · Ends{" "}
                      {new Date(sub.currentPeriodEnd).toLocaleDateString()}
                    </div>
                  </div>
                  {isSuperAdmin && sub.status !== "suspended" && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() =>
                        handleSubscriptionStatusChange(sub.partnerType, sub.partnerId, "suspended")
                      }
                      style={{ fontSize: "11px", padding: "4px 8px", color: "#b91c1c" }}
                    >
                      Suspend
                    </button>
                  )}
                  {isSuperAdmin && sub.status === "suspended" && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() =>
                        handleSubscriptionStatusChange(sub.partnerType, sub.partnerId, "active")
                      }
                      style={{ fontSize: "11px", padding: "4px 8px" }}
                    >
                      Restore Active
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
