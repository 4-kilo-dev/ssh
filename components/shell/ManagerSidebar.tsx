"use client";

import React, { useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Image as ImageIcon,
  Layers,
  MessageSquare,
  Users,
  Wallet,
} from "lucide-react";
import { Link } from "@/lib/nav";

const items = [
  ["overview", Building2, "Overview & Profile", "Venue profile and management mode"],
  ["halls", DoorOpen, "Halls & Spaces", "Manage spaces and capacity"],
  ["packages", Layers, "Packages", "Build event packages"],
  ["photos", ImageIcon, "Photos", "Manage venue media"],
  ["calendar", Calendar, "Calendar & Bookings", "Availability and bookings"],
  ["inquiries", MessageSquare, "Inquiries", "Review customer requests"],
  ["settlements", Wallet, "Settlements", "Payouts and bank accounts"],
  ["staff", Users, "Team & Staff", "Manage your venue team"],
] as const;

export function ManagerSidebar() {
  const searchParams = useSearchParams();
  const [collapsed, setCollapsed] = useState(false);
  const active = searchParams.get("tab") || "overview";

  return (
    <aside className={`workspace-sidebar admin-frame-sidebar manager-sidebar${collapsed ? " is-collapsed" : ""}`} aria-label="Venue workspace navigation">
      <div className="admin-frame-sidebar-header workspace-sidebar-header">
        <Link href="/manager/venue" className="brand-lockup workspace-sidebar-brand">
          <span className="brand-mark" aria-hidden="true"><span /><span /></span>
          <span><strong>Addis Gathering</strong><small>Venue workspace</small></span>
        </Link>
      </div>
      <nav className="admin-frame-nav workspace-sidebar-nav">
        <span className="admin-nav-section-title">Menu</span>
        {items.map(([tab, Icon, title]) => (
          <Link key={tab} href={`/manager/venue?tab=${tab}`} className={`admin-frame-nav-link ${active === tab ? "active" : ""}`}>
            <Icon size={16} aria-hidden="true" />
            <span>{title}</span>
          </Link>
        ))}
      </nav>
      <div className="admin-frame-sidebar-footer workspace-sidebar-footer">
        <div className="admin-user-tile">
          <div className="admin-user-avatar"><Building2 size={15} /></div>
          <div className="admin-user-meta"><div className="admin-user-name">Venue manager</div><div className="admin-user-role">Manage your property</div></div>
          <button type="button" onClick={() => setCollapsed((value) => !value)} className="admin-logout-icon-btn" aria-expanded={!collapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        </div>
      </div>
      <button className="workspace-sidebar-toggle" type="button" onClick={() => setCollapsed((value) => !value)} aria-expanded={!collapsed} aria-label={collapsed ? "Expand venue tools" : "Collapse venue tools"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
        {collapsed ? "Expand" : "Collapse"}
      </button>
    </aside>
  );
}
