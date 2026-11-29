"use client";

import React, { useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import { BriefcaseBusiness, CalendarDays } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, ListState, type FormStatus } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { Heading, localCategory } from "./shared";

interface ServerVendorInquiry {
  id: string;
  vendorId: string;
  vendorName: string;
  vendorCategory: string;
  customerName: string;
  customerPhone: string | null;
  eventDate: string | null;
  detail: string;
  status: "new" | "responded" | "confirmed" | "declined";
  response: string | null;
  createdAt: string;
}

function toDisplayStatus(status: ServerVendorInquiry["status"]): "New" | "Responded" | "Confirmed" | "Declined" {
  switch (status) {
    case "responded":
      return "Responded";
    case "confirmed":
      return "Confirmed";
    case "declined":
      return "Declined";
    default:
      return "New";
  }
}

export function VendorInquiries() {
  const { locale } = useDemo();
  const [loading, setLoading] = useState(true);
  const [inquiries, setInquiries] = useState<ServerVendorInquiry[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/vendor-inquiries")
      .then((res) => (res.ok ? res.json() : { inquiries: [] }))
      .then((data) => {
        if (!cancelled) {
          setInquiries(Array.isArray(data.inquiries) ? data.inquiries : []);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = inquiries.filter(
    (item) =>
      (!statusFilter || item.status === statusFilter) &&
      `${item.customerName} ${item.detail} ${item.eventDate || ""}`
        .toLowerCase()
        .includes(query.toLowerCase())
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
          {(["new", "responded", "confirmed", "declined"] as const).map((value) => (
            <option key={value} value={value}>
              {t(value, locale)}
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

function VendorInquiryRow({ inquiry }: { inquiry: ServerVendorInquiry }) {
  const { locale } = useDemo();
  const dateStr = inquiry.eventDate || inquiry.createdAt.slice(0, 10);
  return (
    <article className="card inquiry-row">
      <div>
        <p className="eyebrow">{formatDate(dateStr, locale)}</p>
        <h2>{inquiry.customerName}</h2>
        <p className="muted line-clamp-2">{inquiry.detail}</p>
      </div>
      <div className="inquiry-row-side">
        <StatusBadge status={toDisplayStatus(inquiry.status)} locale={locale} />
        <Link className="btn btn-secondary" href={`/vendor/inquiries/${inquiry.id}`}>
          {t("viewDetails", locale)}
        </Link>
      </div>
    </article>
  );
}

export function VendorInquiryDetail({ inquiryId }: { inquiryId: string }) {
  const { locale } = useDemo();
  const [loading, setLoading] = useState(true);
  const [inquiry, setInquiry] = useState<ServerVendorInquiry | null>(null);
  const [response, setResponse] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/vendor-inquiries/${encodeURIComponent(inquiryId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.inquiry) {
          setInquiry(data.inquiry);
          setResponse(data.inquiry.response || "");
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [inquiryId]);

  if (loading) {
    return (
      <section className="card" style={{ padding: "32px", textAlign: "center" }}>
        <p className="muted">Loading inquiry...</p>
      </section>
    );
  }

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

  async function save(nextStatus: "responded" | "confirmed" | "declined") {
    if (!inquiry) return;
    if (nextStatus !== "declined" && !response.trim()) {
      setStatus("error");
      setError(t("responseRequired", locale));
      setMessage(t("fixFields", locale));
      return;
    }
    setError("");
    setStatus("loading");
    setMessage("");
    try {
      const res = await fetch(`/api/vendor-inquiries/${encodeURIComponent(inquiry.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          response: response.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to update inquiry");
      setInquiry(data.inquiry);
      setStatus("success");
      setMessage(nextStatus === "confirmed" ? "Inquiry confirmed." : t("responseSaved", locale));
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Unable to update inquiry");
    }
  }

  const dateStr = inquiry.eventDate || inquiry.createdAt.slice(0, 10);

  return (
    <div className="page-stack">
      <div className="breadcrumbs">
        <Link href="/vendor/inquiries">{t("inquiries", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{inquiry.customerName}</span>
      </div>
      <section className="card inquiry-detail-card">
        <div className="card-title-row">
          <div>
            <p className="eyebrow">
              {t("inquiryDetail", locale)} · {inquiry.vendorName}
            </p>
            <h1>{inquiry.customerName}</h1>
            {inquiry.customerPhone && <p className="muted">{inquiry.customerPhone}</p>}
          </div>
          <StatusBadge status={toDisplayStatus(inquiry.status)} locale={locale} />
        </div>
        <div className="detail-facts">
          <span>
            <CalendarDays size={15} aria-hidden="true" />
            {formatDate(dateStr, locale)}
          </span>
          <span>
            <BriefcaseBusiness size={15} aria-hidden="true" />
            {localCategory(inquiry.vendorCategory, locale)}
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
              save("responded");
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
                onClick={() => save("confirmed")}
              >
                {t("confirmInquiry", locale)}
              </button>
              <button
                className="btn btn-danger"
                type="button"
                disabled={status === "loading"}
                onClick={() => save("declined")}
              >
                {t("declineInquiry", locale)}
              </button>
            </div>
          </form>
        </FormState>
      </section>
    </div>
  );
}
