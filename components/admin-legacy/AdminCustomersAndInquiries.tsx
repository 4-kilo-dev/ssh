"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";
import { FormState, ListState, type FormStatus } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDate, formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";
import { DemoNotice, PageTitle, useLoading } from "./shared";

export function AdminCustomerList() {
  const { locale, customers } = useDemo();
  const [query, setQuery] = useState("");
  const loading = useLoading();
  const filtered = customers.filter((customer) =>
    `${customer.name} ${customer.phone}`.toLowerCase().includes(query.toLowerCase())
  );
  return (
    <div className="page-stack">
      <PageTitle title={t("customersAdmin", locale)} description={t("customerManagementHelp", locale)} />
      <div className="admin-list-toolbar">
        <input
          className="field"
          aria-label={t("searchRecords", locale)}
          placeholder={t("searchPlaceholder", locale)}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <ListState locale={locale} items={filtered.length} loading={loading} noResults={!!query} emptyKey="noCustomers">
        <div className="admin-record-list">
          {filtered.map((customer) => (
            <article className="card admin-record" key={customer.id}>
              <div>
                <p className="eyebrow">{customer.id}</p>
                <h2>{customer.name}</h2>
                <p className="muted">{customer.phone}</p>
              </div>
              <Link className="btn btn-secondary" href={`/admin/customers/${customer.id}`}>
                {t("viewDetails", locale)}
              </Link>
            </article>
          ))}
        </div>
      </ListState>
    </div>
  );
}

export function AdminCustomerDetail({ customerId }: { customerId: string }) {
  const { locale, customers, bookings, inquiries, payments } = useDemo();
  const loading = useLoading();
  const [bookingQuery, setBookingQuery] = useState("");
  const [inquiryQuery, setInquiryQuery] = useState("");
  const customer = customers.find((item) => item.id === customerId);
  if (!customer) {
    return (
      <section className="card">
        <h1>{t("notFound", locale)}</h1>
        <Link href="/admin/customers">{t("customersAdmin", locale)}</Link>
      </section>
    );
  }

  const allCustomerBookings = bookings.filter((item) => item.customer === customer.name);
  const customerBookings = allCustomerBookings.filter((item) =>
    `${item.id} ${item.eventDate} ${item.status}`.toLowerCase().includes(bookingQuery.trim().toLowerCase())
  );
  const customerInquiries = inquiries.filter(
    (item) =>
      item.customer === customer.name &&
      `${item.id} ${item.eventDate} ${item.status} ${item.detail}`
        .toLowerCase()
        .includes(inquiryQuery.trim().toLowerCase())
  );
  const customerPaymentCount = payments.filter((payment) =>
    allCustomerBookings.some((booking) => booking.id === payment.bookingId)
  ).length;

  return (
    <div className="page-stack">
      <PageTitle title={customer.name} description={t("customerDetails", locale)} />
      <section className="card">
        <p>{customer.phone}</p>
        <section className="customer-related-list">
          <h2>
            {t("bookings", locale)} · {formatNumber(customerBookings.length, locale)}
          </h2>
          <label className="sr-only" htmlFor="customer-bookings-search">
            {t("searchRecords", locale)}
          </label>
          <input
            id="customer-bookings-search"
            className="field"
            aria-label={t("searchRecords", locale)}
            placeholder={t("searchPlaceholder", locale)}
            value={bookingQuery}
            onChange={(event) => setBookingQuery(event.target.value)}
          />
          <ListState
            locale={locale}
            items={customerBookings.length}
            loading={loading}
            noResults={Boolean(bookingQuery.trim())}
            emptyKey="noBookings"
          >
            <ul className="admin-activity-list">
              {customerBookings.map((booking) => (
                <li key={booking.id}>
                  <strong>
                    <Link href={`/admin/bookings/${booking.id}`}>{booking.id}</Link>
                  </strong>
                  <span>{formatDate(booking.eventDate, locale)}</span>
                  <StatusBadge status={booking.status} locale={locale} />
                </li>
              ))}
            </ul>
          </ListState>
        </section>
        <section className="customer-related-list">
          <h2>
            {t("inquiries", locale)} · {formatNumber(customerInquiries.length, locale)}
          </h2>
          <label className="sr-only" htmlFor="customer-inquiries-search">
            {t("searchRecords", locale)}
          </label>
          <input
            id="customer-inquiries-search"
            className="field"
            aria-label={t("searchRecords", locale)}
            placeholder={t("searchPlaceholder", locale)}
            value={inquiryQuery}
            onChange={(event) => setInquiryQuery(event.target.value)}
          />
          <ListState
            locale={locale}
            items={customerInquiries.length}
            loading={loading}
            noResults={Boolean(inquiryQuery.trim())}
            emptyKey="noInquiries"
          >
            <ul className="admin-activity-list">
              {customerInquiries.map((item) => (
                <li key={item.id}>
                  <strong>
                    <Link href={`/admin/inquiries/${item.id}`}>{item.id}</Link>
                  </strong>
                  <span>{formatDate(item.eventDate, locale)}</span>
                  <StatusBadge status={item.status} locale={locale} />
                </li>
              ))}
            </ul>
          </ListState>
        </section>
        <p>
          {t("payments", locale)} · {formatNumber(customerPaymentCount, locale)}
        </p>
      </section>
    </div>
  );
}

