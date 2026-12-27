"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Wallet } from "lucide-react";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import { PlatformSettingsCard } from "./admin/settlements/PlatformSettingsCard";
import { CreditCallQueueCard } from "./admin/settlements/CreditCallQueueCard";
import { PaymentsQueueCard } from "./admin/settlements/PaymentsQueueCard";
import { VenueOverridesCard } from "./admin/settlements/VenueOverridesCard";
import { StatementsAndSubscriptionsCard } from "./admin/settlements/StatementsAndSubscriptionsCard";
import { ModerationInspectorCard } from "./admin/settlements/ModerationInspectorCard";
import type {
  AdminChatThreadSummary,
  AdminSettlementsTabProps,
  CategoryMonetizationConfigRecord,
  CreditCallQueueEntry,
  ModerationFlagRecord,
  ModerationRuleRecord,
  PaymentRecord,
  SettlementSettingsRecord,
  SubscriptionRecord,
  VendorSummaryItem,
  VenueItem,
  VenueReceivingAccountRecord,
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
  const [callQueue, setCallQueue] = useState<CreditCallQueueEntry[]>([]);
  const [categoryConfigs, setCategoryConfigs] = useState<CategoryMonetizationConfigRecord[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [vendorsList, setVendorsList] = useState<VendorSummaryItem[]>([]);
  const [chats, setChats] = useState<AdminChatThreadSummary[]>([]);
  const [flags, setFlags] = useState<ModerationFlagRecord[]>([]);
  const [rules, setRules] = useState<ModerationRuleRecord[]>([]);
  const [savingSettings, setSavingSettings] = useState(false);

  const [selectedVenueId, setSelectedVenueId] = useState<string>("");
  const [venueOverrideCommType, setVenueOverrideCommType] = useState<string>("");
  const [venueOverrideCommVal, setVenueOverrideCommVal] = useState<string>("");
  const [venueOverrideFloorPct, setVenueOverrideFloorPct] = useState<string>("");
  const [venueReceivingAccounts, setVenueReceivingAccounts] = useState<VenueReceivingAccountRecord[]>([]);

  const [selectedVendorId, setSelectedVendorId] = useState<string>("");
  const [vendorOverrideCommType, setVendorOverrideCommType] = useState<string>("");
  const [vendorOverrideCommVal, setVendorOverrideCommVal] = useState<string>("");
  const [vendorOverrideFloorPct, setVendorOverrideFloorPct] = useState<string>("");

  const [busyId, setBusyId] = useState<string | null>(null);
  const [section, setSection] = useState<
    "queues" | "moderation" | "pricing" | "subscriptions" | "all"
  >("queues");

  const loadAll = useCallback(async (flaggedChatsOnly = false, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [
        setRes,
        payRes,
        queueRes,
        catRes,
        subRes,
        vendorsRes,
        chatsRes,
        flagsRes,
        rulesRes,
      ] = await Promise.all([
        fetch("/api/admin/settlement-settings"),
        fetch("/api/payments"),
        fetch("/api/admin/credit-call-queue"),
        fetch("/api/admin/category-configs"),
        fetch("/api/subscriptions"),
        fetch("/api/vendors?includeAll=true&limit=200"),
        fetch(`/api/admin/moderation/chats${flaggedChatsOnly ? "?flaggedOnly=true" : ""}`),
        fetch("/api/admin/moderation/flags"),
        fetch("/api/admin/moderation/rules"),
      ]);

      if (setRes.ok) setSettings((await setRes.json()).settings || null);
      if (payRes.ok) {
        const d = await payRes.json();
        setPayments(Array.isArray(d.payments) ? d.payments : []);
      }
      if (queueRes.ok) {
        const d = await queueRes.json();
        setCallQueue(Array.isArray(d.items) ? d.items : Array.isArray(d.queue) ? d.queue : []);
      }
      if (catRes.ok) {
        const d = await catRes.json();
        setCategoryConfigs(Array.isArray(d.configs) ? d.configs : []);
      }
      if (subRes.ok) {
        const d = await subRes.json();
        setSubscriptions(Array.isArray(d.subscriptions) ? d.subscriptions : []);
      }
      if (vendorsRes.ok) {
        const d = await vendorsRes.json();
        setVendorsList(Array.isArray(d.vendors) ? d.vendors : []);
      }
      if (chatsRes.ok) {
        const d = await chatsRes.json();
        setChats(Array.isArray(d.threads) ? d.threads : []);
      }
      if (flagsRes.ok) {
        const d = await flagsRes.json();
        setFlags(Array.isArray(d.flags) ? d.flags : []);
      }
      if (rulesRes.ok) {
        const d = await rulesRes.json();
        setRules(Array.isArray(d.rules) ? d.rules : []);
      }
    } catch (err: unknown) {
      onStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load credit & moderation data",
      });
    } finally {
      if (!silent) setLoading(false);
    }
  }, [onStatusMessage]);

  useEffect(() => {
    loadAll(false, false);
  }, [loadAll]);

  useRealtimeSubscription(
    ["payments", "credits", "admin", "venues", "vendors", "inquiries"],
    () => {
      loadAll(false, true);
    },
    { debounceMs: 250 }
  );

  useEffect(() => {
    if (!selectedVenueId && venues.length > 0) {
      setSelectedVenueId(venues[0].id);
    }
  }, [venues, selectedVenueId]);

  useEffect(() => {
    if (!selectedVendorId && vendorsList.length > 0) {
      setSelectedVendorId(vendorsList[0].id);
    }
  }, [vendorsList, selectedVendorId]);

  useEffect(() => {
    const v = venues.find((item) => item.id === selectedVenueId);
    if (!v) return;
    setVenueOverrideCommType(v.commissionTypeOverride ?? "");
    setVenueOverrideCommVal(
      v.commissionValueOverride !== null && v.commissionValueOverride !== undefined
        ? String(v.commissionValueOverride)
        : ""
    );
    setVenueOverrideFloorPct(
      v.minPriceFloorPctOverride !== null && v.minPriceFloorPctOverride !== undefined
        ? String(v.minPriceFloorPctOverride)
        : ""
    );

    fetch(`/api/receiving-accounts?partnerType=venue&partnerId=${encodeURIComponent(v.id)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        setVenueReceivingAccounts(Array.isArray(data?.accounts) ? data.accounts : []);
      })
      .catch(() => setVenueReceivingAccounts([]));
  }, [selectedVenueId, venues]);

  useEffect(() => {
    const vd = vendorsList.find((item) => item.id === selectedVendorId);
    if (!vd) return;
    setVendorOverrideCommType(vd.commissionTypeOverride ?? "");
    setVendorOverrideCommVal(
      vd.commissionValueOverride !== null && vd.commissionValueOverride !== undefined
        ? String(vd.commissionValueOverride)
        : ""
    );
    setVendorOverrideFloorPct(
      vd.minPriceFloorPctOverride !== null && vd.minPriceFloorPctOverride !== undefined
        ? String(vd.minPriceFloorPctOverride)
        : ""
    );
  }, [selectedVendorId, vendorsList]);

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
      onStatusMessage({ type: "success", text: "Global revenue & credit policy updated." });
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleVerifyPayment = async (
    paymentId: string,
    action: "approve" | "reject",
    overrideReason?: string
  ) => {
    setBusyId(paymentId);
    try {
      const rejectionReason =
        action === "reject"
          ? overrideReason ||
            window.prompt("Reason for rejecting reference code:", "Invalid reference / mismatch") ||
            "Rejected by operations"
          : undefined;
      const res = await fetch(`/api/payments/${paymentId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, rejectionReason, overrideReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to verify payment");
      onStatusMessage({
        type: "success",
        text: `Payment ${action === "approve" ? "verified & applied" : "rejected"}.`,
      });
      await loadAll();
      onRefreshDirectory();
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleLogCall = async (
    partnerType: "venue" | "vendor",
    partnerId: string,
    notes: string,
    sendReminder: boolean
  ) => {
    setBusyId(`call-${partnerId}`);
    try {
      const res = await fetch("/api/admin/credit-call-queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partnerType, partnerId, notes, sendReminder }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to log worker call");
      onStatusMessage({ type: "success", text: "Worker call logged and partner notified." });
      await loadAll();
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleAdjustCredit = async (payload: {
    partnerType: "venue" | "vendor";
    partnerId: string;
    entryType: "admin_reversal" | "admin_adjustment";
    amountEtb: number;
    note: string;
  }) => {
    setBusyId(`adj-${payload.partnerId}`);
    try {
      const res = await fetch("/api/credits/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to apply credit adjustment");
      onStatusMessage({
        type: "success",
        text: `Credit balance updated to ETB ${Number(data.wallet?.balanceEtb ?? 0).toLocaleString()}.`,
      });
      await loadAll();
      onRefreshDirectory();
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
          commissionTypeOverride: venueOverrideCommType || "",
          commissionValueOverride: venueOverrideCommVal || "",
          minPriceFloorPctOverride: venueOverrideFloorPct || "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save venue override");
      onStatusMessage({ type: "success", text: `Updated override for '${data.venue.name}'.` });
      onRefreshDirectory();
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveVendorOverride = async () => {
    if (!selectedVendorId) return;
    setBusyId(`vendor-${selectedVendorId}`);
    try {
      const res = await fetch(`/api/vendors/${selectedVendorId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commissionTypeOverride: vendorOverrideCommType || "",
          commissionValueOverride: vendorOverrideCommVal || "",
          minPriceFloorPctOverride: vendorOverrideFloorPct || "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save vendor override");
      onStatusMessage({ type: "success", text: `Updated override for '${data.vendor.name}'.` });
      await loadAll();
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveCategoryConfig = async (payload: {
    partnerType: "venue" | "vendor";
    category: string;
    commissionType: "percentage" | "fixed";
    commissionValue: number;
    minPriceFloorPct: number;
  }) => {
    setBusyId("cat-cfg");
    try {
      const res = await fetch("/api/admin/category-configs", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save category config");
      onStatusMessage({ type: "success", text: `Saved ${payload.partnerType} category rule for '${payload.category}'.` });
      await loadAll();
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteCategoryConfig = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/category-configs?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove category config");
      onStatusMessage({ type: "success", text: "Category config deleted." });
      await loadAll();
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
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
      onStatusMessage({ type: "success", text: `Subscription updated to '${status}'.` });
      await loadAll();
      onRefreshDirectory();
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewFlag = async (
    flagId: string,
    status: "confirmed_violation" | "false_positive",
    allowlistPhrase?: string
  ) => {
    setBusyId(`flag-${flagId}`);
    try {
      const res = await fetch("/api/admin/moderation/flags", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ flagId, status, allowlistPhrase }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to review flag");
      onStatusMessage({
        type: "success",
        text: allowlistPhrase ? "Marked false positive and added phrase to allowlist." : `Flag marked ${status}.`,
      });
      await loadAll();
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateRule = async (payload: {
    name: string;
    ruleType: "keyword" | "regex" | "allowlist";
    pattern: string;
    action: "warn_and_flag" | "redact_and_warn" | "block_message";
  }) => {
    setBusyId("new-rule");
    try {
      const res = await fetch("/api/admin/moderation/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create rule");
      onStatusMessage({ type: "success", text: `Saved moderation rule '${data.rule.name}'.` });
      await loadAll();
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleRule = async (ruleId: string, isActive: boolean) => {
    try {
      const res = await fetch(`/api/admin/moderation/rules/${ruleId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      if (!res.ok) throw new Error("Failed to toggle rule");
      await loadAll();
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    try {
      const res = await fetch(`/api/admin/moderation/rules/${ruleId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete rule");
      await loadAll();
    } catch (err: unknown) {
      onStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    }
  };

  const selectedVenue = venues.find((v) => v.id === selectedVenueId) || null;
  const pendingPaymentsCount = payments.filter((p) => p.status === "pending_verification").length;
  const openFlagsCount = flags.filter((f) => f.status === "open").length;
  const queuesBadge = callQueue.length + pendingPaymentsCount;

  const showQueues = section === "all" || section === "queues";
  const showModeration = section === "all" || section === "moderation";
  const showPricing = section === "all" || section === "pricing";
  const showSubscriptions = section === "all" || section === "subscriptions";

  return (
    <div className="adm-bento">
      <div className="adm-header adm-reveal" style={{ "--stagger": 0 } as React.CSSProperties}>
        <div>
          <p className="adm-eyebrow">Revenue &amp; Risk Controls</p>
          <h1 className="adm-title">Settlements &amp; Payouts</h1>
          <p className="adm-subtitle">
            Prepaid credit wallets, worker call queue, 24-hour transfer escalations, chat moderation, and pricing floors.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadAll()}
          disabled={loading}
          className="adm-action-btn"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Sub-section segmented pill bar */}
      <div className="adm-reveal" style={{ "--stagger": 1 } as React.CSSProperties}>
        <div
          className="adm-toggle-group"
          role="tablist"
          aria-label="Settlements sections"
          style={{ flexWrap: "wrap" }}
        >
          {[
            { id: "queues" as const, label: "Queues & Approvals", count: queuesBadge },
            { id: "moderation" as const, label: "Moderation", count: openFlagsCount },
            { id: "pricing" as const, label: "Pricing & Overrides", count: null },
            { id: "subscriptions" as const, label: "Subscriptions", count: subscriptions.length },
            { id: "all" as const, label: "All Sections", count: null },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={section === item.id}
              className={`adm-toggle-btn ${section === item.id ? "is-active" : ""}`}
              onClick={() => setSection(item.id)}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                {item.id === "queues" && <Wallet size={12} />}
                <span>{item.label}</span>
                {item.count !== null && (
                  <span className="adm-mono" style={{ opacity: 0.72 }}>
                    {item.count}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="adm-settlements-body">
        {showQueues && (
          <>
            <CreditCallQueueCard
              queue={callQueue}
              busyId={busyId}
              onLogCall={handleLogCall}
              onAdjustCredit={handleAdjustCredit}
            />

            <PaymentsQueueCard
              payments={payments}
              busyId={busyId}
              onVerifyPayment={handleVerifyPayment}
            />
          </>
        )}

        {showModeration && (
          <ModerationInspectorCard
            chats={chats}
            flags={flags}
            rules={rules}
            isSuperAdmin={isSuperAdmin}
            busyId={busyId}
            onRefreshChats={(flaggedOnly) => loadAll(flaggedOnly)}
            onReviewFlag={handleReviewFlag}
            onCreateRule={handleCreateRule}
            onToggleRule={handleToggleRule}
            onDeleteRule={handleDeleteRule}
          />
        )}

        {showPricing && (
          <>
            {settings && (
              <PlatformSettingsCard
                settings={settings}
                setSettings={setSettings}
                isSuperAdmin={isSuperAdmin}
                savingSettings={savingSettings}
                onSave={handleSaveGlobalSettings}
              />
            )}

            <VenueOverridesCard
              venues={venues}
              selectedVenue={selectedVenue}
              selectedVenueId={selectedVenueId}
              setSelectedVenueId={setSelectedVenueId}
              venueOverrideCommType={venueOverrideCommType}
              setVenueOverrideCommType={setVenueOverrideCommType}
              venueOverrideCommVal={venueOverrideCommVal}
              setVenueOverrideCommVal={setVenueOverrideCommVal}
              venueOverrideFloorPct={venueOverrideFloorPct}
              setVenueOverrideFloorPct={setVenueOverrideFloorPct}
              venueReceivingAccounts={venueReceivingAccounts}
              vendorsList={vendorsList}
              selectedVendorId={selectedVendorId}
              setSelectedVendorId={setSelectedVendorId}
              vendorOverrideCommType={vendorOverrideCommType}
              setVendorOverrideCommType={setVendorOverrideCommType}
              vendorOverrideCommVal={vendorOverrideCommVal}
              setVendorOverrideCommVal={setVendorOverrideCommVal}
              vendorOverrideFloorPct={vendorOverrideFloorPct}
              setVendorOverrideFloorPct={setVendorOverrideFloorPct}
              categoryConfigs={categoryConfigs}
              isSuperAdmin={isSuperAdmin}
              busyId={busyId}
              onSaveVenueOverride={handleSaveVenueOverride}
              onSaveVendorOverride={handleSaveVendorOverride}
              onSaveCategoryConfig={handleSaveCategoryConfig}
              onDeleteCategoryConfig={handleDeleteCategoryConfig}
              onToggleVerifyOrBoost={handleToggleVenueVerifyOrBoost}
            />
          </>
        )}

        {showSubscriptions && (
          <StatementsAndSubscriptionsCard
            subscriptions={subscriptions}
            selectedVenue={selectedVenue}
            isSuperAdmin={isSuperAdmin}
            busyId={busyId}
            onSubscriptionStatusChange={handleSubscriptionStatusChange}
          />
        )}
      </div>
    </div>
  );
}
