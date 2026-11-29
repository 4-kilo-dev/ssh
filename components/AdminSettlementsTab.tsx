"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, Wallet } from "lucide-react";
import { PlatformSettingsCard } from "./admin/settlements/PlatformSettingsCard";
import { PaymentsQueueCard } from "./admin/settlements/PaymentsQueueCard";
import { PayoutsQueueCard } from "./admin/settlements/PayoutsQueueCard";
import { VenueOverridesCard } from "./admin/settlements/VenueOverridesCard";
import { StatementsAndSubscriptionsCard } from "./admin/settlements/StatementsAndSubscriptionsCard";
import type {
  AdminSettlementsTabProps,
  PaymentRecord,
  PayoutRecord,
  SettlementSettingsRecord,
  StatementRecord,
  SubscriptionRecord,
  VenueItem,
  VenuePayoutAccountRecord,
} from "./admin/settlements/types";

export type { VenueItem, AdminSettlementsTabProps };

export function AdminSettlementsTab({
  accountRole,
  venues,
  onRefreshDirectory,
  onStatusMessage,
}: AdminSettlementsTabProps) {
  const isSuperAdmin = accountRole === "super_admin";

  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<SettlementSettingsRecord | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [statements, setStatements] = useState<StatementRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [savingSettings, setSavingSettings] = useState(false);

  const [selectedVenueId, setSelectedVenueId] = useState<string>("");
  const [venueOverrideMode, setVenueOverrideMode] = useState<string>("");
  const [venueOverrideCommType, setVenueOverrideCommType] = useState<string>("");
  const [venueOverrideCommVal, setVenueOverrideCommVal] = useState<string>("");
  const [venuePayoutAccounts, setVenuePayoutAccounts] = useState<VenuePayoutAccountRecord[]>([]);
  const [subaccountInputs, setSubaccountInputs] = useState<
    Record<string, { gatewayProvider: string; gatewaySubaccountId: string }>
  >({});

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

      if (setRes.ok) setSettings((await setRes.json()).settings || null);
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
    } catch (err: unknown) {
      onStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load settlement data",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        const list: VenuePayoutAccountRecord[] = Array.isArray(data?.payoutAccounts)
          ? data.payoutAccounts
          : [];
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
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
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
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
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
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleDisbursePayout = async (payoutId: string, status: "processing" | "paid") => {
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
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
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
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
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
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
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
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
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
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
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
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleWaiveStatement = async (statementId: string) => {
    await fetch(`/api/fee-statements/${statementId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "waived" }),
    });
    await loadAll();
  };

  const selectedVenue = venues.find((v) => v.id === selectedVenueId) || null;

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

      {settings && (
        <PlatformSettingsCard
          settings={settings}
          setSettings={setSettings}
          isSuperAdmin={isSuperAdmin}
          savingSettings={savingSettings}
          onSave={handleSaveGlobalSettings}
        />
      )}

      <PaymentsQueueCard
        payments={payments}
        isSuperAdmin={isSuperAdmin}
        busyId={busyId}
        onSimulateSplit={handleSimulateSplit}
        onVerifyPayment={handleVerifyPayment}
      />

      <PayoutsQueueCard
        payouts={payouts}
        isSuperAdmin={isSuperAdmin}
        busyId={busyId}
        payoutRefInputs={payoutRefInputs}
        setPayoutRefInputs={setPayoutRefInputs}
        onDisbursePayout={handleDisbursePayout}
      />

      <VenueOverridesCard
        venues={venues}
        selectedVenue={selectedVenue}
        selectedVenueId={selectedVenueId}
        setSelectedVenueId={setSelectedVenueId}
        venueOverrideMode={venueOverrideMode}
        setVenueOverrideMode={setVenueOverrideMode}
        venueOverrideCommType={venueOverrideCommType}
        setVenueOverrideCommType={setVenueOverrideCommType}
        venueOverrideCommVal={venueOverrideCommVal}
        setVenueOverrideCommVal={setVenueOverrideCommVal}
        venuePayoutAccounts={venuePayoutAccounts}
        subaccountInputs={subaccountInputs}
        setSubaccountInputs={setSubaccountInputs}
        isSuperAdmin={isSuperAdmin}
        busyId={busyId}
        onSaveOverride={handleSaveVenueOverride}
        onGenerateStatement={handleGenerateVenueStatement}
        onToggleVerifyOrBoost={handleToggleVenueVerifyOrBoost}
        onVerifyPayoutAccount={handleVerifyPayoutAccount}
      />

      <StatementsAndSubscriptionsCard
        statements={statements}
        subscriptions={subscriptions}
        selectedVenue={selectedVenue}
        isSuperAdmin={isSuperAdmin}
        busyId={busyId}
        onWaiveStatement={handleWaiveStatement}
        onSubscriptionStatusChange={handleSubscriptionStatusChange}
      />
    </div>
  );
}