export function AdminInquiryList() {
  const { locale, inquiries, vendors } = useDemo();
  const [statusFilter, setStatusFilter] = useState("");
  const [query, setQuery] = useState("");
  const loading = useLoading();
  const filtered = inquiries.filter(
    (item) =>
      (!statusFilter || item.status === statusFilter) &&
      `${item.customer} ${item.detail} ${vendors.find((vendor) => vendor.id === item.vendorId)?.name || ""}`
        .toLowerCase()
        .includes(query.toLowerCase())
  );
  return (
    <div className="page-stack">
      <PageTitle title={t("inquiryAdmin", locale)} description={t("inquiryManagementHelp", locale)} />
      <div className="admin-list-toolbar">
        <input
          className="field"
          aria-label={t("searchRecords", locale)}
          placeholder={t("searchPlaceholder", locale)}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          className="field"
          aria-label={t("status", locale)}
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="">{t("allStatuses", locale)}</option>
          {["New", "Responded", "Confirmed", "Declined"].map((value) => (
            <option key={value} value={value}>
              {t(value.toLowerCase(), locale)}
            </option>
          ))}
        </select>
      </div>
      <ListState
        locale={locale}
        items={filtered.length}
        loading={loading}
        noResults={!!query || !!statusFilter}
        emptyKey="noInquiries"
      >
        <div className="admin-record-list">
          {filtered.map((item) => (
            <article className="card admin-record" key={item.id}>
              <div>
                <p className="eyebrow">
                  {formatDate(item.eventDate, locale)} ·{" "}
                  {vendors.find((vendor) => vendor.id === item.vendorId)?.name}
                </p>
                <h2>{item.customer}</h2>
                <p className="muted">{item.detail}</p>
              </div>
              <div className="admin-record-actions">
                <StatusBadge status={item.status} locale={locale} />
                <Link className="btn btn-secondary" href={`/admin/inquiries/${item.id}`}>
                  {t("viewDetails", locale)}
                </Link>
              </div>
            </article>
          ))}
        </div>
      </ListState>
    </div>
  );
}

export function AdminInquiryDetail({ inquiryId }: { inquiryId: string }) {
  const demo = useDemo();
  const { locale } = demo;
  const inquiry = demo.inquiries.find((item) => item.id === inquiryId);
  const [reply, setReply] = useState(inquiry?.response || "");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  if (!inquiry) {
    return (
      <section className="card">
        <h1>{t("notFound", locale)}</h1>
        <Link href="/admin/inquiries">{t("inquiryAdmin", locale)}</Link>
      </section>
    );
  }
  const current = inquiry;
  const vendor = demo.vendors.find((item) => item.id === current.vendorId);
  function save(next: "Responded" | "Confirmed" | "Declined") {
    if (next !== "Declined" && !reply.trim()) {
      setStatus("error");
      setError(t("responseRequired", locale));
      setMessage(t("errorKeep", locale));
      return;
    }
    setError("");
    setStatus("loading");
    setTimeout(() => {
      demo.setInquiryStatus(current.id, next, reply.trim() || undefined, "admin");
      demo.addAuditRecord("auditInquiryUpdatedAdmin", `${current.id} · ${next}`);
      setStatus("success");
      setMessage(t("actionSaved", locale));
    }, 220);
  }
  return (
    <div className="page-stack">
      <PageTitle title={`${t("inquiryDetail", locale)} · ${inquiry.id}`} description={vendor?.name} />
      <section className="card">
        <div className="card-title-row">
          <h2>{inquiry.customer}</h2>
          <StatusBadge status={inquiry.status} locale={locale} />
        </div>
        <p>
          {formatDate(inquiry.eventDate, locale)} · {inquiry.detail}
        </p>
        {inquiry.response && (
          <div className="response-box">
            <h3>{t("vendorResponse", locale)}</h3>
            <p>{inquiry.response}</p>
          </div>
        )}
        <FormState status={status} locale={locale} message={message}>
          <div className="response-form">
            <label className="label" htmlFor="admin-inquiry-reply">
              {t("response", locale)}
            </label>
            <textarea
              id="admin-inquiry-reply"
              className={`field textarea ${error ? "field-error" : ""}`}
              value={reply}
              onChange={(event) => setReply(event.target.value)}
              aria-invalid={!!error}
            />
            {error && <p className="field-error-text">{error}</p>}
            <div className="form-actions">
              <button className="btn btn-secondary" onClick={() => save("Responded")} disabled={status === "loading"}>
                {t("respond", locale)}
              </button>
              <button className="btn btn-primary" onClick={() => save("Confirmed")} disabled={status === "loading"}>
                {t("confirmBooking", locale)}
              </button>
              <button className="btn btn-danger" onClick={() => save("Declined")} disabled={status === "loading"}>
                {t("declineInquiry", locale)}
              </button>
            </div>
          </div>
        </FormState>
      </section>
    </div>
  );
}

