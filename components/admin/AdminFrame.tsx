"use client";

import React from "react";
import Link from "next/link";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileText,
  LayoutDashboard,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Ticket,
  UserPlus,
  Wallet,
} from "lucide-react";
import { getHomeForRole } from "@/components/shell/shell-config";
import {
  WorkspaceFrame,
  type WorkspaceNavItem,
  type WorkspaceShortcutLink,
} from "@/components/shell/WorkspaceFrame";
import type { Account, OpsStaffItem, OverviewData, TabKey } from "./types";

interface AdminFrameProps {
  loading: boolean;
  account: Account | null;
  isPlatformOps: boolean;
  isSuperAdmin: boolean;
  activeTab: TabKey;
  switchTab: (tab: TabKey) => void;
  onPrefetchTab?: (tab: TabKey) => void;
  mobileSidebarOpen: boolean;
  setMobileSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;
  overview: OverviewData | null;
  opsStaff: OpsStaffItem[];
  isRefreshing: boolean;
  onRefreshAll: () => void;
  onLogout: () => void;
  statusMessage: { type: "success" | "error"; text: string } | null;
  onClearStatus: () => void;
  children: React.ReactNode;
}

const TAB_TITLES: Record<TabKey, string> = {
  overview: "Dashboard",
  venues: "Partner & Concierge Venues",
  vendors: "Vendors & Applications",
  settlements: "Settlements, Payouts & Revenue Controls",
  onboard: "Venue & Concierge Onboarding",
  ops: "Operations Concierge Staff",
  tickets: "Support tickets",
  audit: "Activity log",
};

const ADMIN_SHORTCUTS: ReadonlyArray<WorkspaceShortcutLink> = [
  { href: "/manager/venue", label: "Venue workspace", Icon: Building2 },
  { href: "/vendors", label: "Vendors", Icon: Sparkles },
  { href: "/?browse=1", label: "Public site", Icon: ExternalLink, external: true },
];

