"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  BadgeDollarSign,
  Bell,
  CalendarDays,
  ClipboardList,
  FileText,
  LayoutDashboard,
  Package,
  Settings2,
  ShieldAlert,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";

export const todayISO = () => new Date().toISOString().slice(0, 10);

export const categoryKeys: Record<string, string> = {
  Photography: "categoryPhotography",
  Catering: "categoryCatering",
  Decor: "categoryDecor",
  "Music & sound": "categoryMusic",
  Beauty: "categoryBeauty",
  Video: "categoryVideo",
  Flowers: "categoryFlowers",
};

export const venueTypeKeys: Record<string, string> = {
  "Wedding hall": "venueWeddingHall",
  "Garden venue": "venueGarden",
  "Conference space": "venueConference",
  "Hotel ballroom": "venueBallroom",
};

export const statusValues = [
  "Requested",
  "Reserved",
  "Confirmed",
  "Completed",
  "Canceled",
  "New",
  "Responded",
  "Declined",
  "Active",
  "Pending",
  "Suspended",
  "Success",
  "Failure",
  "Failed",
  "Refunded",
  "Paid",
  "Outstanding",
  "Waived",
  "Needs reschedule or reject",
  "Needs changes",
  "Rejected",
  "Approved",
];

export function categoryLabel(value: string, locale: "en" | "am") {
  return categoryKeys[value] ? t(categoryKeys[value], locale) : value;
}

export function venueTypeLabel(value: string, locale: "en" | "am") {
  return venueTypeKeys[value] ? t(venueTypeKeys[value], locale) : value;
}

export function staffRoleLabel(value: string, locale: "en" | "am") {
  return t(
    value === "Super Admin"
      ? "superAdmin"
      : value === "Venue Manager"
      ? "venueManager"
      : value === "Vendor Manager"
      ? "vendorManager"
      : "finance",
    locale
  );
}

export const moduleForPath = (path: string) => path.split("/").filter(Boolean)[1] || "dashboard";

export const moduleNames: Record<string, string> = {
  dashboard: "adminDashboard",
  bookings: "bookingTable",
  calendar: "calendarOverview",
  venues: "venuesAdmin",
  vendors: "vendorsAdmin",
  categories: "categories",
  customers: "customersAdmin",
  inquiries: "inquiryAdmin",
  payments: "paymentsAdmin",
  revenue: "revenue",
  reports: "reports",
  users: "usersRoles",
  notifications: "notificationCenter",
  settings: "settingsLabel",
  audit: "auditLog",
  content: "contentEditor",
};

export const adminNav = [
  ["/admin", "dashboard", LayoutDashboard],
  ["/admin/bookings", "bookings", ClipboardList],
  ["/admin/calendar", "calendar", CalendarDays],
  ["/admin/venues", "venues", Package],
  ["/admin/vendors", "vendors", Users],
  ["/admin/categories", "categories", Settings2],
  ["/admin/customers", "customers", Users],
  ["/admin/inquiries", "inquiries", ClipboardList],
  ["/admin/payments", "payments", Wallet],
  ["/admin/revenue", "revenue", BadgeDollarSign],
  ["/admin/reports", "reports", FileText],
  ["/admin/users", "users", Users],
  ["/admin/notifications", "notifications", Bell],
  ["/admin/settings", "settings", Settings2],
  ["/admin/audit", "audit", Activity],
  ["/admin/content", "content", FileText],
] as const;

export const roleModules: Record<string, string[]> = {
  "Super Admin": [
    "dashboard",
    "bookings",
    "calendar",
    "venues",
    "vendors",
    "categories",
    "customers",
    "inquiries",
    "payments",
    "revenue",
    "reports",
    "users",
    "notifications",
    "settings",
    "audit",
    "content",
  ],
  "Venue Manager": ["dashboard", "bookings", "calendar", "venues", "reports", "notifications"],
  "Vendor Manager": [
    "dashboard",
    "vendors",
    "categories",
    "customers",
    "inquiries",
    "reports",
    "notifications",
  ],
  Finance: ["dashboard", "payments", "revenue", "reports", "notifications"],
};

export function AdminFrame({ pathname, children }: { pathname: string; children: React.ReactNode }) {
  const { locale, staffRole } = useDemo();
  const currentModule = moduleForPath(pathname);
  const allowed = roleModules[staffRole] || roleModules["Super Admin"];
  return (
    <div className="admin-workspace">
      <aside className="admin-sidebar" aria-label={t("adminNavigation", locale)}>
        <div className="admin-sidebar-heading">
          <span className="admin-sidebar-mark" aria-hidden="true">
            A
          </span>
          <div>
            <strong>{t("admin", locale)}</strong>
            <small>
              {t("demoLabel", locale)} ·{" "}
              {t(
                staffRole === "Super Admin"
                  ? "superAdmin"
                  : staffRole === "Venue Manager"
                  ? "venueManager"
                  : staffRole === "Vendor Manager"
                  ? "vendorManager"
                  : "finance",
                locale
              )}
            </small>
          </div>
        </div>
        <nav className="admin-nav">
          {adminNav
            .filter(([, section]) => allowed.includes(section))
            .map(([href, key, Icon]) => (
              <Link
                className={
                  currentModule === key || (currentModule === "" && key === "dashboard") ? "active" : ""
                }
                key={href}
                href={href}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{t(moduleNames[key] || key, locale)}</span>
              </Link>
            ))}
        </nav>
      </aside>
      <div className="admin-content">{children}</div>
    </div>
  );
}

export function PageTitle({
  title,
  description,
  eyebrow,
}: {
  title: string;
  description?: string;
  eyebrow?: string;
}) {
  const { locale } = useDemo();
  return (
    <header className="page-heading">
      <p className="eyebrow">{eyebrow || t("adminWorkspace", locale)}</p>
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </header>
  );
}

export function StatCard({
  title,
  value,
  icon: Icon,
}: {
  title: string;
  value: string;
  icon: LucideIcon;
}) {
  return (
    <article className="card stat-card">
      <span>{title}</span>
      <strong>{value}</strong>
      <Icon aria-hidden="true" />
    </article>
  );
}

export function Field({
  label,
  id,
  value,
  onChange,
  error,
  type = "text",
  min,
  max,
}: {
  label: string;
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  type?: string;
  min?: string;
  max?: number;
}) {
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label} *
      </label>
      <input
        id={id}
        className={`field ${error ? "field-error" : ""}`}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        min={min}
        max={max}
      />
      {error && (
        <p className="field-error-text" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export function DemoNotice() {
  const { locale } = useDemo();
  return (
    <div className="demo-notice" role="note">
      <ShieldAlert size={18} aria-hidden="true" />
      <div>
        <strong>{t("demoNotice", locale)}</strong>
        <p>
          {t("noTransactions", locale)} {t("noCredentials", locale)}
        </p>
      </div>
    </div>
  );
}

export function useLoading() {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setLoading(false), 180);
    return () => window.clearTimeout(timer);
  }, []);
  return loading;
}
