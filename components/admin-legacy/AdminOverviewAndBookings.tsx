"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  Package,
  ShieldAlert,
  Users,
} from "lucide-react";
import { FormState, ListState, type FormStatus } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDate, formatETB, formatMonthYear, formatNumber } from "@/lib/format";
import { mockNotifications, type Booking } from "@/lib/mock-data";
import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";
import { DemoNotice, Field, PageTitle, StatCard, staffRoleLabel, todayISO } from "./shared";

export function AdminLoginPreview() {
  const { locale, setRole } = useDemo();
  const router = useRouter();
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  function enter() {
    setStatus("loading");
    window.setTimeout(() => {
      setRole("admin");
      setStatus("success");
      setMessage(t("adminLoginSuccess", locale));
      window.setTimeout(() => router.push("/admin"), 220);
    }, 180);
  }
  return (
    <div className="admin-login-shell">
      <section className="card admin-login-card">
        <span className="admin-sidebar-mark" aria-hidden="true">
          A
        </span>
        <p className="eyebrow">
          {t("admin", locale)} · {t("demoLabel", locale)}
        </p>
        <h1>{t("adminLoginTitle", locale)}</h1>
        <p>{t("adminLoginDescription", locale)}</p>
        <div className="inline-notice">
          <ShieldAlert size={15} aria-hidden="true" />
          {t("accessNotice", locale)}
        </div>
        <FormState status={status} locale={locale} message={message}>
          <button
            type="button"
            className="btn btn-primary full-width"
            disabled={status === "loading"}
            onClick={enter}
          >
            {t("enterAdminPreview", locale)} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </FormState>
        <Link className="text-link" href="/demo">
          {t("demoMenu", locale)}
        </Link>
      </section>
    </div>
  );
}

