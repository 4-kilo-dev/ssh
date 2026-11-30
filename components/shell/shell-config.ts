import {
  Building2,
  CalendarCheck2,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  labelKey: string;
  exact?: boolean;
}

export function isNavActive(pathname: string, item: NavItem): boolean {
  if (item.exact || item.href === "/") {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export const MARKETPLACE_NAV: NavItem[] = [
  { href: "/", labelKey: "home", exact: true },
  { href: "/venues", labelKey: "venues" },
  { href: "/vendors", labelKey: "vendors" },
  { href: "/about", labelKey: "about", exact: true },
];

const GUEST_NAV: NavItem[] = MARKETPLACE_NAV;

const NAV_BY_ROLE: Record<string, NavItem[]> = {
  user: [
    { href: "/venues", labelKey: "venues" },
    { href: "/vendors", labelKey: "vendors" },
    { href: "/my-event", labelKey: "myEvent" },
    { href: "/my-bookings", labelKey: "myBookings" },
  ],
  vendor: [
    { href: "/vendor", labelKey: "vendorDashboard", exact: true },
    { href: "/vendor/inquiries", labelKey: "inquiries" },
    { href: "/vendor/fee-statements", labelKey: "feeStatements" },
    { href: "/venues", labelKey: "venues" },
    { href: "/vendors", labelKey: "vendors" },
  ],
  venue_manager: [
    { href: "/manager/venue", labelKey: "venueWorkspace" },
    { href: "/venues", labelKey: "venues" },
    { href: "/vendors", labelKey: "vendors" },
  ],
  super_admin: [
    { href: "/admin", labelKey: "adminConsole" },
    { href: "/venues", labelKey: "venues" },
    { href: "/vendors", labelKey: "vendors" },
  ],
};
NAV_BY_ROLE.ops_admin = NAV_BY_ROLE.super_admin;

/** Single source of truth for header navigation: depends only on the session role. */
export function getNavForRole(role?: string | null): NavItem[] {
  return (role && NAV_BY_ROLE[role]) || GUEST_NAV;
}

/** Where each role lands after signing in. */
export function getHomeForRole(role?: string | null): string {
  switch (role) {
    case "super_admin":
    case "ops_admin":
      return "/admin";
    case "venue_manager":
      return "/manager/venue";
    case "vendor":
      return "/vendor";
    case "user":
      return "/venues";
    default:
      return "/";
  }
}

const AUTH_ROUTES = new Set(["/login", "/sign-in", "/verify-otp", "/vendor/sign-in", "/admin/login"]);
const CUSTOMER_PREFIXES = [
  "/my-event",
  "/my-bookings",
  "/my-inquiries",
  "/my-payments",
  "/saved",
  "/payments",
  "/bookings",
  "/inquiries",
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Whether the given session role is permitted to visit `path` after signing in. */
export function canRoleAccessPath(role: string | null | undefined, path: string): boolean {
  if (!role) return false;
  const pathname = (path.split(/[?#]/)[0] || "/").trim();
  if (AUTH_ROUTES.has(pathname)) return false;
  if (pathname === "/" && (role === "super_admin" || role === "ops_admin")) {
    return false;
  }

  if (matchesPrefix(pathname, "/admin")) {
    return role === "super_admin" || role === "ops_admin";
  }
  if (matchesPrefix(pathname, "/manager")) {
    return role === "venue_manager" || role === "super_admin" || role === "ops_admin";
  }
  if (matchesPrefix(pathname, "/vendor/apply")) {
    return role === "user" || role === "vendor";
  }
  if (matchesPrefix(pathname, "/vendor")) {
    return role === "vendor";
  }
  if (CUSTOMER_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix))) {
    return role === "user";
  }
  return true;
}

export const MANAGER_WORKSPACE_NAV: NavItem[] = [
  { href: "/manager/venue", labelKey: "venueWorkspace" },
  { href: "/venues", labelKey: "venues" },
  { href: "/vendors", labelKey: "vendors" },
  { href: "/", labelKey: "marketplace", exact: true },
];

export const VENDOR_WORKSPACE_NAV: NavItem[] = [
  { href: "/vendor", labelKey: "vendorDashboard", exact: true },
  { href: "/vendor/inquiries", labelKey: "inquiries" },
  { href: "/vendor/fee-statements", labelKey: "feeStatements" },
  { href: "/vendor/profile", labelKey: "profile", exact: true },
  { href: "/", labelKey: "marketplace", exact: true },
];

export type RoleKey = "super_admin" | "ops_admin" | "venue_manager" | "vendor" | "user";

export interface RoleActionConfig {
  icon: LucideIcon;
  workspaceHref: string;
  workspaceLabelKey: string;
  profileHref: string;
  notificationsHref: string;
}

export const ROLE_ACTIONS: Record<RoleKey, RoleActionConfig> = {
  super_admin: {
    icon: ShieldCheck,
    workspaceHref: "/admin",
    workspaceLabelKey: "adminConsole",
    profileHref: "/profile",
    notificationsHref: "/notifications",
  },
  ops_admin: {
    icon: ShieldCheck,
    workspaceHref: "/admin",
    workspaceLabelKey: "adminConsole",
    profileHref: "/profile",
    notificationsHref: "/notifications",
  },
  venue_manager: {
    icon: Building2,
    workspaceHref: "/manager/venue",
    workspaceLabelKey: "venueWorkspace",
    profileHref: "/profile",
    notificationsHref: "/notifications",
  },
  vendor: {
    icon: Sparkles,
    workspaceHref: "/vendor",
    workspaceLabelKey: "vendorPortal",
    profileHref: "/vendor/settings",
    notificationsHref: "/vendor/notifications",
  },
  user: {
    icon: CalendarCheck2,
    workspaceHref: "/my-event",
    workspaceLabelKey: "myEvent",
    profileHref: "/profile",
    notificationsHref: "/notifications",
  },
};

export function getRoleConfig(role?: string | null): RoleActionConfig {
  return ROLE_ACTIONS[role as RoleKey] ?? ROLE_ACTIONS.user;
}
