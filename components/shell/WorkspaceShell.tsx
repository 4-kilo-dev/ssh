"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Bell,
  Building2,
  Calendar,
  ExternalLink,
  LayoutDashboard,
  MessageSquare,
  Settings,
  ShieldCheck,
  Store,
  User,
  Users,
  Wallet,
} from "lucide-react";
import { apiSend } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useRouter } from "@/lib/nav";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { useManagerWorkspaceMeta } from "@/components/manager/ManagerWorkspaceContext";
import { resolveManagerTab, type ManagerSectionKey } from "@/components/manager/types";
import { fetchOwnedVendor } from "@/components/vendor/shared";
import {
  WorkspaceFrame,
  type WorkspaceNavItem,
  type WorkspaceShortcutLink,
} from "./WorkspaceFrame";
import "@/app/styles/vendor-bento.css";

export type WorkspaceVariant = "manager" | "vendor";

const MANAGER_NAV_ITEMS: ReadonlyArray<{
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

const VENDOR_NAV_ITEMS: ReadonlyArray<{
  key: "home" | "inquiries" | "listing" | "wallet" | "notifications" | "settings";
  href: string;
  label: string;
  Icon: React.ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
  match: (pathname: string) => boolean;
}> = [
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

const VENDOR_SHORTCUTS: ReadonlyArray<WorkspaceShortcutLink> = [
  { href: "/?browse=1", label: "Public site", Icon: ExternalLink, external: true },
];

function useWorkspaceLogout() {
  const { clear: clearSession } = useSession();
  const router = useRouter();

  return useCallback(async () => {
    try {
      await apiSend("/api/auth/logout", "POST");
      clearSession();
      router.push("/login");
    } catch (err) {
      console.error("Logout failed:", err);
    }
  }, [clearSession, router]);
}

function ManagerWorkspaceFrame({ children }: { children: React.ReactNode }) {
  const { locale } = useDemo();
  const { account } = useSession();
  const searchParams = useSearchParams();
  const { meta } = useManagerWorkspaceMeta();
  const handleLogout = useWorkspaceLogout();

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

  const visibleItems = MANAGER_NAV_ITEMS.filter(
    (item) => !item.financialOnly || meta.canViewFinancials
  );
  const navItems: WorkspaceNavItem[] = visibleItems.map(({ key, Icon, label }) => {
    const badgeCount = badgeFor(key);
    return {
      key,
      label,
      Icon,
      href: buildHref(key),
      active: active === key,
      badge: badgeCount > 0 ? badgeCount : null,
      badgeTone: "alert",
      badgeAriaLabel: badgeCount > 0 ? `${badgeCount} pending` : undefined,
    };
  });

  const isPlatformStaff =
    account?.role === "super_admin" || account?.role === "ops_admin";
  const shortcuts: WorkspaceShortcutLink[] = [
    ...(isPlatformStaff
      ? [{ href: "/admin", label: "Admin console", Icon: ShieldCheck }]
      : []),
    { href: "/notifications", label: "Notifications", Icon: Bell },
    { href: "/profile", label: "Profile", Icon: User },
    { href: "/?browse=1", label: "Public site", Icon: ExternalLink, external: true },
  ];

  const activeItem =
    visibleItems.find((item) => item.key === active) || MANAGER_NAV_ITEMS[0];
  const roleLabel = meta.memberRole
    ? `${meta.memberRole.charAt(0).toUpperCase()}${meta.memberRole.slice(1)}${
        meta.venueArea ? ` · ${meta.venueArea}` : ""
      }`
    : "Manage your property";

  return (
    <WorkspaceFrame
      shellClassName="manager-workspace-shell manager-dashboard-layout"
      skipLinkLabel={t("skipContent", locale)}
      brandHref={buildHref()}
      brandSubtitle="Venue workspace"
      navAriaLabel="Venue workspace navigation"
      navItems={navItems}
      shortcuts={shortcuts}
      shortcutsLabel="Account & links"
      footerIcon={<Building2 size={15} aria-hidden="true" />}
      footerTitle={meta.venueName || account?.name || "Venue manager"}
      footerSubtitle={roleLabel}
      onLogout={handleLogout}
      topbarTitle={activeItem.label}
    >
      {children}
    </WorkspaceFrame>
  );
}

function VendorWorkspaceFrame({ children }: { children: React.ReactNode }) {
  const { locale } = useDemo();
  const { account } = useSession();
  const pathname = usePathname() || "";
  const handleLogout = useWorkspaceLogout();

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
        const notificationData = notificationsResponse.ok
          ? await notificationsResponse.json()
          : null;
        const inquiryData = inquiriesResponse.ok
          ? await inquiriesResponse.json()
          : { inquiries: [] };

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

  useRealtimeSubscription(
    ["vendors", "notifications", "inquiries", "payments"],
    loadSidebar
  );

  const navItems: WorkspaceNavItem[] = VENDOR_NAV_ITEMS.map(
    ({ key, href, label, Icon, match }) => {
      const badgeCount =
        key === "inquiries"
          ? pendingInquiries
          : key === "notifications"
          ? unreadNotifications
          : 0;
      return {
        key,
        label,
        Icon,
        href,
        active: match(pathname),
        badge: badgeCount > 0 ? badgeCount : null,
        badgeTone: "alert",
        badgeAriaLabel: badgeCount > 0 ? `${badgeCount} pending` : undefined,
      };
    }
  );

  const activeItem =
    VENDOR_NAV_ITEMS.find((item) => item.match(pathname)) || VENDOR_NAV_ITEMS[0];
  const footerSubtitle =
    appStatus === "approved"
      ? vendorArea || "Approved listing"
      : appStatus === "needs_changes"
      ? "Changes requested"
      : appStatus.replace(/_/g, " ");

  return (
    <WorkspaceFrame
      shellClassName="vendor-area vendor-workspace-shell"
      skipLinkLabel={t("skipContent", locale)}
      brandHref="/vendor"
      brandSubtitle="Vendor workspace"
      navAriaLabel="Vendor workspace navigation"
      navItems={navItems}
      shortcuts={VENDOR_SHORTCUTS}
      shortcutsLabel="Links"
      footerIcon={<Store size={15} aria-hidden="true" />}
      footerTitle={vendorName || account?.name || "Vendor workspace"}
      footerSubtitle={footerSubtitle}
      onLogout={handleLogout}
      topbarTitle={activeItem.label}
    >
      {children}
    </WorkspaceFrame>
  );
}

export function WorkspaceShell({
  variant,
  children,
}: {
  variant: WorkspaceVariant;
  children: React.ReactNode;
}) {
  if (variant === "vendor") {
    return <VendorWorkspaceFrame>{children}</VendorWorkspaceFrame>;
  }
  return (
    <Suspense fallback={<div className="admin-shell">{children}</div>}>
      <ManagerWorkspaceFrame>{children}</ManagerWorkspaceFrame>
    </Suspense>
  );
}
