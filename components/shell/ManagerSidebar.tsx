"use client";

import React, { useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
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
  ["all", LayoutGrid, "All Sections", "Show the complete workspace"],
] as const;

export function ManagerSidebar() {
  const searchParams = useSearchParams();
  const [collapsed, setCollapsed] = useState(false);
  const active = searchParams.get("tab") || "overview";

  return (
    <aside className={`vendor-sidebar manager-sidebar${collapsed ? " is-collapsed" : ""}`} aria-label="Venue tools">
      <div className="vendor-sidebar-heading">
        <strong>Venue tools</strong>
        <small>Manage your property</small>
      </div>
      <nav className="vendor-sidebar-nav">
        {items.map(([tab, Icon, title, description]) => (
          <Link key={tab} href={`/manager/venue?tab=${tab}`} className={active === tab ? "active" : ""}>
            <Icon size={17} aria-hidden="true" />
            <span><strong>{title}</strong><small>{description}</small></span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        ))}
      </nav>
      <button
        className="vendor-sidebar-toggle"
        type="button"
        onClick={() => setCollapsed((value) => !value)}
        aria-expanded={!collapsed}
        aria-label={collapsed ? "Expand venue tools" : "Collapse venue tools"}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        {collapsed ? <ChevronRight size={17} aria-hidden="true" /> : <ChevronLeft size={17} aria-hidden="true" />}
        <span>{collapsed ? "Expand" : "Collapse"}</span>
      </button>
    </aside>
  );
}
