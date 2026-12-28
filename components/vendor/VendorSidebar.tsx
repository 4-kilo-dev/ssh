"use client";

import React, { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  MessageSquare,
  Settings,
  Store,
  Wallet,
} from "lucide-react";
import { Link } from "@/lib/nav";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import { fetchOwnedVendor } from "./shared";
import "@/app/styles/vendor-bento.css";

interface SidebarNavItem {
  key: "home" | "inquiries" | "listing" | "wallet" | "notifications" | "settings";
  href: string;
  label: string;
  Icon: React.ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
  match: (pathname: string) => boolean;
}

const NAV_ITEMS: ReadonlyArray<SidebarNavItem> = [
  {
    key: "home",
    href: "/vendor",
    label: "Home",
    Icon: LayoutDashboard,
    match: (p) => p === "/vendor",
  },
  {
    key: "inquiries",
    href: "/vendor/inquiries",
    label: "Inquiries",
    Icon: MessageSquare,
    match: (p) => p === "/vendor/inquiries" || p.startsWith("/vendor/inquiries/"),
  },
  {
    key: "listing",
    href: "/vendor/profile",
    label: "My Listing",
    Icon: Store,
    match: (p) =>
      p === "/vendor/profile" ||
      p.startsWith("/vendor/profile/") ||
      p === "/vendor/listing-preview" ||
      p.startsWith("/vendor/listing-preview/") ||
      p === "/vendor/application" ||
      p.startsWith("/vendor/application/"),
  },
  {
    key: "wallet",
    href: "/vendor/fee-statements",
    label: "Payments & Wallet",
    Icon: Wallet,
    match: (p) => p === "/vendor/fee-statements" || p.startsWith("/vendor/fee-statements/"),
  },
  {
    key: "notifications",
    href: "/vendor/notifications",
    label: "Notifications",
    Icon: Bell,
    match: (p) => p === "/vendor/notifications" || p.startsWith("/vendor/notifications/"),
  },
  {
    key: "settings",
    href: "/vendor/settings",
    label: "Settings",
    Icon: Settings,
    match: (p) => p === "/vendor/settings" || p.startsWith("/vendor/settings/"),
  },
];

export function VendorSidebar() {
  const pathname = usePathname() || "";
  const [collapsed, setCollapsed] = useState(false);
  const [vendorName, setVendorName] = useState("");
  const [vendorArea, setVendorArea] = useState("");
  const [appStatus, setAppStatus] = useState("pending");
  const [pendingInquiries, setPendingInquiries] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const loadSidebar = useCallback(() => {
    Promise.all([
      fetchOwnedVendor(),
      fetch("/api/notifications?limit=10"),
      fetch("/api/vendor-inquiries?role=vendor"),
    ])
      .then(async ([vendor, notificationsResponse, inquiriesResponse]) => {
        const notificationData = notificationsResponse.ok ? await notificationsResponse.json() : null;
        const inquiryData = inquiriesResponse.ok ? await inquiriesResponse.json() : { inquiries: [] };

        if (vendor) {
          setVendorName(vendor.name || "");
          setVendorArea(vendor.area || "");
          if (vendor.applicationStatus) setAppStatus(vendor.applicationStatus);
        }

        if (typeof notificationData?.unread === "number") {
          setUnreadNotifications(notificationData.unread);
        }

        const list = Array.isArray(inquiryData.inquiries) ? inquiryData.inquiries : [];
        let unreadSum = 0;
        let newCount = 0;
        for (const item of list) {
          if (typeof item?.unreadCount === "number") unreadSum += item.unreadCount;
          if (item?.status === "new") newCount += 1;
        }
        setPendingInquiries(Math.max(unreadSum, newCount));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadSidebar();
  }, [loadSidebar]);

  useRealtimeSubscription(["vendors", "notifications", "inquiries", "payments"], loadSidebar);

  const badgeFor = (key: SidebarNavItem["key"]): number => {
    if (key === "inquiries") return pendingInquiries;
    if (key === "notifications") return unreadNotifications;
    return 0;
  };

  const footerSubtitle =
    appStatus === "approved"
      ? vendorArea || "Approved listing"
      : appStatus === "needs_changes"
      ? "Changes requested"
      : appStatus.replace(/_/g, " ");

  return (
    <aside
      className={`workspace-sidebar admin-frame-sidebar${collapsed ? " is-collapsed" : ""}`}
      aria-label="Vendor workspace navigation"
    >
      <div className="admin-frame-sidebar-header workspace-sidebar-header">
        <Link href="/vendor" className="brand-lockup workspace-sidebar-brand">
          <span className="brand-mark" aria-hidden="true"><span /><span /></span>
          <span><strong>Addis Gathering</strong><small>Vendor workspace</small></span>
        </Link>
      </div>

      <nav className="admin-frame-nav workspace-sidebar-nav">
        <span className="admin-nav-section-title">Menu</span>
        {NAV_ITEMS.map(({ key, href, label, Icon, match }) => {
          const badgeCount = badgeFor(key);
          return (
            <Link
              key={key}
              href={href}
              className={`admin-frame-nav-link ${match(pathname) ? "active" : ""}`}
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
          <div className="admin-user-avatar"><Store size={15} /></div>
          <div className="admin-user-meta">
            <div className="admin-user-name">{vendorName || "Vendor workspace"}</div>
            <div className="admin-user-role">{footerSubtitle}</div>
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
        aria-label={collapsed ? "Expand vendor tools" : "Collapse vendor tools"}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        {collapsed ? "Expand" : "Collapse"}
      </button>
    </aside>
  );
}
