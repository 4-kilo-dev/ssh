"use client";

import React, { useState } from "react";
import { Link, useRouter } from "@/lib/nav";
import { useSearchParams } from "next/navigation";
import { ArrowRight, CheckCircle2, ShieldAlert } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { vendorGallery, vendorImage } from "@/lib/images";
import { Heading, localCategory } from "./shared";

export function VendorProfile({ vendorId }: { vendorId: string }) {
  const {
    locale,
    vendors,
    customers,
    inquiries,
    savedVendors,
    toggleSaved,
    contactVendorAfterAcceptance,
  } = useDemo();
  const vendor = vendors.find((item) => item.id === vendorId && item.status === "Active");
  if (!vendor) {
    return (
      <section className="card">
        <h1>{t("pageNotFound", locale)}</h1>
        <Link className="btn btn-secondary" href="/vendors">
          {t("backToVendors", locale)}
        </Link>
      </section>
    );
  }
  const isSaved = savedVendors.includes(vendor.id);
  const accepted = inquiries.some(
    (item) =>
      item.vendorId === vendor.id &&
      item.customer === (customers.find((customer) => customer.id === "customer-1")?.name || "Hana Bekele") &&
      item.status === "Confirmed"
  );
  const showContact = !contactVendorAfterAcceptance || accepted;
  return (
    <div className="page-stack">
      <div className="breadcrumbs">
        <Link href="/vendors">{t("vendors", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{vendor.name}</span>
      </div>
      <div className="vendor-profile-hero card">
        <img src={vendorImage(vendor.category)} alt={`${vendor.name} portfolio sample`} />
        <div>
          <p className="eyebrow">{localCategory(vendor.category, locale)}</p>
          <h1>{vendor.name}</h1>
          <p>{vendor.description}</p>
          <div className="vendor-card-facts">
            <span>{vendor.area}, Addis Ababa</span>
            <span>
              {t("startingAt", locale)} <strong>{formatETB(vendor.startingPrice, locale)}</strong>
            </span>
          </div>
          <div className="hero-actions">
            <Link className="btn btn-primary" href={`/inquiries/new?vendor=${vendor.id}`}>
              {t("sendInquiry", locale)}
            </Link>
            <button
              className="btn btn-secondary"
              type="button"
              aria-pressed={isSaved}
              onClick={() => toggleSaved(vendor.id)}
            >
              {t(isSaved ? "removeSaved" : "saveVendor", locale)}
            </button>
          </div>
        </div>
      </div>
      <div className="vendor-profile-grid">
        <section className="card">
          <h2>{t("services", locale)}</h2>
          <div className="tag-list">
            {vendor.services.map((service) => (
              <span className="tag" key={service}>
                {service}
              </span>
            ))}
          </div>
          <h2 className="mt-6">{t("serviceAreasLabel", locale)}</h2>
          <p>{vendor.area} · Addis Ababa</p>
          <h2>{t("gallery", locale)}</h2>
          <div className="vendor-gallery">
            {vendorGallery(vendor.category).map((image, index) => (
              <img
                key={image}
                src={image}
                alt={`${vendor.name} portfolio example ${index + 1}`}
                loading="lazy"
              />
            ))}
          </div>
        </section>
        <aside className="card">
          <h2>{t("contactInfo", locale)}</h2>
          <p className="muted">
            {showContact ? vendor.contact || t("contactDemoValue", locale) : t("contactHiddenVendor", locale)}
          </p>
          <p className="small-note">
            <ShieldAlert size={14} aria-hidden="true" />
            {t("accessNotice", locale)}
          </p>
          <Link className="btn btn-primary full-width" href={`/inquiries/new?vendor=${vendor.id}`}>
            {t("sendInquiry", locale)}
          </Link>
        </aside>
      </div>
    </div>
  );
}

export function InquiryRequest() {
  const demo = useDemo();
  const { locale, createInquiry } = demo;
  const params = useSearchParams();
  const router = useRouter();
  const initialVendor = params.get("vendor") || "";
  const [selected, setSelected] = useState<string[]>(initialVendor ? [initialVendor] : []);
  const [customer, setCustomer] = useState(
    demo.customers.find((item) => item.id === "customer-1")?.name || "Hana Bekele"
  );
  const [eventDate, setEventDate] = useState("");
  const [detail, setDetail] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const vendors = demo.vendors.filter((vendor) => vendor.status === "Active");

  function toggle(vendorId: string) {
    setSelected((current) =>
      current.includes(vendorId) ? current.filter((id) => id !== vendorId) : [...current, vendorId]
    );
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!customer.trim()) next.customer = t("nameRequired", locale);
    if (!eventDate) next.date = t("dateRequired", locale);
    else if (eventDate < new Date().toISOString().slice(0, 10)) next.date = t("futureDate", locale);
    if (!selected.length) next.vendors = t("chooseVendorError", locale);
    if (!detail.trim()) next.detail = t("messageRequired", locale);
    setErrors(next);
    if (Object.keys(next).length) {
      setStatus("error");
      setMessage(t("fixFields", locale));
      return;
    }
    setStatus("loading");
    setMessage("");
    window.setTimeout(() => {
      selected.forEach((vendorId) =>
        createInquiry({ vendorId, customer: customer.trim(), eventDate, detail: detail.trim() })
      );
      setStatus("success");
      setMessage(t("inquirySuccess", locale));
      window.setTimeout(() => router.push(`/inquiries/sent?count=${selected.length}`), 240);
    }, 280);
  }

  return (
    <div className="page-stack narrow-form">
      <Heading title={t("inquiryRequest", locale)} description={t("inquiryHelp", locale)} />
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card" onSubmit={submit} noValidate>
          <div className="form-grid-2col">
            <div>
              <label className="label" htmlFor="inquiry-customer">
                {t("fullName", locale)} <span aria-hidden="true">*</span>
              </label>
              <input
                id="inquiry-customer"
                className={`field ${errors.customer ? "field-error" : ""}`}
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                aria-invalid={!!errors.customer}
                aria-describedby={errors.customer ? "inquiry-name-error" : undefined}
              />
              {errors.customer && (
                <p className="field-error-text" id="inquiry-name-error">
                  {errors.customer}
                </p>
              )}
            </div>
            <div>
              <label className="label" htmlFor="inquiry-date">
                {t("eventDateLabel", locale)} <span aria-hidden="true">*</span>
              </label>
              <input
                id="inquiry-date"
                className={`field ${errors.date ? "field-error" : ""}`}
                type="date"
                min={new Date().toISOString().slice(0, 10)}
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                aria-invalid={!!errors.date}
                aria-describedby={errors.date ? "inquiry-date-error" : undefined}
              />
              {errors.date && (
                <p className="field-error-text" id="inquiry-date-error">
                  {errors.date}
                </p>
              )}
            </div>
          </div>
          <fieldset className="vendor-choice-fieldset">
            <legend>
              {t("chooseVendors", locale)} <span aria-hidden="true">*</span>
            </legend>
            <p className="field-help">{t("chooseVendorsHelp", locale)}</p>
            <div className="checkbox-grid">
              {vendors.map((vendor) => (
                <label className="checkbox-card" key={vendor.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(vendor.id)}
                    onChange={() => toggle(vendor.id)}
                  />
                  <span>
                    <strong>{vendor.name}</strong>
                    <small>
                      {localCategory(vendor.category, locale)} · {vendor.area}
                    </small>
                  </span>
                </label>
              ))}
            </div>
            {errors.vendors && (
              <p className="field-error-text" role="alert">
                {errors.vendors}
              </p>
            )}
          </fieldset>
          <label className="label" htmlFor="inquiry-detail">
            {t("requestDetails", locale)} <span aria-hidden="true">*</span>
          </label>
          <textarea
            id="inquiry-detail"
            className={`field textarea ${errors.detail ? "field-error" : ""}`}
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            placeholder={t("inquiryPlaceholder", locale)}
            aria-invalid={!!errors.detail}
            aria-describedby={errors.detail ? "inquiry-detail-error" : undefined}
          />
          {errors.detail && (
            <p className="field-error-text" id="inquiry-detail-error">
              {errors.detail}
            </p>
          )}
          <div className="form-actions">
            <Link className="btn btn-secondary" href="/vendors">
              {t("cancel", locale)}
            </Link>
            <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
              {t("sendInquiry", locale)} <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
          <p className="small-note">{t("demoOnlyForm", locale)}</p>
        </form>
      </FormState>
    </div>
  );
}

export function InquirySent() {
  const { locale } = useDemo();
  const params = useSearchParams();
  const count = Number(params.get("count") || "1");
  return (
    <section className="card success-panel">
      <CheckCircle2 size={34} aria-hidden="true" />
      <p className="eyebrow">{t("formSuccess", locale)}</p>
      <h1>{t("inquirySentTitle", locale)}</h1>
      <p>
        {formatNumber(count, locale)} {t(count === 1 ? "vendor" : "vendors", locale)} ·{" "}
        {t("inquirySentText", locale)}
      </p>
      <div className="form-actions">
        <Link className="btn btn-primary" href="/my-inquiries">
          {t("myInquiries", locale)}
        </Link>
        <Link className="btn btn-secondary" href="/vendors">
          {t("backToVendors", locale)}
        </Link>
      </div>
    </section>
  );
}
