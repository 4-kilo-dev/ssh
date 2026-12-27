"use client";

import React, { useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  MessageSquare,
  Users,
  Wallet,
} from "lucide-react";
import { Link } from "@/lib/nav";
import { useManagerWorkspaceMeta } from "@/components/manager/ManagerWorkspaceContext";
import { resolveManagerTab, type ManagerSectionKey } from "@/components/manager/types";

const NAV_ITEMS: ReadonlyArray<{
  key: ManagerSectionKey;
  Icon: React.ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
  label: string;
  financialOnly?: boolean;
}> = [
  { key: "overview", Icon: LayoutDashboard, label: "Home" },
  { key: "calendar", Icon: Calendar, label: "Calendar & Bookings" },
  { key: "inquiries", Icon: MessageSquare, label: "Inquiries" },
  { key: "spaces", Icon: Building2, label: "Venue & Spaces" },
  { key: "settlements", Icon: Wallet, label: "Payments & Wallet", financialOnly: true },
  { key: "staff", Icon: Users, label: "Team" },
];

export function ManagerSidebar() {
  const searchParams = useSearchParams();
  const { meta } = useManagerWorkspaceMeta();
  const [collapsed, setCollapsed] = useState(false);

  const rawTab = searchParams.get("tab") || searchParams.get("section");
  const active = resolveManagerTab(rawTab).section;
  const venueId = searchParams.get("venueId") || meta.venueId;

  const buildHref = (tab?: ManagerSectionKey) => {
    const params = new URLSearchParams();
    if (tab) params.set("tab", tab);
    if (venueId) params.set("venueId", venueId);
    const qs = params.toString();
    return qs ? `/manager/venue?${qs}` : "/manager/venue";
  };

  const badgeFor = (key: ManagerSectionKey): number => {
    if (key === "calendar") return meta.badges.pendingRequests;
    if (key === "inquiries") return meta.badges.unreadInquiries;
    return 0;
  };

  const visibleItems = NAV_ITEMS.filter((item) => !item.financialOnly || meta.canViewFinancials);
  const roleLabel = meta.memberRole
    ? `${meta.memberRole.charAt(0).toUpperCase()}${meta.memberRole.slice(1)}${meta.venueArea ? ` · ${meta.venueArea}` : ""}`
    : "Manage your property";

  return (
    <aside
      className={`workspace-sidebar admin-frame-sidebar manager-sidebar${collapsed ? " is-collapsed" : ""}`}
      aria-label="Venue workspace navigation"
    >
      <div className="admin-frame-sidebar-header workspace-sidebar-header">
        <Link href={buildHref()} className="brand-lockup workspace-sidebar-brand">
          <span className="brand-mark" aria-hidden="true"><span /><span /></span>
          <span><strong>Addis Gathering</strong><small>Venue workspace</small></span>
        </Link>
      </div>
      <nav className="admin-frame-nav workspace-sidebar-nav">
        <span className="admin-nav-section-title">Menu</span>
        {visibleItems.map(({ key, Icon, label }) => {
          const badgeCount = badgeFor(key);
          return (
            <Link
              key={key}
              href={buildHref(key)}
              className={`admin-frame-nav-link ${active === key ? "active" : ""}`}
            >
              <Icon size={16} aria-hidden={true} />
              <span>{label}</span>
              {badgeCount > 0 && (
                <span className="mgr-nav-badge" aria-label={`${badgeCount} pending`}>
                  {badgeCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="admin-frame-sidebar-footer workspace-sidebar-footer">
        <div className="admin-user-tile">
          <div className="admin-user-avatar"><Building2 size={15} /></div>
          <div className="admin-user-meta">
            <div className="admin-user-name">{meta.venueName || "Venue manager"}</div>
            <div className="admin-user-role">{roleLabel}</div>
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            className="admin-logout-icon-btn"
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        </div>
      </div>
      <button
        className="workspace-sidebar-toggle"
        type="button"
        onClick={() => setCollapsed((value) => !value)}
        aria-expanded={!collapsed}
        aria-label={collapsed ? "Expand venue tools" : "Collapse venue tools"}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        {collapsed ? "Expand" : "Collapse"}
      </button>
    </aside>
  );
}