export function AdminDashboard() {
  const {
    locale,
    bookings,
    inquiries,
    venues,
    vendors,
    fees,
    auditLog,
    commissionMode,
    commissionValue,
    venueCommissionOverrides,
  } = useDemo();
  const upcoming = bookings.filter((b) => b.eventDate >= todayISO() && b.status !== "Canceled").length;
  const commission = bookings
    .filter((b) => b.status === "Confirmed" || b.status === "Completed")
    .reduce((sum, b) => {
      const override = venueCommissionOverrides[b.venueId];
      const value = override ?? commissionValue;
      return sum + (commissionMode === "percentage" ? (b.total * value) / 100 : value);
    }, 0);
  const leadFees = fees.filter((fee) => fee.status === "Paid").reduce((sum, fee) => sum + fee.amount, 0);
  const notificationKeys: Record<string, string> = {
    "NT-1": "notificationBooking",
    "NT-2": "notificationVendor",
    "NT-3": "notificationCalendar",
  };
  return (
    <div className="page-stack">
      <PageTitle title={t("adminDashboard", locale)} description={t("adminOverviewText", locale)} />
      <DemoNotice />
      <section className="dashboard-hero" aria-label={t("upcomingEvents", locale)}>
        <div className="dashboard-hero-figure">
          <span className="dashboard-hero-number">{formatNumber(upcoming, locale)}</span>
          <span className="dashboard-hero-label">{t("upcomingEvents", locale)}</span>
        </div>
      </section>
      <div className="stats-grid admin-stat-grid">
        <StatCard title={t("totalBookings", locale)} value={formatNumber(bookings.length, locale)} icon={ClipboardList} />
        <StatCard title={t("upcomingEvents", locale)} value={formatNumber(upcoming, locale)} icon={CalendarDays} />
        <StatCard
          title={t("newInquiries", locale)}
          value={formatNumber(inquiries.filter((x) => x.status === "New").length, locale)}
          icon={Bell}
        />
        <StatCard title={t("activeVenues", locale)} value={formatNumber(venues.length, locale)} icon={Package} />
        <StatCard
          title={t("activeVendors", locale)}
          value={formatNumber(vendors.filter((x) => x.status === "Active").length, locale)}
          icon={Users}
        />
        <StatCard title={t("totalRevenue", locale)} value={formatETB(commission + leadFees, locale)} icon={CircleDollarSign} />
      </div>
      <section className="admin-status-counts" aria-labelledby="booking-status-counts">
        <h2 id="booking-status-counts">{t("bookingsByStatus", locale)}</h2>
        <div className="status-count-grid">
          {(["Requested", "Reserved", "Confirmed", "Completed", "Canceled"] as const).map((status) => (
            <article className="card status-count-card" key={status}>
              <StatusBadge status={status} locale={locale} />
              <strong>{formatNumber(bookings.filter((booking) => booking.status === status).length, locale)}</strong>
            </article>
          ))}
        </div>
      </section>
      <div className="admin-dashboard-columns">
        <section className="card">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{t("recentActivity", locale)}</p>
              <h2>{t("auditLog", locale)}</h2>
            </div>
            <Link className="text-link" href="/admin/audit">
              {t("viewDetails", locale)} <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          {auditLog.length ? (
            <ul className="admin-activity-list">
              {auditLog.slice(0, 5).map((record) => (
                <li key={record.id}>
                  <strong>{t(record.action, locale)}</strong>
                  <span>{record.details}</span>
                  <small>
                    {formatDate(record.at, locale)} · {staffRoleLabel(record.actor, locale)}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t("noRecentActivity", locale)}</p>
          )}
        </section>
        <section className="card">
          <p className="eyebrow">{t("notifications", locale)}</p>
          <div className="section-heading">
            <h2>{t("notificationCenter", locale)}</h2>
            <Link className="text-link" href="/admin/notifications">
              {t("viewDetails", locale)} <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          <ListState locale={locale} items={mockNotifications.length} loading={false} emptyKey="noNotifications">
            <ul className="admin-activity-list">
              {mockNotifications.map((item) => (
                <li key={item.id}>
                  <strong>{t(notificationKeys[item.id], locale)}</strong>
                  <span>{t(`${notificationKeys[item.id]}Detail`, locale)}</span>
                  <small>{formatDate(item.date, locale)}</small>
                </li>
              ))}
            </ul>
          </ListState>
        </section>
      </div>
    </div>
  );
}

export function AdminCalendarScreen() {
  const { locale, bookings, venues } = useDemo();
  const [venueId, setVenueId] = useState("");
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const items = bookings
    .filter((booking) => !venueId || booking.venueId === venueId)
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
  const monthItems = items.filter((booking) => {
    const date = new Date(`${booking.eventDate}T12:00:00`);
    return date.getFullYear() === month.getFullYear() && date.getMonth() === month.getMonth();
  });
  const held = items.filter((booking) => booking.status === "Reserved" || booking.status === "Confirmed");
  const overlaps = items.filter(
    (booking) =>
      booking.status === "Requested" &&
      held.some((other) => other.venueId === booking.venueId && other.eventDate === booking.eventDate)
  );
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [...Array(firstDay).fill(null), ...Array.from({ length: days }, (_, index) => index + 1)];
  const monthLabel = formatMonthYear(month, locale);
  const weekdays = [
    "weekdaySun",
    "weekdayMon",
    "weekdayTue",
    "weekdayWed",
    "weekdayThu",
    "weekdayFri",
    "weekdaySat",
  ].map((key) => t(key, locale));
  function bookingsOn(day: number) {
    const date = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(
      2,
      "0"
    )}`;
    return monthItems.filter((booking) => booking.eventDate === date);
  }
  return (
    <div className="page-stack">
      <PageTitle title={t("calendarOverview", locale)} description={t("calendarAgenda", locale)} />
      <div className="card calendar-toolbar">
        <label className="label" htmlFor="admin-calendar-venue">
          {t("venue", locale)}
        </label>
        <select
          id="admin-calendar-venue"
          className="field"
          value={venueId}
          onChange={(event) => setVenueId(event.target.value)}
        >
          <option value="">
            {t("all", locale)} {t("venues", locale)}
          </option>
          {venues.map((venue, index) => (
            <option key={`${venue.id}-${index}`} value={venue.id}>
              {venue.name}
            </option>
          ))}
        </select>
        <div className="month-controls">
          <button
            type="button"
            className="btn btn-secondary"
            aria-label={t("previousMonth", locale)}
            onClick={() => setMonth((value) => new Date(value.getFullYear(), value.getMonth() - 1, 1))}
          >
            <ChevronLeft size={16} aria-hidden="true" />
            {t("previousMonth", locale)}
          </button>
          <strong aria-live="polite">{monthLabel}</strong>
          <button
            type="button"
            className="btn btn-secondary"
            aria-label={t("nextMonth", locale)}
            onClick={() => setMonth((value) => new Date(value.getFullYear(), value.getMonth() + 1, 1))}
          >
            {t("nextMonth", locale)}
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      {overlaps.length > 0 && (
        <div className="conflict-alert" role="alert">
          <ShieldAlert size={18} aria-hidden="true" />
          <div>
            <strong>{t("conflictWarning", locale)}</strong>
            <p>
              {formatNumber(overlaps.length, locale)} {t("overlapFlag", locale)}. {t("noAutoChange", locale)}
            </p>
          </div>
        </div>
      )}
      <div className="admin-month-view" aria-label={`${t("calendarOverview", locale)}: ${monthLabel}`}>
        <div className="month-grid">
          {weekdays.map((day) => (
            <div className="month-weekday" key={day}>
              {day}
            </div>
          ))}
          {cells.map((day, index) => (
            <div key={`${day || "blank"}-${index}`} className={`month-cell ${day ? "" : "is-blank"}`}>
              {day && (
                <>
                  <strong className="month-day-number">{formatNumber(day, locale)}</strong>
                  {bookingsOn(day)
                    .slice(0, 3)
                    .map((booking) => (
                      <Link className="month-event" key={booking.id} href={`/admin/bookings/${booking.id}`}>
                        <StatusBadge status={booking.status} locale={locale} />
                        <span>{venues.find((venue) => venue.id === booking.venueId)?.name || booking.customer}</span>
                      </Link>
                    ))}
                  {bookingsOn(day).length > 3 && (
                    <span className="small-note">+{formatNumber(bookingsOn(day).length - 3, locale)}</span>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      </div>
      <section className="admin-calendar-agenda">
        <h2>{t("calendarAgenda", locale)}</h2>
        <ListState locale={locale} items={monthItems.length} loading={false} noResults={Boolean(venueId)} emptyKey="noBookings">
          <div className="agenda-list">
            {monthItems.map((booking) => (
              <AgendaBooking key={booking.id} booking={booking} />
            ))}
          </div>
        </ListState>
      </section>
    </div>
  );
}

function AgendaBooking({ booking }: { booking: Booking }) {
  const { locale, venues, bookings } = useDemo();
  const venue = venues.find((item) => item.id === booking.venueId);
  const hasConflict =
    booking.status === "Requested" &&
    bookings.some(
      (item) =>
        item.id !== booking.id &&
        item.venueId === booking.venueId &&
        item.eventDate === booking.eventDate &&
        (item.status === "Reserved" || item.status === "Confirmed")
    );
  return (
    <article className={`agenda-item ${hasConflict ? "has-conflict" : ""}`}>
      <div className="agenda-date">
        <strong>{formatDate(booking.eventDate, locale)}</strong>
        <span>
          {formatNumber(booking.guests, locale)} {t("guests", locale)}
        </span>
      </div>
      <div className="agenda-body">
        <h3>
          {venue?.name} · {booking.customer}
        </h3>
        <StatusBadge status={booking.status} locale={locale} />
        {hasConflict && <StatusBadge status="Needs reschedule or reject" locale={locale} />}
        <p>
          {booking.packageName} · {formatETB(booking.total, locale)}
        </p>
      </div>
      <Link className="btn btn-secondary" href={`/admin/bookings/${booking.id}`}>
        {t("viewDetails", locale)}
      </Link>
    </article>
  );
}

export function AdminBookingForm({ bookingId }: { bookingId?: string }) {
  const demo = useDemo();
  const { locale } = demo;
  const current = demo.bookings.find((booking) => booking.id === bookingId);
  const [venueId, setVenueId] = useState(current?.venueId || demo.venues[0]?.id || "");
  const [customer, setCustomer] = useState(current?.customer || "");
  const [eventDate, setEventDate] = useState(current?.eventDate || "");
  const [guests, setGuests] = useState(current?.guests ? String(current.guests) : "");
  const [packageName, setPackageName] = useState(current?.packageName || "");
  const [notes, setNotes] = useState(current?.notes || "");
  const [bookingStatus, setBookingStatus] = useState<Booking["status"]>(current?.status || "Requested");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const venue = demo.venues.find((item) => item.id === venueId);
  const packages = venue?.packages || [];

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Record<string, string> = {};
    const count = Number(guests);
    if (!customer.trim()) next.customer = t("nameRequired", locale);
    if (!eventDate || eventDate < todayISO()) next.date = t("dateRequired", locale);
    if (!count || count < 1 || (venue && count > venue.capacity)) next.guests = t("numberError", locale);
    if (!venue) next.venue = t("chooseVenue", locale);
    if (!packageName) next.packageName = t("packageRequired", locale);
    setErrors(next);
    if (Object.keys(next).length) {
      setStatus("error");
      setMessage(t("errorKeep", locale));
      return;
    }
    setStatus("loading");
    setMessage("");
    window.setTimeout(() => {
      const selectedPackage = packages.find((item) => item.name === packageName) || packages[0];
      if (!selectedPackage || !venue) {
        setStatus("error");
        setMessage(t("actionFailed", locale));
        return;
      }
      if (current) {
        demo.updateBooking({
          ...current,
          venueId,
          customer: customer.trim(),
          eventDate,
          guests: count,
          packageName,
          total: selectedPackage.price,
          deposit: Math.round(selectedPackage.price * 0.25),
          notes,
          status: bookingStatus,
        });
      } else {
        const created = demo.createBooking({
          venueId,
          customer: customer.trim(),
          eventDate,
          guests: count,
          packageName,
          total: selectedPackage.price,
          deposit: Math.round(selectedPackage.price * 0.25),
          notes,
          source: "Manual",
        });
        demo.setBookingStatus(created.id, bookingStatus);
        demo.addAuditRecord("auditManualBookingCreated", `${created.id} · ${customer.trim()}`);
      }
      setStatus("success");
      setMessage(t("actionSaved", locale));
    }, 280);
  }

  return (
    <div className="page-stack">
      <PageTitle
        title={t(current ? "editBookingTitle" : "newBookingTitle", locale)}
        description={t("manualBookingHelp", locale)}
      />
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card admin-form-grid" onSubmit={submit} noValidate>
          <Field label={t("customerName", locale)} id="admin-booking-customer" value={customer} error={errors.customer} onChange={setCustomer} />
          <div>
            <label className="label" htmlFor="admin-booking-venue">
              {t("venue", locale)} *
            </label>
            <select
              id="admin-booking-venue"
              className={`field ${errors.venue ? "field-error" : ""}`}
              value={venueId}
              onChange={(event) => {
                setVenueId(event.target.value);
                const selected = demo.venues.find((item) => item.id === event.target.value);
                setPackageName(selected?.packages[0]?.name || "");
              }}
            >
              <option value="">{t("chooseVenue", locale)}</option>
              {demo.venues.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            {errors.venue && <p className="field-error-text">{errors.venue}</p>}
          </div>
          <Field label={t("eventDateLabel", locale)} id="admin-booking-date" type="date" value={eventDate} error={errors.date} onChange={setEventDate} min={todayISO()} />
          <Field label={t("guestLabel", locale)} id="admin-booking-guests" type="number" value={guests} error={errors.guests} onChange={setGuests} min="1" max={venue?.capacity} />
          <div>
            <label className="label" htmlFor="admin-booking-package">
              {t("package", locale)} *
            </label>
            <select
              id="admin-booking-package"
              className={`field ${errors.packageName ? "field-error" : ""}`}
              value={packageName}
              onChange={(event) => setPackageName(event.target.value)}
            >
              <option value="">{t("choosePackage", locale)}</option>
              {packages.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name} · {formatETB(item.price, locale)}
                </option>
              ))}
            </select>
            {errors.packageName && <p className="field-error-text">{errors.packageName}</p>}
          </div>
          <div>
            <label className="label" htmlFor="admin-booking-status">
              {t("status", locale)}
            </label>
            <select
              id="admin-booking-status"
              className="field"
              value={bookingStatus}
              onChange={(event) => setBookingStatus(event.target.value as Booking["status"])}
            >
              {(["Requested", "Reserved", "Confirmed", "Completed", "Canceled"] as const).map((value) => (
                <option key={value} value={value}>
                  {t(value.toLowerCase(), locale)}
                </option>
              ))}
            </select>
          </div>
          <div className="admin-form-full">
            <label className="label" htmlFor="admin-booking-notes">
              {t("notes", locale)}
            </label>
            <textarea
              id="admin-booking-notes"
              className="field textarea"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
          <div className="admin-form-full">
            <p className="small-note">
              {t("source", locale)}: <strong>{current ? t(current.source.toLowerCase(), locale) : t("manual", locale)}</strong>
            </p>
            <div className="form-actions">
              <Link href={current ? `/admin/bookings/${current.id}` : "/admin/bookings"} className="btn btn-secondary">
                {t("cancel", locale)}
              </Link>
              <button type="submit" className="btn btn-primary" disabled={status === "loading"}>
                {t("saveChanges", locale)}
              </button>
            </div>
            {status === "success" && (
              <Link className="text-link" href="/admin/bookings">
                {t("bookingTable", locale)} <ArrowRight size={14} aria-hidden="true" />
              </Link>
            )}
          </div>
        </form>
      </FormState>
    </div>
  );
}
