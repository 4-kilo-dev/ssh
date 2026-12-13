"use client";

import React, { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Bell, Building2, CheckCircle2, CircleDollarSign, Eye, MessageCircle, PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import { Link } from "@/lib/nav";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";

export function VendorSidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [appStatus, setAppStatus] = useState("pending");
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const loadSidebar = useCallback(() => {
    Promise.all([fetch("/api/vendors?mine=true"), fetch("/api/notifications?limit=10")])
      .then(async ([vendorsResponse, notificationsResponse]) => {
        const vendorData = vendorsResponse.ok ? await vendorsResponse.json() : { vendors: [] };
        const notificationData = notificationsResponse.ok ? await notificationsResponse.json() : null;
        const vendor = Array.isArray(vendorData.vendors) ? vendorData.vendors[0] : null;
        if (vendor?.applicationStatus) setAppStatus(vendor.applicationStatus);
        if (typeof notificationData?.unread === "number") setUnreadNotifications(notificationData.unread);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadSidebar();
  }, [loadSidebar]);

  useRealtimeSubscription(["vendors", "notifications", "inquiries", "payments"], loadSidebar);

  const items = [
    ["/vendor/inquiries", MessageCircle, "Inquiries", "Review and respond to customer requests."],
    ["/vendor/fee-statements", CircleDollarSign, "Credits & Receiving Accounts", "Top up credits, bank/Telebirr accounts & subscription"],
    ["/vendor/profile", MessageCircle, "Edit your vendor listing", "Edit your public vendor profile and services"],
    ["/vendor/application", CheckCircle2, "Application status", appStatus === "approved" ? "Approved" : appStatus.replace("_", " ")],
    ["/vendor/listing-preview", Eye, "Customer-facing listing preview", "View how customers see your listing"],
    ["/vendor/notifications", Bell, "Notifications", unreadNotifications > 0 ? `${unreadNotifications} unread` : "All caught up"],
    ["/vendor/settings", Settings, "Vendor account settings", "Manage your account preferences"],
  ] as const;

  return <aside className={`workspace-sidebar admin-frame-sidebar${collapsed ? " is-collapsed" : ""}`} aria-label="Vendor workspace navigation">
    <div className="admin-frame-sidebar-header workspace-sidebar-header">
      <Link href="/vendor" className="brand-lockup workspace-sidebar-brand">
        <span className="brand-mark" aria-hidden="true"><span /><span /></span>
        <span><strong>Addis Gathering</strong><small>Vendor workspace</small></span>
      </Link>
    </div>
    <nav className="admin-frame-nav workspace-sidebar-nav">
      <span className="admin-nav-section-title">Menu</span>
      {items.map(([href, Icon, title]) => <Link key={href} href={href} className={`admin-frame-nav-link ${pathname === href || pathname.startsWith(`${href}/`) ? "active" : ""}`}><Icon size={16} aria-hidden="true" /><span>{title}</span>{title === "Notifications" && unreadNotifications > 0 && <span className="admin-nav-badge">{unreadNotifications}</span>}</Link>)}
    </nav>
    <div className="admin-frame-sidebar-footer workspace-sidebar-footer">
      <div className="admin-user-tile">
        <div className="admin-user-avatar"><Building2 size={15} /></div>
        <div className="admin-user-meta"><div className="admin-user-name">Vendor account</div><div className="admin-user-role">{appStatus === "approved" ? "Approved listing" : "Application pending"}</div></div>
        <button type="button" onClick={() => setCollapsed((value) => !value)} className="admin-logout-icon-btn" aria-expanded={!collapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
          {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
        </button>
      </div>
    </div>
    <button className="workspace-sidebar-toggle" type="button" onClick={() => setCollapsed((value) => !value)} aria-expanded={!collapsed} aria-label={collapsed ? "Expand vendor tools" : "Collapse vendor tools"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
      {collapsed ? "Expand" : "Collapse"}
    </button>
  </aside>;
}