export function AdminFrame({
  loading,
  account,
  isPlatformOps,
  isSuperAdmin,
  activeTab,
  switchTab,
  onPrefetchTab,
  mobileSidebarOpen,
  setMobileSidebarOpen,
  overview,
  opsStaff,
  isRefreshing,
  onRefreshAll,
  onLogout,
  statusMessage,
  onClearStatus,
  children,
}: AdminFrameProps) {
  if (!loading && (!account || !isPlatformOps)) {
    return (
      <div style={{ maxWidth: 640, margin: "4rem auto", padding: "0 1.5rem" }}>
        <div
          className="card"
          style={{
            textAlign: "center",
            padding: "3rem 2rem",
            background: "#fff",
            border: "1px solid var(--line)",
            borderRadius: 16,
            boxShadow: "0 10px 28px rgba(13,93,86,0.06)",
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: "50%",
              background: "rgba(225, 29, 72, 0.1)",
              color: "#e11d48",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 1.25rem",
            }}
          >
            <ShieldAlert size={28} />
          </div>
          <span
            className="pill"
            style={{
              background: "rgba(225, 29, 72, 0.1)",
              color: "#e11d48",
              fontWeight: 700,
              fontSize: "11px",
              marginBottom: "0.75rem",
            }}
          >
            403 · Access Denied
          </span>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700, margin: "0.5rem 0" }}>
            Access Not Allowed
          </h1>
          <p
            style={{
              color: "var(--muted)",
              maxWidth: 420,
              margin: "0 auto 1.75rem",
              fontSize: "0.95rem",
              lineHeight: 1.5,
            }}
          >
            You are not authorized to access this page.
          </p>
          <div style={{ display: "flex", justifyContent: "center", gap: "0.75rem", flexWrap: "wrap" }}>
            {account ? (
              <>
                <Link
                  href={getHomeForRole(account.role)}
                  className="btn btn-primary"
                  style={{ padding: "0.75rem 1.5rem" }}
                >
                  {account.role === "vendor"
                    ? "Go to Vendor Portal"
                    : account.role === "venue_manager"
                    ? "Go to Venue Workspace"
                    : "Browse Venues"}
                </Link>
                <button
                  type="button"
                  onClick={onLogout}
                  className="btn btn-secondary"
                  style={{ padding: "0.75rem 1.5rem" }}
                >
                  Sign Out &amp; Switch Account
                </button>
              </>
            ) : (
              <>
                <Link href="/login?redirect=/admin" className="btn btn-primary" style={{ padding: "0.75rem 1.5rem" }}>
                  Sign In
                </Link>
                <Link href="/" className="btn btn-secondary" style={{ padding: "0.75rem 1.5rem" }}>
                  Return to Public Site
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  const openTicketsCount = overview?.ticketsByStatus?.open ?? 0;
  const settlementPendingTotal =
    (overview?.pendingPaymentsCount ?? 0) + (overview?.pendingPayoutsCount ?? 0);

  const navItems: WorkspaceNavItem[] = [
    {
      key: "overview",
      label: "Dashboard",
      Icon: LayoutDashboard,
      active: activeTab === "overview",
      onClick: () => switchTab("overview"),
    },
    {
      key: "venues",
      label: "Venues",
      Icon: Building2,
      active: activeTab === "venues",
      onClick: () => switchTab("venues"),
      onPrefetch: () => onPrefetchTab?.("venues"),
      badge: typeof overview?.venuesCount === "number" ? overview.venuesCount : null,
    },
    {
      key: "onboard",
      label: "Onboard venue",
      Icon: UserPlus,
      active: activeTab === "onboard",
      onClick: () => switchTab("onboard"),
      onPrefetch: () => onPrefetchTab?.("onboard"),
    },
    {
      key: "vendors",
      label: "Vendors",
      Icon: Sparkles,
      active: activeTab === "vendors",
      onClick: () => switchTab("vendors"),
      onPrefetch: () => onPrefetchTab?.("vendors"),
    },
    {
      key: "settlements",
      label: "Settlements & Payouts",
      Icon: Wallet,
      active: activeTab === "settlements",
      onClick: () => switchTab("settlements"),
      onPrefetch: () => onPrefetchTab?.("settlements"),
      badge: settlementPendingTotal > 0 ? settlementPendingTotal : null,
    },
  ];

  if (isSuperAdmin) {
    navItems.push(
      {
        key: "ops",
        label: "Ops staff",
        Icon: ShieldCheck,
        active: activeTab === "ops",
        onClick: () => switchTab("ops"),
        onPrefetch: () => onPrefetchTab?.("ops"),
        badge: opsStaff.filter((s) => s.role === "ops_admin").length,
      },
      {
        key: "tickets",
        label: "Support tickets",
        Icon: Ticket,
        active: activeTab === "tickets",
        onClick: () => switchTab("tickets"),
        onPrefetch: () => onPrefetchTab?.("tickets"),
        badge: openTicketsCount > 0 ? openTicketsCount : null,
      },
      {
        key: "audit",
        label: "Activity log",
        Icon: FileText,
        active: activeTab === "audit",
        onClick: () => switchTab("audit"),
        onPrefetch: () => onPrefetchTab?.("audit"),
        badge: overview?.auditLogsCount ?? 0,
      }
    );
  }

  return (
    <WorkspaceFrame
      brandHref="/admin"
      brandSubtitle={isSuperAdmin ? "Admin" : "Ops"}
      navAriaLabel="Admin console navigation"
      navItems={navItems}
      shortcuts={ADMIN_SHORTCUTS}
      shortcutsLabel="Workspaces"
      footerIcon={<ShieldCheck size={16} aria-hidden="true" />}
      footerTitle={account?.name || "Administrator"}
      footerSubtitle={isSuperAdmin ? "Super Admin" : "Operations Concierge"}
      onLogout={onLogout}
      topbarTitle={TAB_TITLES[activeTab]}
      mobileOpen={mobileSidebarOpen}
      setMobileOpen={setMobileSidebarOpen}
      topbarActionsSlot={
        <button
          type="button"
          onClick={onRefreshAll}
          disabled={isRefreshing}
          className="btn btn-secondary"
          style={{
            fontSize: "12px",
            padding: "6px 12px",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          <RotateCcw size={13} className={isRefreshing ? "animate-spin" : ""} aria-hidden="true" />
          <span>Refresh data</span>
        </button>
      }
      statusBanner={
        statusMessage ? (
          <div
            style={{
              padding: "0.85rem 1.25rem",
              borderRadius: "10px",
              marginBottom: "1.5rem",
              background: statusMessage.type === "success" ? "#ecfdf5" : "#fef2f2",
              color: statusMessage.type === "success" ? "#065f46" : "#991b1b",
              border: `1px solid ${statusMessage.type === "success" ? "#a7f3d0" : "#fecaca"}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "0.75rem",
              fontSize: "0.9rem",
              boxShadow: "0 4px 12px rgba(0,0,0,0.03)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
              {statusMessage.type === "success" ? (
                <CheckCircle2 size={18} aria-hidden="true" />
              ) : (
                <AlertCircle size={18} aria-hidden="true" />
              )}
              <span>{statusMessage.text}</span>
            </div>
            <button
              type="button"
              onClick={onClearStatus}
              style={{
                background: "transparent",
                border: 0,
                cursor: "pointer",
                color: "inherit",
                padding: "2px",
              }}
              aria-label="Dismiss message"
            >
              ✕
            </button>
          </div>
        ) : null
      }
    >
      {children}
    </WorkspaceFrame>
  );
}
