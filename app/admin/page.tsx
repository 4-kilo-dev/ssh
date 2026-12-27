"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { AdminFrame } from "@/components/admin/AdminFrame";
import { AdminOverviewTab } from "@/components/admin/AdminOverviewTab";
import { useSession } from "@/components/SessionProvider";
import { fetchCachedJson, invalidateClientCache } from "@/lib/client-cache";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";

const AdminVenuesTab = dynamic(
  () => import("@/components/admin/AdminVenuesTab").then((m) => m.AdminVenuesTab),
  { ssr: false }
);
const AdminSettlementsTab = dynamic(
  () => import("@/components/AdminSettlementsTab").then((m) => m.AdminSettlementsTab),
  { ssr: false }
);
const AdminOnboardTab = dynamic(
  () => import("@/components/admin/AdminOnboardTab").then((m) => m.AdminOnboardTab),
  { ssr: false }
);
const AdminOpsStaffTab = dynamic(
  () => import("@/components/admin/AdminOpsStaffTab").then((m) => m.AdminOpsStaffTab),
  { ssr: false }
);
const AdminTicketsTab = dynamic(
  () => import("@/components/admin/AdminTicketsTab").then((m) => m.AdminTicketsTab),
  { ssr: false }
);
const AdminAuditTab = dynamic(
  () => import("@/components/admin/AdminAuditTab").then((m) => m.AdminAuditTab),
  { ssr: false }
);
const AdminVendorsTab = dynamic(
  () => import("@/components/admin/AdminVendorsTab").then((m) => m.AdminVendorsTab),
  { ssr: false }
);
import type {
  Account,
  AuditLogItem,
  OnboardResult,
  OpsMetrics,
  OpsStaffItem,
  OverviewData,
  SuperAdminMetrics,
  SupportTicketItem,
  TabKey,
  VenueDirectoryItem,
} from "@/components/admin/types";

function SuperAdminContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { account: sessionAccount, status: sessionStatus, clear: clearSession } = useSession();

  const account = sessionAccount as Account | null;
  const loading = sessionStatus === "checking";
  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  useEffect(() => {
    if (!statusMessage) return;

    const timeout = window.setTimeout(
      () => setStatusMessage(null),
      statusMessage.type === "success" ? 3200 : 8000,
    );

    return () => window.clearTimeout(timeout);
  }, [statusMessage]);

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [superAdminMetrics, setSuperAdminMetrics] = useState<SuperAdminMetrics | null>(null);
  const [opsMetrics, setOpsMetrics] = useState<OpsMetrics | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);

  const [venuesDirectory, setVenuesDirectory] = useState<VenueDirectoryItem[]>([]);
  const [venuesLoading, setVenuesLoading] = useState(false);

  const [opsStaff, setOpsStaff] = useState<OpsStaffItem[]>([]);
  const [opsStaffLoading, setOpsStaffLoading] = useState(false);
  const [opsName, setOpsName] = useState("");
  const [opsPhone, setOpsPhone] = useState("");
  const [opsTelegramId, setOpsTelegramId] = useState("");
  const [opsSubmitting, setOpsSubmitting] = useState(false);
  const [opsInviteResult, setOpsInviteResult] = useState<{
    name: string;
    phone: string;
    inviteUrl?: string;
  } | null>(null);

  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [auditTargetFilter, setAuditTargetFilter] = useState<string>("all");
  const [auditActionFilter] = useState<string>("all");
  const [auditLoading, setAuditLoading] = useState(false);

  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [ticketStatusFilter, setTicketStatusFilter] = useState<string>("all");
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [ticketsError, setTicketsError] = useState(false);
  const [previewLogs, setPreviewLogs] = useState<AuditLogItem[]>([]);
  const [previewLogsLoading, setPreviewLogsLoading] = useState(true);
  const [previewLogsError, setPreviewLogsError] = useState(false);
  const [editingNotes, setEditingNotes] = useState<Record<string, string>>({});
  const [updatingTicketId, setUpdatingTicketId] = useState<string | null>(null);

  const [partnerVenueName, setPartnerVenueName] = useState("");
  const [partnerArea, setPartnerArea] = useState("22 Mazoria");
  const [partnerType, setPartnerType] = useState("Hotel ballroom");
  const [partnerDesc, setPartnerDesc] = useState("");
  const [partnerContactPhone, setPartnerContactPhone] = useState("");
  const [partnerManagementMode, setPartnerManagementMode] = useState<
    "concierge_managed" | "co_managed" | "self_managed"
  >("concierge_managed");
  const [partnerListingStatus, setPartnerListingStatus] = useState<"draft" | "published">("draft");
  const [partnerStartingPrice, setPartnerStartingPrice] = useState("0");
  const [partnerDepositType, setPartnerDepositType] = useState<"percentage" | "fixed">("percentage");
  const [partnerDepositValue, setPartnerDepositValue] = useState("25");
  const [partnerManagerName, setPartnerManagerName] = useState("");
  const [partnerManagerPhone, setPartnerManagerPhone] = useState("");
  const [partnerManagerTitle, setPartnerManagerTitle] = useState("Director of Banquets & Events");
  const [onboardingPartner, setOnboardingPartner] = useState(false);
  const [onboardResult, setOnboardResult] = useState<OnboardResult | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const isSuperAdmin = account?.role === "super_admin";
  const isPlatformOps = isSuperAdmin || account?.role === "ops_admin";

  useEffect(() => {
    const validTabs: TabKey[] = [
      "overview",
      "venues",
      "vendors",
      "settlements",
      "onboard",
      "ops",
      "tickets",
      "audit",
    ];
    const tabParam = searchParams.get("tab") as TabKey | null;
    if (tabParam && validTabs.includes(tabParam)) {
      setActiveTab(tabParam);
      return;
    }
    const hash = window.location.hash.replace("#", "") as TabKey;
    if (validTabs.includes(hash)) {
      setActiveTab(hash);
    }
  }, [searchParams]);

  const hasLoadedOverviewRef = useRef(false);
  const hasLoadedVenuesRef = useRef(false);
  const hasLoadedTicketsRef = useRef(false);
  const hasLoadedPreviewLogsRef = useRef(false);
  const prefetchedTabsRef = useRef<Set<TabKey>>(new Set());

  const loadOverview = useCallback(async (force = false) => {
    if (!hasLoadedOverviewRef.current) setOverviewLoading(true);
    try {
      const data = await fetchCachedJson<{
        overview: OverviewData;
        superAdminMetrics?: SuperAdminMetrics | null;
        opsMetrics?: OpsMetrics | null;
      }>("/api/admin/overview", { force, ttlMs: 30_000 });
      hasLoadedOverviewRef.current = true;
      setOverview(data.overview);
      setSuperAdminMetrics(data.superAdminMetrics ?? null);
      setOpsMetrics(data.opsMetrics ?? null);
    } catch (err) {
      console.error("Failed to load admin overview:", err);
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  const loadVenuesDirectory = useCallback(async (force = false) => {
    // keepPreviousData: never flash loading skeleton on subsequent refreshes
    if (!hasLoadedVenuesRef.current) setVenuesLoading(true);
    try {
      const data = await fetchCachedJson<{ venues?: VenueDirectoryItem[] }>(
        "/api/venues?includeDrafts=true",
        { force, ttlMs: 30_000 }
      );
      hasLoadedVenuesRef.current = true;
      setVenuesDirectory(data.venues || []);
    } catch (err) {
      console.error("Failed to load venues directory:", err);
    } finally {
      setVenuesLoading(false);
    }
  }, []);

  const loadOpsStaff = useCallback(async () => {
    setOpsStaffLoading(true);
    try {
      const data = await fetchCachedJson<{ staff?: OpsStaffItem[] }>("/api/admin/staff", {
        ttlMs: 30_000,
      });
      setOpsStaff(data.staff || []);
    } catch (err) {
      console.error("Failed to load ops staff:", err);
    } finally {
      setOpsStaffLoading(false);
    }
  }, []);

  const loadAuditLogs = useCallback(
    async (targetType = auditTargetFilter, action = auditActionFilter) => {
      setAuditLoading(true);
      try {
        const params = new URLSearchParams();
        if (targetType !== "all") params.set("targetType", targetType);
        if (action !== "all") params.set("action", action);
        params.set("limit", "100");
        const res = await fetch(`/api/admin/audit-logs?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          setAuditLogs(data.auditLogs || []);
        }
      } catch (err) {
        console.error("Failed to load audit logs:", err);
      } finally {
        setAuditLoading(false);
      }
    },
    [auditTargetFilter, auditActionFilter]
  );

  const loadTickets = useCallback(async (force = false) => {
    // keepPreviousData: avoid skeleton flash once tickets have loaded
    if (!hasLoadedTicketsRef.current) setTicketsLoading(true);
    setTicketsError(false);
    try {
      const data = await fetchCachedJson<{ tickets?: SupportTicketItem[] }>(
        "/api/support/tickets",
        { force, ttlMs: 30_000, init: { cache: "no-store" } }
      );
      if (!Array.isArray(data.tickets)) throw new Error("Invalid ticket response");
      hasLoadedTicketsRef.current = true;
      setTickets(data.tickets);
    } catch (err) {
      setTicketsError(true);
      console.error("Failed to load tickets:", err);
    } finally {
      setTicketsLoading(false);
    }
  }, []);

  const loadPreviewLogs = useCallback(async (force = false) => {
    // keepPreviousData: avoid skeleton flash once activity preview has loaded
    if (!hasLoadedPreviewLogsRef.current) setPreviewLogsLoading(true);
    setPreviewLogsError(false);
    try {
      const data = await fetchCachedJson<{ auditLogs?: AuditLogItem[] }>(
        "/api/admin/audit-logs?limit=4",
        { force, ttlMs: 30_000, init: { cache: "no-store" } }
      );
      if (!Array.isArray(data.auditLogs)) throw new Error("Invalid activity response");
      hasLoadedPreviewLogsRef.current = true;
      setPreviewLogs(data.auditLogs);
    } catch (err) {
      setPreviewLogsError(true);
      console.error("Failed to load activity preview:", err);
    } finally {
      setPreviewLogsLoading(false);
    }
  }, []);

  const loadedTabsRef = useRef<Set<TabKey>>(new Set());

  useEffect(() => {
    if (!account || (account.role !== "super_admin" && account.role !== "ops_admin")) return;
    if (!loadedTabsRef.current.has("overview")) {
      loadedTabsRef.current.add("overview");
      loadOverview();
      loadTickets();
      if (account.role === "super_admin") loadPreviewLogs();
    }
    if (
      (activeTab === "venues" || activeTab === "settlements") &&
      !loadedTabsRef.current.has("venues")
    ) {
      loadedTabsRef.current.add("venues");
      loadVenuesDirectory();
    }
    if (activeTab === "audit" && account.role === "super_admin" && !loadedTabsRef.current.has("audit")) {
      loadedTabsRef.current.add("audit");
      loadAuditLogs();
    }
    if (activeTab === "ops" && account.role === "super_admin" && !loadedTabsRef.current.has("ops")) {
      loadedTabsRef.current.add("ops");
      loadOpsStaff();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account, activeTab]);

  const switchTab = useCallback(
    (tab: TabKey) => {
      setActiveTab(tab);
      router.push(`/admin?tab=${tab}`);
    },
    [router]
  );

  const prefetchTab = useCallback(
    (tab: TabKey) => {
      if (prefetchedTabsRef.current.has(tab)) return;
      prefetchedTabsRef.current.add(tab);
      router.prefetch(`/admin?tab=${tab}`);

      if (tab === "venues") {
        void import("@/components/admin/AdminVenuesTab");
        void fetchCachedJson("/api/venues?includeDrafts=true", { ttlMs: 30_000 }).catch(() => {});
      } else if (tab === "settlements") {
        void import("@/components/AdminSettlementsTab");
      } else if (tab === "onboard") {
        void import("@/components/admin/AdminOnboardTab");
      } else if (tab === "vendors") {
        void import("@/components/admin/AdminVendorsTab");
      } else if (tab === "ops") {
        void import("@/components/admin/AdminOpsStaffTab");
        void fetchCachedJson("/api/admin/staff", { ttlMs: 30_000 }).catch(() => {});
      } else if (tab === "tickets") {
        void import("@/components/admin/AdminTicketsTab");
        void fetchCachedJson("/api/support/tickets", { ttlMs: 30_000 }).catch(() => {});
      } else if (tab === "audit") {
        void import("@/components/admin/AdminAuditTab");
        void fetchCachedJson("/api/admin/audit-logs?limit=100", { ttlMs: 30_000 }).catch(() => {});
      }
    },
    [router]
  );

  const refreshAll = () => {
    invalidateClientCache("/api/admin/");
    invalidateClientCache("/api/venues?includeDrafts=true");
    invalidateClientCache("/api/support/tickets");
    loadOverview(true);
    if (
      activeTab === "venues" ||
      activeTab === "settlements" ||
      loadedTabsRef.current.has("venues")
    ) {
      loadVenuesDirectory(true);
    }
    loadTickets(true);
    if (isSuperAdmin) loadPreviewLogs(true);
    if (isSuperAdmin && (activeTab === "audit" || loadedTabsRef.current.has("audit"))) {
      loadAuditLogs();
    }
    if (isSuperAdmin && (activeTab === "ops" || loadedTabsRef.current.has("ops"))) {
      loadOpsStaff();
    }
  };

  useRealtimeSubscription(
    ["admin", "venues", "vendors", "payments", "credits", "tickets", "bookings"],
    () => {
      if (!isPlatformOps) return;
      refreshAll();
    },
    { enabled: isPlatformOps, debounceMs: 250 }
  );

  const handleProvisionOpsStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opsPhone.trim()) return;
    setOpsSubmitting(true);
    setStatusMessage(null);
    setOpsInviteResult(null);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: opsName.trim() || "Operations Concierge",
          phone: opsPhone.trim(),
          telegramId: opsTelegramId.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to provision ops staff");
      setOpsInviteResult({
        name: data.staff.name,
        phone: data.staff.phone,
        inviteUrl: data.inviteUrl ? `${window.location.origin}${data.inviteUrl}` : undefined,
      });
      setStatusMessage({
        type: "success",
        text: `Operations Concierge '${data.staff.name}' (${data.staff.phone}) provisioned.`,
      });
      setOpsName("");
      setOpsPhone("");
      setOpsTelegramId("");
      invalidateClientCache("/api/admin/staff");
      invalidateClientCache("/api/admin/audit-logs");
      loadOpsStaff();
      loadAuditLogs();
    } catch (err: unknown) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setOpsSubmitting(false);
    }
  };

  const handleToggleOpsActive = async (accountId: string, currentActive: boolean) => {
    setStatusMessage(null);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId, isActive: !currentActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update account status");
      setStatusMessage({
        type: "success",
        text: `Staff status updated to ${!currentActive ? "Active" : "Deactivated"}.`,
      });
      invalidateClientCache("/api/admin/staff");
      invalidateClientCache("/api/admin/audit-logs");
      loadOpsStaff();
      loadAuditLogs();
    } catch (err: unknown) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleUpdateTicket = useCallback(
    async (ticketId: string, newStatus: "open" | "in_progress" | "resolved") => {
      setUpdatingTicketId(ticketId);
      setStatusMessage(null);
      try {
        const notes = editingNotes[ticketId] !== undefined ? editingNotes[ticketId] : undefined;
        const res = await fetch(`/api/support/tickets/${ticketId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: newStatus, adminNotes: notes }),
        });
        const data = await res.json();
        if (res.ok) {
          setStatusMessage({ type: "success", text: `Ticket updated to '${newStatus}' successfully!` });
          invalidateClientCache("/api/support/tickets");
          invalidateClientCache("/api/admin/overview");
          invalidateClientCache("/api/admin/audit-logs");
          loadTickets(true);
          loadOverview(true);
          loadAuditLogs();
          if (isSuperAdmin) loadPreviewLogs(true);
        } else {
          setStatusMessage({ type: "error", text: data.error || "Failed to update ticket" });
        }
      } catch (err: unknown) {
        setStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
      } finally {
        setUpdatingTicketId(null);
      }
    },
    [editingNotes, isSuperAdmin, loadAuditLogs, loadOverview, loadPreviewLogs, loadTickets]
  );

  const handleOnboardPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerVenueName) return;
    if (partnerManagementMode !== "concierge_managed" && !partnerManagerPhone) return;
    setOnboardingPartner(true);
    setStatusMessage(null);
    setOnboardResult(null);
    try {
      const res = await fetch("/api/admin/onboard-venue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venueName: partnerVenueName,
          area: partnerArea,
          type: partnerType,
          description: partnerDesc,
          contactPhone: partnerContactPhone || partnerManagerPhone || undefined,
          managementMode: partnerManagementMode,
          listingStatus: partnerListingStatus,
          startingPriceEtb: Number(partnerStartingPrice) || 0,
          depositType: partnerDepositType,
          depositValue: Number(partnerDepositValue) || 0,
          managerName: partnerManagerName || "Lead Venue Manager",
          managerPhone: partnerManagerPhone || undefined,
          managerTitle: partnerManagerTitle,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to onboard partner venue");
      const fullInvite = data.inviteUrl ? `${window.location.origin}${data.inviteUrl}` : undefined;
      setOnboardResult({
        venueId: data.venue.id,
        venueName: data.venue.name,
        managementMode: data.venue.managementMode,
        listingStatus: data.venue.listingStatus,
        workspaceUrl: data.workspaceUrl || `/manager/venue?venueId=${data.venue.id}`,
        managerName: data.manager?.name || null,
        managerPhone: data.manager?.phone || null,
        inviteUrl: fullInvite,
      });
      setStatusMessage({
        type: "success",
        text: data.manager
          ? `Partner venue '${data.venue.name}' onboarded! Setup link ready for ${data.manager.name}.`
          : `Concierge venue '${data.venue.name}' created as ${data.venue.listingStatus}. Open its Venue Workspace to add halls & pricing.`,
      });
      setPartnerVenueName("");
      setPartnerDesc("");
      setPartnerContactPhone("");
      setPartnerManagerName("");
      setPartnerManagerPhone("");
      setPartnerStartingPrice("0");
      invalidateClientCache("/api/admin/overview");
      invalidateClientCache("/api/venues?includeDrafts=true");
      loadOverview(true);
      loadVenuesDirectory(true);
      if (isSuperAdmin) loadAuditLogs();
    } catch (err: unknown) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setOnboardingPartner(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    clearSession();
    window.location.href = "/login";
  };

  return (
    <AdminFrame
      loading={loading}
      account={account}
      isPlatformOps={isPlatformOps}
      isSuperAdmin={isSuperAdmin}
      activeTab={activeTab}
      switchTab={switchTab}
      onPrefetchTab={prefetchTab}
      mobileSidebarOpen={mobileSidebarOpen}
      setMobileSidebarOpen={setMobileSidebarOpen}
      overview={overview}
      opsStaff={opsStaff}
      isRefreshing={overviewLoading || auditLoading || ticketsLoading || venuesLoading || (isSuperAdmin && previewLogsLoading)}
      onRefreshAll={refreshAll}
      onLogout={handleLogout}
      statusMessage={statusMessage}
      onClearStatus={() => setStatusMessage(null)}
    >
      {activeTab === "overview" && (
        <AdminOverviewTab
          account={account}
          isSuperAdmin={isSuperAdmin}
          overview={overview}
          superAdminMetrics={superAdminMetrics}
          opsMetrics={opsMetrics}
          venuesDirectory={venuesDirectory}
          venuesLoading={venuesLoading}
          tickets={tickets}
          ticketsLoading={ticketsLoading}
          ticketsError={ticketsError}
          auditLogs={previewLogs}
          auditLoading={previewLogsLoading}
          auditError={previewLogsError}
          updatingTicketId={updatingTicketId}
          switchTab={switchTab}
          onPrefetchTab={prefetchTab}
          onUpdateTicket={handleUpdateTicket}
        />
      )}

      {activeTab === "venues" && (
        <AdminVenuesTab
          accountRole={account?.role}
          venuesDirectory={venuesDirectory}
          venuesLoading={venuesLoading}
          switchTab={switchTab}
          onPrefetchTab={prefetchTab}
        />
      )}

      {activeTab === "settlements" && account && (
        <AdminSettlementsTab
          accountRole={account.role}
          venues={venuesDirectory}
          onRefreshDirectory={() => {
            loadVenuesDirectory();
            loadOverview();
            if (isSuperAdmin) loadAuditLogs();
          }}
          onStatusMessage={(msg) => setStatusMessage(msg)}
        />
      )}

      {activeTab === "onboard" && (
        <AdminOnboardTab
          onboardResult={onboardResult}
          copiedLink={copiedLink}
          setCopiedLink={setCopiedLink}
          partnerManagementMode={partnerManagementMode}
          setPartnerManagementMode={setPartnerManagementMode}
          partnerListingStatus={partnerListingStatus}
          setPartnerListingStatus={setPartnerListingStatus}
          partnerVenueName={partnerVenueName}
          setPartnerVenueName={setPartnerVenueName}
          partnerArea={partnerArea}
          setPartnerArea={setPartnerArea}
          partnerType={partnerType}
          setPartnerType={setPartnerType}
          partnerStartingPrice={partnerStartingPrice}
          setPartnerStartingPrice={setPartnerStartingPrice}
          partnerDepositType={partnerDepositType}
          setPartnerDepositType={setPartnerDepositType}
          partnerDepositValue={partnerDepositValue}
          setPartnerDepositValue={setPartnerDepositValue}
          partnerContactPhone={partnerContactPhone}
          setPartnerContactPhone={setPartnerContactPhone}
          partnerDesc={partnerDesc}
          setPartnerDesc={setPartnerDesc}
          partnerManagerName={partnerManagerName}
          setPartnerManagerName={setPartnerManagerName}
          partnerManagerPhone={partnerManagerPhone}
          setPartnerManagerPhone={setPartnerManagerPhone}
          partnerManagerTitle={partnerManagerTitle}
          setPartnerManagerTitle={setPartnerManagerTitle}
          onboardingPartner={onboardingPartner}
          onSubmit={handleOnboardPartner}
        />
      )}

      {activeTab === "ops" && isSuperAdmin && (
        <AdminOpsStaffTab
          opsStaff={opsStaff}
          opsStaffLoading={opsStaffLoading}
          opsName={opsName}
          setOpsName={setOpsName}
          opsPhone={opsPhone}
          setOpsPhone={setOpsPhone}
          opsTelegramId={opsTelegramId}
          setOpsTelegramId={setOpsTelegramId}
          opsSubmitting={opsSubmitting}
          opsInviteResult={opsInviteResult}
          onProvision={handleProvisionOpsStaff}
          onToggleActive={handleToggleOpsActive}
        />
      )}

      {activeTab === "tickets" && (
        <AdminTicketsTab
          tickets={ticketStatusFilter === "all" ? tickets : tickets.filter((ticket) => ticket.status === ticketStatusFilter)}
          ticketsLoading={ticketsLoading}
          ticketsError={ticketsError}
          ticketStatusFilter={ticketStatusFilter}
          openTicketsCount={overview?.ticketsByStatus?.open ?? 0}
          inProgressTicketsCount={overview?.ticketsByStatus?.in_progress ?? 0}
          editingNotes={editingNotes}
          setEditingNotes={setEditingNotes}
          updatingTicketId={updatingTicketId}
          onSelectFilter={(id) => {
            setTicketStatusFilter(id);
          }}
          onUpdateTicket={handleUpdateTicket}
        />
      )}

      {activeTab === "audit" && (
        <AdminAuditTab
          auditLogs={auditLogs}
          auditLoading={auditLoading}
          auditTargetFilter={auditTargetFilter}
          onSelectTargetFilter={(targetId) => {
            setAuditTargetFilter(targetId);
            loadAuditLogs(targetId, auditActionFilter);
          }}
          onRefresh={() => loadAuditLogs()}
        />
      )}

      {activeTab === "vendors" && (
        <AdminVendorsTab
          isSuperAdmin={isSuperAdmin}
          onStatusMessage={(msg) => setStatusMessage(msg)}
          onRefreshOverview={() => {
            loadOverview();
            if (isSuperAdmin) loadAuditLogs();
          }}
        />
      )}
    </AdminFrame>
  );
}

export default function SuperAdminPage() {
  return (
    <Suspense
      fallback={
        <div style={{ padding: "3rem", textAlign: "center", color: "var(--muted)" }}>
          Loading Admin Console...
        </div>
      }
    >
      <SuperAdminContent />
    </Suspense>
  );
}
