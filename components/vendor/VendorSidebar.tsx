"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowRight, Bell, CheckCircle2, CircleDollarSign, Eye, MessageCircle, PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import { Link } from "@/lib/nav";

export function VendorSidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [appStatus, setAppStatus] = useState("pending");
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetch("/api/vendors?mine=true"), fetch("/api/notifications?limit=10")])
      .then(async ([vendorsResponse, notificationsResponse]) => {
        if (cancelled) return;
        const vendorData = vendorsResponse.ok ? await vendorsResponse.json() : { vendors: [] };
        const notificationData = notificationsResponse.ok ? await notificationsResponse.json() : null;
        const vendor = Array.isArray(vendorData.vendors) ? vendorData.vendors[0] : null;
        if (vendor?.applicationStatus) setAppStatus(vendor.applicationStatus);
        if (typeof notificationData?.unread === "number") setUnreadNotifications(notificationData.unread);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const items = [
    ["/vendor/inquiries", MessageCircle, "Inquiries", "Review and respond to customer requests."],
    ["/vendor/fee-statements", CircleDollarSign, "Credits & Receiving Accounts", "Top up credits, bank/Telebirr accounts & subscription"],
    ["/vendor/profile", MessageCircle, "Edit your vendor listing", "Edit your public vendor profile and services"],
    ["/vendor/application", CheckCircle2, "Application status", appStatus === "approved" ? "Approved" : appStatus.replace("_", " ")],
    ["/vendor/listing-preview", Eye, "Customer-facing listing preview", "View how customers see your listing"],
    ["/vendor/notifications", Bell, "Notifications", unreadNotifications > 0 ? `${unreadNotifications} unread` : "All caught up"],
    ["/vendor/settings", Settings, "Vendor account settings", "Manage your account preferences"],
  ] as const;

  return <aside className={`vendor-sidebar${collapsed ? " is-collapsed" : ""}`} aria-label="Vendor tools">
    <div className="vendor-sidebar-heading"><strong>Vendor tools</strong><small>Manage your business</small></div>
    <nav className="vendor-sidebar-nav">
      {items.map(([href, Icon, title, description]) => <Link key={href} href={href} className={pathname === href || pathname.startsWith(`${href}/`) ? "active" : ""}><Icon size={17} aria-hidden="true" /><span><strong>{title}</strong><small>{description}</small></span><ArrowRight size={15} aria-hidden="true" /></Link>)}
    </nav>
    <button className="vendor-sidebar-toggle" type="button" onClick={() => setCollapsed((value) => !value)} aria-expanded={!collapsed} aria-label={collapsed ? "Expand vendor tools" : "Collapse vendor tools"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
      {collapsed ? <PanelLeftOpen size={17} aria-hidden="true" /> : <PanelLeftClose size={17} aria-hidden="true" />}<span>{collapsed ? "Expand" : "Collapse"}</span>
    </button>
  </aside>;
}
