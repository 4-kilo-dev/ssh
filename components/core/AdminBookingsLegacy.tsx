"use client";

import React, { useState } from "react";
import { Link } from "@/lib/nav";
import { ArrowRight, Search, ShieldAlert } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatDate, formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, ListState, type FormStatus } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { PageHeading, useDemoLoading } from "./shared";

export function AdminBookings() {
  const { locale, bookings, venues } = useDemo();
  const loading = useDemoLoading();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const filtered = bookings.filter(
    (b) =>
      `${b.id} ${b.customer} ${venues.find((v) => v.id === b.venueId)?.name}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (!statusFilter || b.status === statusFilter)
  );
  const noResults = Boolean(query || statusFilter);

  return (
    <div className="page-stack">
      <PageHeading title={t("bookingTable", locale)} description={t("adminDashboard", locale)} />
      <div className="card list-toolbar">
        <label className="search-field">
          <Search size={16} aria-hidden="true" />
          <input
            className="field"
            aria-label={t("searchRecords", locale)}
            placeholder={t("searchPlaceholder", locale)}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label>
          <span className="sr-only">{t("status", locale)}</span>
          <select
            className="field"
            aria-label={t("status", locale)}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">{t("allStatuses", locale)}</option>
            {["Requested", "Reserved", "Confirmed", "Completed", "Canceled"].map((s) => (
              <option key={s} value={s}>
                {t(s.toLowerCase(), locale)}
              </option>
            ))}
          </select>
        </label>
        <Link className="btn btn-primary" href="/admin/bookings/new">
          {t("manualBooking", locale)}
        </Link>
      </div>
      <ListState locale={locale} items={filtered.length} loading={loading} noResults={noResults} emptyKey="noBookings">
        <div className="responsive-table">
          <table>
            <thead>
              <tr>
                <th>{t("booking", locale)}</th>
                <th>{t("customer", locale)}</th>
                <th>{t("venue", locale)}</th>
                <th>{t("date", locale)}</th>
                <th>{t("source", locale)}</th>
                <th>{t("status", locale)}</th>
                <th>{t("action", locale)}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((b) => (
                <tr key={b.id}>
                  <td data-label={t("booking", locale)}>
                    <strong>{b.id}</strong>
                  </td>
                  <td data-label={t("customer", locale)}>{b.customer}</td>
                  <td data-label={t("venue", locale)}>{venues.find((v) => v.id === b.venueId)?.name}</td>
                  <td data-label={t("date", locale)}>{formatDate(b.eventDate, locale)}</td>
                  <td data-label={t("source", locale)}>
                    <span className="tag">{t(b.source.toLowerCase(), locale)}</span>
                  </td>
                  <td data-label={t("status", locale)}>
                    <StatusBadge status={b.status} locale={locale} />
                  </td>
                  <td data-label={t("action", locale)}>
                    <Link className="text-link" href={`/admin/bookings/${b.id}`}>
                      {t("viewDetails", locale)} <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ListState>
    </div>
  );
}

export function AdminBookingDetail({ bookingId }: { bookingId: string }) {
  const { locale, bookings, venues, payments, setBookingStatus, rescheduleBooking, conflictsFor } = useDemo();
  const loading = useDemoLoading();
  const booking = bookings.find((item) => item.id === bookingId);
  const [newDate, setNewDate] = useState(booking?.eventDate || "");
  const [message, setMessage] = useState("");
  const [formStatus, setFormStatus] = useState<FormStatus>("idle");
  if (!booking) {
    return (
      <div className="card">
        <h1>{t("notFound", locale)}</h1>
        <Link href="/admin/bookings">{t("back", locale)}</Link>
      </div>
    );
  }

  const selectedBooking = booking;
  const venue = venues.find((item) => item.id === selectedBooking.venueId);
  const conflicts = conflictsFor(selectedBooking);
  const paymentHistory = payments.filter((payment) => payment.bookingId === selectedBooking.id);
  const latestPayment = paymentHistory[0];

  function action(status: "Confirmed" | "Canceled") {
    setBookingStatus(selectedBooking.id, status);
    setFormStatus("success");
    setMessage(t("statusUpdated", locale));
  }

  function submitReschedule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const today = new Date().toISOString().slice(0, 10);
    if (!newDate) {
      setFormStatus("error");
      setMessage(t("dateRequired", locale));
      return;
    }
    if (newDate < today) {
      setFormStatus("error");
      setMessage(t("futureDate", locale));
      return;
    }
    setFormStatus("loading");
    setMessage("");
    window.setTimeout(() => {
      try {
        rescheduleBooking(selectedBooking.id, newDate);
        setFormStatus("success");
        setMessage(t("statusUpdated", locale));
      } catch {
        setFormStatus("error");
        setMessage(t("actionFailed", locale));
      }
    }, 240);
  }

  return (
    <div className="page-stack">
      <div className="breadcrumbs">
        <Link href="/admin/bookings">{t("bookings", locale)}</Link>
        <span>/</span>
        <span>{booking.id}</span>
      </div>
      <PageHeading title={`${t("bookingDetail", locale)} · ${booking.id}`} description={venue?.name} />
      <FormState status={formStatus} locale={locale} message={message}>
        <section className="card detail-record">
          <div className="detail-record-header">
            <div>
              <p className="eyebrow">
                {t("source", locale)} · {t(booking.source.toLowerCase(), locale)}
              </p>
              <h2>{venue?.name}</h2>
              <p>
                {booking.customer} · {formatDate(booking.eventDate, locale)}
              </p>
            </div>
            <StatusBadge status={booking.status} locale={locale} />
          </div>
          <dl className="summary-dl">
            <div>
              <dt>{t("customer", locale)}</dt>
              <dd>{booking.customer}</dd>
            </div>
            <div>
              <dt>{t("guests", locale)}</dt>
              <dd>{formatNumber(booking.guests, locale)}</dd>
            </div>
            <div>
              <dt>{t("package", locale)}</dt>
              <dd>{booking.packageName}</dd>
            </div>
            <div>
              <dt>{t("amount", locale)}</dt>
              <dd>{formatETB(booking.total, locale)}</dd>
            </div>
            <div>
              <dt>{t("deposit", locale)}</dt>
              <dd>{formatETB(booking.deposit, locale)}</dd>
            </div>
            <div>
              <dt>{t("paymentStatus", locale)}</dt>
              <dd>{latestPayment ? <StatusBadge status={latestPayment.status} locale={locale} /> : t("noPaymentRecord", locale)}</dd>
            </div>
          </dl>
          {booking.notes && (
            <section className="booking-notes">
              <h3>{t("notes", locale)}</h3>
              <p>{booking.notes}</p>
            </section>
          )}
          <section className="booking-notes">
            <h3>
              {t("payments", locale)} · {formatNumber(paymentHistory.length, locale)}
            </h3>
            <p className="small-note">{t("demoNotice", locale)}</p>
            <ListState locale={locale} items={paymentHistory.length} loading={loading} emptyKey="noPaymentRecord">
              <ul className="admin-activity-list">
                {paymentHistory.map((payment) => (
                  <li key={payment.id}>
                    <strong>
                      <StatusBadge status={payment.status} locale={locale} />
                    </strong>
                    <span>{formatETB(payment.amount, locale)}</span>
                    <small>
                      {formatDate(payment.date, locale)} · {t("sample", locale)}
                    </small>
                  </li>
                ))}
              </ul>
            </ListState>
          </section>
          {conflicts.length > 0 && (
            <div className="conflict-alert" role="alert">
              <ShieldAlert size={18} aria-hidden="true" />
              <div>
                <strong>{t("conflictWarning", locale)}</strong>
                <p>
                  {formatNumber(conflicts.length, locale)} {t("overlapFlag", locale)}.
                </p>
                <p>{t("noAutoChange", locale)}</p>
              </div>
            </div>
          )}
          <h3>{t("statusTimeline", locale)}</h3>
          <div className="timeline">
            <span>
              <i />
              {t("requested", locale)} · {formatDate(booking.createdAt, locale)}
            </span>
            <span>
              <i />
              {t(booking.status.toLowerCase(), locale)} · {formatDate(booking.eventDate, locale)}
            </span>
          </div>
          <div className="form-actions">
            <Link className="btn btn-secondary" href="/admin/bookings">
              {t("back", locale)}
            </Link>
            {booking.status === "Reserved" && (
              <button className="btn btn-primary" type="button" onClick={() => action("Confirmed")}>
                {t("approveBooking", locale)}
              </button>
            )}
            {(booking.status === "Reserved" || booking.status === "Requested") && (
              <button className="btn btn-danger" type="button" onClick={() => action("Canceled")}>
                {t("rejectBooking", locale)}
              </button>
            )}
            {booking.status === "Confirmed" && (
              <button className="btn btn-danger" type="button" onClick={() => action("Canceled")}>
                {t("cancelBooking", locale)}
              </button>
            )}
          </div>
        </section>
        <form className="card reschedule-form" onSubmit={submitReschedule} noValidate>
          <h2>{t("reschedule", locale)}</h2>
          <label className="label" htmlFor="reschedule-date">
            {t("eventDateLabel", locale)}
          </label>
          <input
            id="reschedule-date"
            className="field"
            type="date"
            min={new Date().toISOString().slice(0, 10)}
            value={newDate}
            onChange={(event) => {
              setNewDate(event.target.value);
              setFormStatus("idle");
              setMessage("");
            }}
          />
          <button className="btn btn-secondary" type="submit" disabled={formStatus === "loading"}>
            {formStatus === "loading" ? t("saving", locale) : t("reschedule", locale)}
          </button>
          <p className="field-help">
            {t("adminConflictHint", locale)} {t("noAutoChange", locale)}
          </p>
        </form>
      </FormState>
    </div>
  );
}

export function AdminCalendar() {
  const { locale, bookings, venues } = useDemo();
  const [selectedVenue, setSelectedVenue] = useState("");
  const items = bookings
    .filter((b) => !selectedVenue || b.venueId === selectedVenue)
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
  const reserved = items.filter((b) => b.status === "Reserved" || b.status === "Confirmed");
  const requestedConflicts = items.filter(
    (b) =>
      b.status === "Requested" &&
      reserved.some((held) => held.venueId === b.venueId && held.eventDate === b.eventDate)
  );
  const overlapCount = items.reduce(
    (n, b) =>
      n +
      (b.status === "Reserved" || b.status === "Confirmed"
        ? bookings.filter(
            (other) =>
              other.id !== b.id &&
              other.venueId === b.venueId &&
              other.eventDate === b.eventDate &&
              other.status === "Requested"
          ).length
        : 0),
    0
  );

  return (
    <div className="page-stack">
      <PageHeading title={t("calendarOverview", locale)} description={t("calendarAgenda", locale)} />
      <div className="card list-toolbar">
        <label className="label" htmlFor="calendar-venue">
          {t("venue", locale)}
        </label>
        <select
          id="calendar-venue"
          className="field"
          value={selectedVenue}
          onChange={(e) => setSelectedVenue(e.target.value)}
        >
          <option value="">
            {t("all", locale)} {t("venues", locale)}
          </option>
          {venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </div>
      {overlapCount > 0 && (
        <div className="conflict-alert" role="alert">
          <ShieldAlert size={18} aria-hidden="true" />
          <div>
            <strong>{t("conflictWarning", locale)}</strong>
            <p>
              {requestedConflicts.length} {t("overlapFlag", locale)}. {t("adminConflictHint", locale)}{" "}
              {t("noAutoChange", locale)}
            </p>
          </div>
        </div>
      )}
      <ListState locale={locale} items={items.length} loading={useDemoLoading()} emptyKey="noBookings">
        <div className="agenda-list">
          {items.map((b) => {
            const venue = venues.find((v) => v.id === b.venueId);
            const flagged =
              b.status === "Requested" &&
              bookings.some(
                (other) =>
                  other.venueId === b.venueId &&
                  other.eventDate === b.eventDate &&
                  (other.status === "Reserved" || other.status === "Confirmed")
              );
            return (
              <article className={`agenda-item ${flagged ? "has-conflict" : ""}`} key={b.id}>
                <div className="agenda-date">
                  <strong>{formatDate(b.eventDate, locale)}</strong>
                  <span>
                    {formatNumber(b.guests, locale)} {t("guests", locale)}
                  </span>
                </div>
                <div className="agenda-body">
                  <h3>
                    {venue?.name} <span>· {b.customer}</span>
                  </h3>
                  <StatusBadge status={b.status} locale={locale} />
                  {flagged && <StatusBadge status="Needs reschedule or reject" locale={locale} />}
                  <p>
                    {b.packageName} · {formatETB(b.total, locale)}
                  </p>
                </div>
                <Link className="btn btn-secondary" href={`/admin/bookings/${b.id}`}>
                  {t("viewDetails", locale)}
                </Link>
              </article>
            );
          })}
        </div>
      </ListState>
    </div>
  );
}
