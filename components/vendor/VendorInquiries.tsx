"use client";

import React, { useState } from "react";
import { Link } from "@/lib/nav";
import { BriefcaseBusiness, CalendarDays } from "lucide-react";
import type { Inquiry } from "@/lib/mock-data";
import { useDemo } from "@/lib/store";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, ListState, type FormStatus } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { Heading, localCategory, useListLoading } from "./shared";

export function VendorInquiries() {
  const { locale, inquiries, previewVendorId } = useDemo();
  const loading = useListLoading();
  const [statusFilter, setStatusFilter] = useState("");
  const [query, setQuery] = useState("");
  const mine = inquiries.filter((item) => item.vendorId === previewVendorId);
  const filtered = mine.filter(
    (item) =>
      (!statusFilter || item.status === statusFilter) &&
      `${item.customer} ${item.detail} ${item.eventDate}`.toLowerCase().includes(query.toLowerCase())
  );
  return (
    <div className="page-stack">
      <Heading title={t("inquiries", locale)} description={t("vendorInboxHelp", locale)} />
      <div className="list-filters">
        <label className="label" htmlFor="vendor-inquiry-search">
          {t("search", locale)}
        </label>
        <input
          id="vendor-inquiry-search"
          className="field"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchInquiriesPlaceholder", locale)}
        />
        <label className="label" htmlFor="vendor-inquiry-status">
          {t("status", locale)}
        </label>
        <select
          id="vendor-inquiry-status"
          className="field"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">{t("all", locale)}</option>
          {(["New", "Responded", "Confirmed", "Declined"] as const).map((value) => (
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
        noResults={Boolean(query || statusFilter)}
        emptyKey="noInquiries"
      >
        <div className="stacked-list">
          {filtered.map((item) => (
            <VendorInquiryRow inquiry={item} key={item.id} />
          ))}
        </div>
      </ListState>
    </div>
  );
}

function VendorInquiryRow({ inquiry }: { inquiry: Inquiry }) {
  const { locale } = useDemo();
  return (
    <article className="card inquiry-row">
      <div>
        <p className="eyebrow">{formatDate(inquiry.eventDate, locale)}</p>
        <h2>{inquiry.customer}</h2>
        <p className="muted line-clamp-2">{inquiry.detail}</p>
      </div>
      <div className="inquiry-row-side">
        <StatusBadge status={inquiry.status} locale={locale} />
        <Link className="btn btn-secondary" href={`/vendor/inquiries/${inquiry.id}`}>
          {t("viewDetails", locale)}
        </Link>
      </div>
    </article>
  );
}

export function VendorInquiryDetail({ inquiryId }: { inquiryId: string }) {
  const { locale, inquiries, vendors, previewVendorId, setInquiryStatus } = useDemo();
  const inquiry = inquiries.find((item) => item.id === inquiryId && item.vendorId === previewVendorId);
  const [response, setResponse] = useState(inquiry?.response || "");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  if (!inquiry) {
    return (
      <section className="card">
        <h1>{t("inquiryNotFound", locale)}</h1>
        <Link className="btn btn-secondary" href="/vendor/inquiries">
          {t("inquiries", locale)}
        </Link>
      </section>
    );
  }
  const activeInquiry = inquiry;
  const vendor = vendors.find((item) => item.id === inquiry.vendorId);

  function save(nextStatus: "Responded" | "Confirmed" | "Declined") {
    if (nextStatus !== "Declined" && !response.trim()) {
      setStatus("error");
      setError(t("responseRequired", locale));
      setMessage(t("fixFields", locale));
      return;
    }
    setError("");
    setStatus("loading");
    setMessage("");
    window.setTimeout(() => {
      setInquiryStatus(activeInquiry.id, nextStatus, response.trim() || undefined, "vendor");
      setStatus("success");
      setMessage(nextStatus === "Confirmed" ? t("feeCreatedAfterConfirm", locale) : t("responseSaved", locale));
    }, 260);
  }

  return (
    <div className="page-stack">
      <div className="breadcrumbs">
        <Link href="/vendor/inquiries">{t("inquiries", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{inquiry.id}</span>
      </div>
      <section className="card inquiry-detail-card">
        <div className="card-title-row">
          <div>
            <p className="eyebrow">
              {t("inquiryDetail", locale)} · {vendor?.name}
            </p>
            <h1>{inquiry.customer}</h1>
          </div>
          <StatusBadge status={inquiry.status} locale={locale} />
        </div>
        <div className="detail-facts">
          <span>
            <CalendarDays size={15} aria-hidden="true" />
            {formatDate(inquiry.eventDate, locale)}
          </span>
          <span>
            <BriefcaseBusiness size={15} aria-hidden="true" />
            {localCategory(vendor?.category || "", locale)}
          </span>
        </div>
        <section className="response-box">
          <h2>{t("requestDetails", locale)}</h2>
          <p>{inquiry.detail}</p>
        </section>
        <FormState status={status} locale={locale} message={message}>
          <form
            className="response-form"
            onSubmit={(event) => {
              event.preventDefault();
              save("Responded");
            }}
            noValidate
          >
            <label className="label" htmlFor="vendor-response">
              {t("response", locale)} <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="vendor-response"
              className={`field textarea ${error ? "field-error" : ""}`}
              value={response}
              onChange={(event) => {
                setResponse(event.target.value);
                if (error) setError("");
              }}
              placeholder={t("responsePlaceholder", locale)}
              aria-invalid={!!error}
              aria-describedby={error ? "vendor-response-error" : undefined}
            />
            {error && (
              <p className="field-error-text" id="vendor-response-error">
                {error}
              </p>
            )}
            <div className="form-actions">
              <button className="btn btn-secondary" type="submit" disabled={status === "loading"}>
                {t("respond", locale)}
              </button>
              <button
                className="btn btn-primary"
                type="button"
                disabled={status === "loading"}
                onClick={() => save("Confirmed")}
              >
                {t("confirmInquiry", locale)}
              </button>
              <button
                className="btn btn-danger"
                type="button"
                disabled={status === "loading"}
                onClick={() => save("Declined")}
              >
                {t("declineInquiry", locale)}
              </button>
            </div>
            <p className="small-note">{t("feeTimingHint", locale)}</p>
          </form>
        </FormState>
      </section>
    </div>
  );
}
