"use client";

import React from "react";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { AdminBookingDetail, AdminBookings } from "@/components/CoreFlow";
import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";
import { AdminFrame, moduleForPath, roleModules } from "./admin-legacy/shared";
import {
  AdminBookingForm,
  AdminCalendarScreen,
  AdminDashboard,
  AdminLoginPreview,
} from "./admin-legacy/AdminOverviewAndBookings";
import {
  AdminCategories,
  AdminPackages,
  AdminVendorDetail,
  AdminVendorList,
  AdminVenueForm,
  AdminVenueList,
} from "./admin-legacy/AdminVenuesAndVendors";
import {
  AdminCustomerDetail,
  AdminCustomerList,
  AdminInquiryDetail,
  AdminInquiryList,
  AdminPaymentDetail,
  AdminPaymentList,
} from "./admin-legacy/AdminCustomersAndInquiries";
import {
  AdminAudit,
  AdminContent,
  AdminNotifications,
  AdminReports,
  AdminRevenueModel,
  AdminSettings,
  AdminUsers,
} from "./admin-legacy/AdminFinanceAndSystem";

export function AdminWorkspace({ pathname }: { pathname: string }) {
  const { locale, staffRole } = useDemo();
  const pieces = pathname.split("/").filter(Boolean);
  const section = moduleForPath(pathname);
  const allowed = roleModules[staffRole] || roleModules["Super Admin"];

  if (pathname === "/admin/login") return <AdminLoginPreview />;
  if (!allowed.includes(section)) {
    return (
      <AdminFrame pathname={pathname}>
        <section className="card access-denied">
          <LockKeyhole size={26} aria-hidden="true" />
          <h1>{t("accessDenied", locale)}</h1>
          <p>{t("adminRoleDenied", locale)}</p>
          <Link className="btn btn-primary" href="/demo">
            {t("demoMenu", locale)}
          </Link>
        </section>
      </AdminFrame>
    );
  }

  let content: React.ReactNode;
  if (pathname === "/admin" || pathname === "/admin/") content = <AdminDashboard />;
  else if (pathname === "/admin/bookings") content = <AdminBookings />;
  else if (pieces[1] === "bookings" && pieces[2] && pieces[3] === "edit")
    content = <AdminBookingForm key={pieces[2]} bookingId={pieces[2]} />;
  else if (pieces[1] === "bookings" && pieces[2] === "new")
    content = <AdminBookingForm key="new-booking" />;
  else if (pieces[1] === "bookings" && pieces[2])
    content = <AdminBookingDetail bookingId={pieces[2]} />;
  else if (pathname === "/admin/calendar") content = <AdminCalendarScreen />;
  else if (pathname === "/admin/venues") content = <AdminVenueList />;
  else if (pieces[1] === "venues" && pieces[2] === "new") content = <AdminVenueForm key="new-venue" />;
  else if (pieces[1] === "venues" && pieces[2] && pieces[3] === "packages")
    content = <AdminPackages venueId={pieces[2]} />;
  else if (pieces[1] === "venues" && pieces[2])
    content = <AdminVenueForm key={pieces[2]} venueId={pieces[2]} />;
  else if (pathname === "/admin/vendors") content = <AdminVendorList />;
  else if (pieces[1] === "vendors" && pieces[2])
    content = <AdminVendorDetail key={pieces[2]} vendorId={pieces[2]} />;
  else if (pathname === "/admin/categories") content = <AdminCategories />;
  else if (pathname === "/admin/customers") content = <AdminCustomerList />;
  else if (pieces[1] === "customers" && pieces[2])
    content = <AdminCustomerDetail customerId={pieces[2]} />;
  else if (pathname === "/admin/inquiries") content = <AdminInquiryList />;
  else if (pieces[1] === "inquiries" && pieces[2])
    content = <AdminInquiryDetail inquiryId={pieces[2]} />;
  else if (pathname === "/admin/payments") content = <AdminPaymentList />;
  else if (pieces[1] === "payments" && pieces[2])
    content = <AdminPaymentDetail paymentId={pieces[2]} />;
  else if (pathname === "/admin/revenue") content = <AdminRevenueModel />;
  else if (pathname === "/admin/reports" || pieces[1] === "reports") content = <AdminReports />;
  else if (pathname === "/admin/users") content = <AdminUsers />;
  else if (pathname === "/admin/notifications") content = <AdminNotifications />;
  else if (pathname === "/admin/settings") content = <AdminSettings />;
  else if (pathname === "/admin/audit") content = <AdminAudit />;
  else if (pathname === "/admin/content") content = <AdminContent />;
  else {
    content = (
      <section className="card">
        <h1>{t("pageNotFound", locale)}</h1>
        <Link className="btn btn-secondary" href="/admin">
          {t("back", locale)}
        </Link>
      </section>
    );
  }

  return <AdminFrame pathname={pathname}>{content}</AdminFrame>;
}
