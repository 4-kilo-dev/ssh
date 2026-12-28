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
  LogOut,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Ticket,
  UserPlus,
  Wallet,
} from "lucide-react";
import { getHomeForRole } from "@/components/shell/shell-config";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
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
  const menuTrigger = React.useRef<HTMLButtonElement>(null);
  const sidebar = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    if (!mobileSidebarOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    sidebar.current?.querySelector<HTMLElement>("button, a")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileSidebarOpen(false);
      if (event.key === "Tab") {
        const items = Array.from(sidebar.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? []);
        if (!items.length) return;
        if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1)?.focus(); }
        else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0].focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); (previous || menuTrigger.current)?.focus(); };
  }, [mobileSidebarOpen, setMobileSidebarOpen]);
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

  return (
    <div className="admin-shell">
      <aside ref={sidebar} className={`admin-frame-sidebar ${mobileSidebarOpen ? "is-open" : ""}`}>
        <button type="button" className="admin-mobile-close btn btn-secondary" onClick={() => setMobileSidebarOpen(false)}>Close menu</button>
        <div className="admin-frame-sidebar-header">
          <Link
            href="/admin"
            className="brand-lockup"
            style={{ textDecoration: "none" }}
            onClick={() => setMobileSidebarOpen(false)}
          >
            <span className="brand-mark" aria-hidden="true">
              <span />
              <span />
            </span>
            <span>
              <strong>Addis Gathering</strong>
              <small style={{ color: "var(--muted)", fontWeight: 500, fontSize: "12px" }}>
                {isSuperAdmin ? "Admin" : "Ops"}
              </small>
            </span>
          </Link>
        </div>

        <nav className="admin-frame-nav">
          <span className="admin-nav-section-title">Menu</span>

          <button
            type="button"
            onClick={() => {
              switchTab("overview");
              setMobileSidebarOpen(false);
            }}
            className={`admin-frame-nav-link ${activeTab === "overview" ? "active" : ""}`}
          >
            <LayoutDashboard size={16} />
            <span>Dashboard</span>
          </button>

          <button
            type="button"
            onClick={() => {
              switchTab("venues");
              setMobileSidebarOpen(false);
            }}
            onMouseEnter={() => onPrefetchTab?.("venues")}
            onFocus={() => onPrefetchTab?.("venues")}
            className={`admin-frame-nav-link ${activeTab === "venues" ? "active" : ""}`}
          >
            <Building2 size={16} />
            <span>Venues</span>
            {typeof overview?.venuesCount === "number" && (
              <span className="admin-nav-badge">{overview.venuesCount}</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              switchTab("onboard");
              setMobileSidebarOpen(false);
            }}
            onMouseEnter={() => onPrefetchTab?.("onboard")}
            onFocus={() => onPrefetchTab?.("onboard")}
            className={`admin-frame-nav-link ${activeTab === "onboard" ? "active" : ""}`}
          >
            <UserPlus size={16} />
            <span>Onboard venue</span>
          </button>

          <button
            type="button"
            onClick={() => {
              switchTab("vendors");
              setMobileSidebarOpen(false);
            }}
            onMouseEnter={() => onPrefetchTab?.("vendors")}
            onFocus={() => onPrefetchTab?.("vendors")}
            className={`admin-frame-nav-link ${activeTab === "vendors" ? "active" : ""}`}
          >
            <Sparkles size={16} />
            <span>Vendors</span>
          </button>

          <button
            type="button"
            onClick={() => {
              switchTab("settlements");
              setMobileSidebarOpen(false);
            }}
            onMouseEnter={() => onPrefetchTab?.("settlements")}
            onFocus={() => onPrefetchTab?.("settlements")}
            className={`admin-frame-nav-link ${activeTab === "settlements" ? "active" : ""}`}
          >
            <Wallet size={16} />
            <span>Settlements &amp; Payouts</span>
            {settlementPendingTotal > 0 && (
              <span className="admin-nav-badge">{settlementPendingTotal}</span>
            )}
          </button>

          {isSuperAdmin && (
            <>
              <button
                type="button"
                onClick={() => {
                  switchTab("ops");
                  setMobileSidebarOpen(false);
                }}
                onMouseEnter={() => onPrefetchTab?.("ops")}
                onFocus={() => onPrefetchTab?.("ops")}
                className={`admin-frame-nav-link ${activeTab === "ops" ? "active" : ""}`}
              >
                <ShieldCheck size={16} />
                <span>Ops staff</span>
                <span className="admin-nav-badge">
                  {opsStaff.filter((s) => s.role === "ops_admin").length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  switchTab("tickets");
                  setMobileSidebarOpen(false);
                }}
                onMouseEnter={() => onPrefetchTab?.("tickets")}
                onFocus={() => onPrefetchTab?.("tickets")}
                className={`admin-frame-nav-link ${activeTab === "tickets" ? "active" : ""}`}
              >
                <Ticket size={16} />
                <span>Support tickets</span>
                {openTicketsCount > 0 && (
                  <span className="admin-nav-badge">{openTicketsCount}</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  switchTab("audit");
                  setMobileSidebarOpen(false);
                }}
                onMouseEnter={() => onPrefetchTab?.("audit")}
                onFocus={() => onPrefetchTab?.("audit")}
                className={`admin-frame-nav-link ${activeTab === "audit" ? "active" : ""}`}
              >
                <FileText size={16} />
                <span>Activity log</span>
                <span className="admin-nav-badge">{overview?.auditLogsCount ?? 0}</span>
              </button>
            </>
          )}

          <div className="admin-sidebar-mobile-shortcuts">
            <span className="admin-nav-section-title">Workspaces</span>
            <Link
              href="/manager/venue"
              className="admin-frame-nav-link"
              onClick={() => setMobileSidebarOpen(false)}
            >
              <Building2 size={16} />
              <span>Venue workspace</span>
            </Link>
            <Link
              href="/vendors"
              className="admin-frame-nav-link"
              onClick={() => setMobileSidebarOpen(false)}
            >
              <Sparkles size={16} />
              <span>Vendors</span>
            </Link>
            <Link
              href="/?browse=1"
              target="_blank"
              className="admin-frame-nav-link"
              onClick={() => setMobileSidebarOpen(false)}
            >
              <ExternalLink size={16} />
              <span>Public site</span>
            </Link>
          </div>
        </nav>

        <div className="admin-frame-sidebar-footer">
          <div className="admin-user-tile">
            <div className="admin-user-avatar">
              <ShieldCheck size={16} />
            </div>
            <div className="admin-user-meta">
              <div className="admin-user-name">{account?.name || "Administrator"}</div>
              <div className="admin-user-role">
                {isSuperAdmin ? "Super Admin" : "Operations Concierge"}
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="admin-logout-icon-btn"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {mobileSidebarOpen && (
        <div
          className="mobile-nav-backdrop"
          onClick={() => setMobileSidebarOpen(false)}
          style={{ zIndex: 30 }}
        />
      )}

      <header className="admin-frame-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <button
            ref={menuTrigger}
            type="button"
            className="mobile-nav-toggle btn btn-secondary"
            aria-expanded={mobileSidebarOpen}
            onClick={() => setMobileSidebarOpen((v) => !v)}
            style={{ padding: "5px 8px" }}
            aria-label="Toggle navigation"
          >
            <LayoutDashboard size={16} />
          </button>
          <span style={{ fontSize: "14px", fontWeight: 600, color: "var(--ink)" }}>
            {TAB_TITLES[activeTab]}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <ThemeToggle />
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
            <RotateCcw size={13} className={isRefreshing ? "animate-spin" : ""} />
            <span>Refresh data</span>
          </button>

          <Link
            href="/manager/venue"
            className="btn btn-secondary admin-topbar-ext-link"
            style={{
              fontSize: "12px",
              padding: "6px 12px",
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
            }}
          >
            <Building2 size={13} />
            <span>Venue workspace</span>
          </Link>

          <Link
            href="/vendors"
            className="btn btn-secondary admin-topbar-ext-link"
            style={{
              fontSize: "12px",
              padding: "6px 12px",
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
            }}
          >
            <Sparkles size={13} />
            <span>Vendors</span>
          </Link>

          <Link
            href="/?browse=1"
            target="_blank"
            className="btn btn-secondary admin-topbar-ext-link"
            style={{
              fontSize: "12px",
              padding: "6px 12px",
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
            }}
          >
            <ExternalLink size={13} />
            <span>Public site ↗</span>
          </Link>
        </div>
      </header>

      <main className="admin-frame-content">
        {statusMessage && (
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
                <CheckCircle2 size={18} />
              ) : (
                <AlertCircle size={18} />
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
            >
              ✕
            </button>
          </div>
        )}

        {children}
      </main>
    </div>
  );
}
