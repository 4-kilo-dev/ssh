"use client";

import React, { useState } from "react";
import { Link } from "@/lib/nav";
import { ArrowLeft, CalendarDays } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatDate, formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, ListState, type FormStatus } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { customerAccount, PageHeading, useLoading } from "./shared";

export function CustomerBookings() {
  const demo = useDemo();
  const { locale } = demo;
  const loading = useLoading();
  const name = customerAccount(demo).name;
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const mine = demo.bookings.filter((booking) => booking.customer === name);
  const filtered = mine.filter(
    (booking) =>
      (!statusFilter || booking.status === statusFilter) &&
      `${booking.id} ${demo.venues.find((venue) => venue.id === booking.venueId)?.name || ""} ${booking.eventDate}`
        .toLowerCase()
        .includes(query.toLowerCase())
  );

  return (
    <div className="page-stack">
      <PageHeading title={t("myBookings", locale)} description={t("myBookingsHelp", locale)} />
      <div className="list-filters">
        <label className="label" htmlFor="customer-bookings-search">
          {t("search", locale)}
        </label>
        <input
          id="customer-bookings-search"
          className="field"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("searchPlaceholder", locale)}
        />
        <label className="label" htmlFor="customer-booking-status">
          {t("status", locale)}
        </label>
        <select
          id="customer-booking-status"
          className="field"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="">{t("allStatuses", locale)}</option>
          {["Requested", "Reserved", "Confirmed", "Completed", "Canceled"].map((value) => (
            <option value={value} key={value}>
              {t(value.toLowerCase(), locale)}
            </option>
          ))}
        </select>
      </div>
      <ListState
        locale={locale}
        items={filtered.length}
        loading={loading}
        noResults={Boolean(query || statusFilter)}
        emptyKey="noBookings"
      >
        <div className="stacked-list">
          {filtered.map((booking) => {
            const venue = demo.venues.find((item) => item.id === booking.venueId);
            return (
              <article className="card inquiry-row" key={booking.id}>
                <div>
                  <p className="eyebrow">
                    {booking.id} · {t("sample", locale)}
                  </p>
                  <h2>{venue?.name || t("venue", locale)}</h2>
                  <p>
                    <CalendarDays size={15} aria-hidden="true" />
                    {formatDate(booking.eventDate, locale)} · {formatNumber(booking.guests, locale)}{" "}
                    {t("guests", locale)}
                  </p>
                  <p>{formatETB(booking.total, locale)}</p>
                </div>
                <div className="inquiry-row-side">
                  <StatusBadge status={booking.status} locale={locale} />
                  <Link className="btn btn-secondary" href={`/my-bookings/${booking.id}`}>
                    {t("viewDetails", locale)}
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </ListState>
    </div>
  );
}

export function CustomerBookingDetail({ bookingId }: { bookingId: string }) {
  const demo = useDemo();
  const { locale } = demo;
  const name = customerAccount(demo).name;
  const booking = demo.bookings.find((item) => item.id === bookingId && item.customer === name);
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  if (!booking) {
    return (
      <section className="card">
        <PageHeading title={t("notFound", locale)} />
        <Link className="btn btn-secondary" href="/my-bookings">
          {t("myBookings", locale)}
        </Link>
      </section>
    );
  }
  const venue = demo.venues.find((item) => item.id === booking.venueId);
  const payment = demo.payments.find((item) => item.bookingId === booking.id);
  const depositPaid =
    booking.status === "Reserved" || booking.status === "Confirmed" || booking.status === "Completed";
  const showContact = !demo.contactVenueAfterDeposit || depositPaid;
  function cancel() {
    demo.setBookingStatus(bookingId, "Canceled");
    setStatus("success");
    setMessage(t("bookingCanceledDemo", locale));
  }

  return (
    <div className="page-stack">
      <div className="breadcrumbs">
        <Link href="/my-bookings">{t("myBookings", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{booking.id}</span>
      </div>
      <FormState status={status} locale={locale} message={message}>
        <section className="card detail-record">
          <div className="card-title-row">
            <div>
              <p className="eyebrow">
                {t("sample", locale)} · {booking.id}
              </p>
              <h1>{venue?.name || t("venue", locale)}</h1>
              <p>{formatDate(booking.eventDate, locale)}</p>
            </div>
            <StatusBadge status={booking.status} locale={locale} />
          </div>
          <dl className="summary-dl">
            <div>
              <dt>{t("guestLabel", locale)}</dt>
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
              <dd>{payment ? <StatusBadge status={payment.status} locale={locale} /> : t("pending", locale)}</dd>
            </div>
          </dl>
          {booking.notes && (
            <section className="booking-notes">
              <h2>{t("notes", locale)}</h2>
              <p>{booking.notes}</p>
            </section>
          )}
          <h2>{t("statusTimeline", locale)}</h2>
          <div className="timeline">
            <span>
              <i />
              {t("requested", locale)} · {formatDate(booking.createdAt, locale)}
            </span>
            {payment && (
              <span>
                <i />
                {t("paymentStatus", locale)} · <StatusBadge status={payment.status} locale={locale} />
              </span>
            )}
            <span>
              <i />
              {t(booking.status.toLowerCase(), locale)} · {formatDate(booking.eventDate, locale)}
            </span>
          </div>
          <section className="response-box">
            <h2>{t("bookingContactTitle", locale)}</h2>
            <p>
              {showContact
                ? venue?.contact || t("contactDemoValue", locale)
                : t("contactHiddenUntilDeposit", locale)}
            </p>
          </section>
          <div className="form-actions">
            <Link className="btn btn-secondary" href="/my-bookings">
              <ArrowLeft size={15} aria-hidden="true" />
              {t("back", locale)}
            </Link>
            {payment && (
              <Link className="btn btn-secondary" href={`/payments/receipt?booking=${booking.id}`}>
                {t("viewReceipt", locale)}
              </Link>
            )}
            {!(["Canceled", "Completed"] as string[]).includes(booking.status) && (
              <button className="btn btn-danger" type="button" onClick={cancel}>
                {t("cancelBookingRequest", locale)}
              </button>
            )}
          </div>
        </section>
      </FormState>
    </div>
  );
}
