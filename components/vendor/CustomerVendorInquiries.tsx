"use client";

import React, { useState } from "react";
import { Link } from "@/lib/nav";
import { ArrowLeft, CalendarDays } from "lucide-react";
import type { Inquiry } from "@/lib/mock-data";
import { useDemo } from "@/lib/store";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { ListState } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { Heading, localCategory, useListLoading } from "./shared";

export function CustomerInquiries() {
  const demo = useDemo();
  const { locale, inquiries, vendors } = demo;
  const customerName = demo.customers.find((item) => item.id === "customer-1")?.name || "Hana Bekele";
  const loading = useListLoading();
  const [query, setQuery] = useState("");
  const mine = inquiries.filter((item) => item.customer === customerName);
  const filtered = mine.filter((item) => {
    const vendor = vendors.find((v) => v.id === item.vendorId);
    return `${vendor?.name || ""} ${item.detail} ${item.status}`.toLowerCase().includes(query.toLowerCase());
  });
  return (
    <div className="page-stack">
      <Heading title={t("myInquiries", locale)} description={t("inquiryListHelp", locale)} />
      <label className="label" htmlFor="my-inquiry-search">
        {t("search", locale)}
      </label>
      <input
        id="my-inquiry-search"
        className="field"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("searchInquiriesPlaceholder", locale)}
      />
      <ListState locale={locale} items={filtered.length} loading={loading} noResults={Boolean(query)} emptyKey="noInquiries">
        <div className="stacked-list">
          {filtered.map((inquiry) => (
            <CustomerInquiryRow inquiry={inquiry} key={inquiry.id} />
          ))}
        </div>
      </ListState>
    </div>
  );
}

function CustomerInquiryRow({ inquiry }: { inquiry: Inquiry }) {
  const { locale, vendors } = useDemo();
  const vendor = vendors.find((v) => v.id === inquiry.vendorId);
  return (
    <article className="card inquiry-row">
      <div>
        <p className="eyebrow">{localCategory(vendor?.category || "", locale)}</p>
        <h2>{vendor?.name || t("vendor", locale)}</h2>
        <p className="muted line-clamp-2">{inquiry.detail}</p>
        <p className="small-note">
          <CalendarDays size={14} aria-hidden="true" />
          {formatDate(inquiry.eventDate, locale)}
        </p>
      </div>
      <div className="inquiry-row-side">
        <StatusBadge status={inquiry.status} locale={locale} />
        <Link className="btn btn-secondary" href={`/my-inquiries/${inquiry.id}`}>
          {t("viewDetails", locale)}
        </Link>
      </div>
    </article>
  );
}

export function CustomerInquiryDetail({ inquiryId }: { inquiryId: string }) {
  const demo = useDemo();
  const { locale, inquiries, vendors } = demo;
  const customerName = demo.customers.find((item) => item.id === "customer-1")?.name || "Hana Bekele";
  const inquiry = inquiries.find((item) => item.id === inquiryId && item.customer === customerName);
  if (!inquiry) {
    return (
      <section className="card">
        <h1>{t("inquiryNotFound", locale)}</h1>
        <Link className="btn btn-secondary" href="/my-inquiries">
          {t("myInquiries", locale)}
        </Link>
      </section>
    );
  }
  const vendor = vendors.find((v) => v.id === inquiry.vendorId);
  return (
    <div className="page-stack">
      <div className="breadcrumbs">
        <Link href="/my-inquiries">{t("myInquiries", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{inquiry.id}</span>
      </div>
      <section className="card inquiry-detail-card">
        <div className="card-title-row">
          <div>
            <p className="eyebrow">{t("inquiryDetail", locale)}</p>
            <h1>{vendor?.name}</h1>
          </div>
          <StatusBadge status={inquiry.status} locale={locale} />
        </div>
        <p>{inquiry.detail}</p>
        <p>
          <CalendarDays size={15} aria-hidden="true" />
          {t("eventDateLabel", locale)} · {formatDate(inquiry.eventDate, locale)}
        </p>
        <section className="response-box">
          <h2>{t("vendorResponse", locale)}</h2>
          {inquiry.response ? (
            <p>{inquiry.response}</p>
          ) : (
            <p className="muted">{t("noResponseYet", locale)}</p>
          )}
        </section>
        <Link className="btn btn-secondary" href="/my-inquiries">
          <ArrowLeft size={15} aria-hidden="true" />
          {t("back", locale)}
        </Link>
      </section>
    </div>
  );
}