export function AdminPaymentList() {
  const { locale, payments, bookings, venues } = useDemo();
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const loading = useLoading();
  const filtered = payments.filter(
    (item) =>
      (!filter || item.status === filter) &&
      `${item.id} ${item.bookingId} ${bookings.find((booking) => booking.id === item.bookingId)?.customer || ""}`
        .toLowerCase()
        .includes(query.toLowerCase())
  );
  return (
    <div className="page-stack">
      <PageTitle title={t("paymentsAdmin", locale)} description={t("paymentRecords", locale)} />
      <DemoNotice />
      <div className="admin-list-toolbar">
        <input
          className="field"
          aria-label={t("searchRecords", locale)}
          placeholder={t("searchPlaceholder", locale)}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          className="field"
          aria-label={t("paymentStatus", locale)}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="">{t("allStatuses", locale)}</option>
          {["Success", "Failure", "Pending", "Refunded"].map((value) => (
            <option key={value} value={value}>
              {t(value.toLowerCase(), locale)}
            </option>
          ))}
        </select>
      </div>
      <ListState
        locale={locale}
        items={filtered.length}
        loading={loading}
        noResults={!!query || !!filter}
        emptyKey="noTransactions"
      >
        <div className="admin-record-list">
          {filtered.map((payment) => {
            const booking = bookings.find((item) => item.id === payment.bookingId);
            return (
              <article className="card admin-record" key={payment.id}>
                <div>
                  <p className="eyebrow">
                    {t("sample", locale)} · {formatDate(payment.date, locale)}
                  </p>
                  <h2>
                    {payment.id} · {t(payment.kind.toLowerCase(), locale)}
                  </h2>
                  <p className="muted">
                    {booking?.customer} · {venues.find((venue) => venue.id === booking?.venueId)?.name} ·{" "}
                    {payment.bookingId}
                  </p>
                </div>
                <div className="admin-record-actions">
                  <StatusBadge status={payment.status} locale={locale} />
                  <strong>{formatETB(payment.amount, locale)}</strong>
                  <Link className="btn btn-secondary" href={`/admin/payments/${payment.id}`}>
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

export function AdminPaymentDetail({ paymentId }: { paymentId: string }) {
  const demo = useDemo();
  const { locale } = demo;
  const payment = demo.payments.find((item) => item.id === paymentId);
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  if (!payment) {
    return (
      <section className="card">
        <DemoNotice />
        <h1>{t("notFound", locale)}</h1>
        <Link href="/admin/payments">{t("paymentsAdmin", locale)}</Link>
      </section>
    );
  }
  const currentPayment = payment;
  const booking = demo.bookings.find((item) => item.id === payment.bookingId);
  const venue = demo.venues.find((item) => item.id === booking?.venueId);
  function refund() {
    setStatus("loading");
    setMessage("");
    setTimeout(() => {
      demo.recordRefund(currentPayment.id);
      setStatus("success");
      setMessage(t("refundMock", locale));
    }, 220);
  }
  return (
    <div className="page-stack">
      <div className="breadcrumbs">
        <Link href="/admin/payments">{t("paymentsAdmin", locale)}</Link>
        <span>/</span>
        <span>{payment.id}</span>
      </div>
      <PageTitle title={t("paymentDetails", locale)} description={t("sampleReceipt", locale)} />
      <DemoNotice />
      <section className="card payment-detail">
        <div className="card-title-row">
          <div>
            <p className="eyebrow">
              {t("sample", locale)} · {payment.id}
            </p>
            <h2>{t(payment.kind.toLowerCase(), locale)}</h2>
          </div>
          <StatusBadge status={payment.status} locale={locale} />
        </div>
        <dl className="detail-list">
          <div>
            <dt>{t("customer", locale)}</dt>
            <dd>{booking?.customer || "—"}</dd>
          </div>
          <div>
            <dt>{t("venue", locale)}</dt>
            <dd>{venue?.name || "—"}</dd>
          </div>
          <div>
            <dt>{t("booking", locale)}</dt>
            <dd>{payment.bookingId}</dd>
          </div>
          <div>
            <dt>{t("paymentDate", locale)}</dt>
            <dd>{formatDate(payment.date, locale)}</dd>
          </div>
          <div>
            <dt>{t("amount", locale)}</dt>
            <dd>{formatETB(payment.amount, locale)}</dd>
          </div>
        </dl>
        <FormState status={status} locale={locale} message={message}>
          <div className="form-actions">
            <button className="btn btn-secondary" type="button" onClick={() => window.print()}>
              <Printer size={15} aria-hidden="true" />
              {t("print", locale)}
            </button>
            {payment.status === "Success" && (
              <button className="btn btn-danger" type="button" onClick={refund} disabled={status === "loading"}>
                {t("recordRefund", locale)}
              </button>
            )}
          </div>
          <p className="small-note">{t("refundOnly", locale)}</p>
        </FormState>
      </section>
    </div>
  );
}
