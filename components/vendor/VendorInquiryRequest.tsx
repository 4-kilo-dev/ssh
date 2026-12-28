"use client";

import "@/app/styles/vendor-directory.css";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Check, CheckCircle2, Search, ShieldCheck, X } from "lucide-react";
import { Link, useNavBase, useRouter } from "@/lib/nav";
import { ChatFaqChips, openPartnerFaqChat } from "@/components/ChatFaqChips";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { vendorImage } from "@/lib/images";
import { localCategory } from "./shared";

const FALLBACK_VENDOR_IMG = "/images/vendor-generic-1.svg";

interface InquiryVendor {
  id: string;
  name: string;
  category: string;
  area: string | null;
  priceRange: string | null;
  startingPriceEtb: number | null;
  media?: string[];
  verified: boolean;
}

export function InquiryRequest() {
  const { locale } = useDemo();
  const { account, status: sessionStatus } = useSession();
  const isWeb = useNavBase() === "";
  const params = useSearchParams();
  const router = useRouter();

  const initialVendor = params.get("vendor") || "";
  const initialDate = params.get("date") || "";
  const initialNote = params.get("note") || "";

  const [vendors, setVendors] = useState<InquiryVendor[]>([]);
  const [vendorsLoading, setVendorsLoading] = useState(true);
  const [vendorSearch, setVendorSearch] = useState("");
  const [selected, setSelected] = useState<string[]>(initialVendor ? [initialVendor] : []);
  const [vendorFaqs, setVendorFaqs] = useState<Array<{ id: string; question: string; answer: string }>>([]);
  const [faqSendingId, setFaqSendingId] = useState<string | null>(null);

  const [customer, setCustomer] = useState(account?.name || "");
  const [eventDate, setEventDate] = useState(initialDate);
  const [detail, setDetail] = useState(initialNote);
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const didInitCustomer = useRef(false);

  useEffect(() => {
    if (account?.name && !didInitCustomer.current) {
      didInitCustomer.current = true;
      setCustomer((prev) => prev || account.name);
    }
  }, [account?.name]);

  useEffect(() => {
    if (!isWeb || selected.length !== 1) {
      setVendorFaqs([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/vendors/${encodeURIComponent(selected[0])}/faqs`)
      .then((res) => (res.ok ? res.json() : { faqs: [] }))
      .then((data) => {
        if (!cancelled) {
          setVendorFaqs(Array.isArray(data.faqs) ? data.faqs : []);
        }
      })
      .catch(() => {
        if (!cancelled) setVendorFaqs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isWeb, selected]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/vendors?limit=100")
      .then((res) => (res.ok ? res.json() : { vendors: [] }))
      .then((data) => {
        if (!cancelled) {
          const loaded: InquiryVendor[] = Array.isArray(data.vendors) ? data.vendors : [];
          setVendors(loaded);
          // Ignore preselected ids (e.g. from the URL) that match no real vendor.
          setSelected((current) => current.filter((id) => loaded.some((v) => v.id === id)));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setVendorsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleVendors = useMemo(() => {
    const q = vendorSearch.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter((v) =>
      `${v.name} ${v.category} ${v.area || ""}`.toLowerCase().includes(q)
    );
  }, [vendors, vendorSearch]);

  const selectedVendorObjects = useMemo(
    () =>
      selected
        .map((id) => vendors.find((v) => v.id === id))
        .filter((v): v is InquiryVendor => Boolean(v)),
    [selected, vendors]
  );

  function toggle(vendorId: string) {
    setSelected((current) =>
      current.includes(vendorId) ? current.filter((id) => id !== vendorId) : [...current, vendorId]
    );
  }

  async function handleQuickFaq(faq: { id: string; question: string }) {
    if (selected.length !== 1 || faqSendingId) return;
    const targetVendorId = selected[0];
    if (sessionStatus !== "authenticated") {
      router.push(`/login?redirect=/inquiries/new?vendor=${encodeURIComponent(targetVendorId)}`);
      return;
    }

    setFaqSendingId(faq.id);
    setStatus("idle");
    setMessage("");
    try {
      const targetHref = await openPartnerFaqChat({
        partnerType: "vendor",
        partnerId: targetVendorId,
        faq,
        eventDate: eventDate || null,
      });
      router.push(targetHref);
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Unable to send inquiry");
    } finally {
      setFaqSendingId(null);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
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
    try {
      const responses = await Promise.all(
        selected.map((vendorId) =>
          fetch("/api/vendor-inquiries", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              vendorId,
              eventDate,
              detail: detail.trim(),
            }),
          })
        )
      );

      for (const res of responses) {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(
            res.status >= 500
              ? "Unable to send inquiry right now. Please try again."
              : data.error || "Unable to send inquiry"
          );
        }
      }

      setStatus("success");
      setMessage(t("inquirySuccess", locale));
      router.push(`/inquiries/sent?count=${selected.length}`);
    } catch (err) {
      setStatus("error");
      setMessage(
        err instanceof TypeError
          ? "Unable to connect. Check your internet connection and try again."
          : err instanceof Error
            ? err.message
            : "Unable to send inquiry"
      );
    }
  }

  return (
    <div className="vinq-page">
      <div className="vd-breadcrumbs">
        <Link href="/vendors">{t("vendors", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{t("inquiryRequest", locale)}</span>
      </div>

      <header className="vdir-head">
        <div className="vdir-head-copy">
          <h1>{t("inquiryRequest", locale)}</h1>
          <p>{t("inquiryHelp", locale)}</p>
        </div>
      </header>

      <FormState status={status} locale={locale} message={message}>
        <form className="vinq-layout" onSubmit={submit} noValidate>
          <div className="vinq-form-card">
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

            <fieldset className="vinq-fieldset">
              <legend>
                {t("chooseVendors", locale)} <span aria-hidden="true">*</span>
              </legend>
              <p className="field-help">{t("chooseVendorsHelp", locale)}</p>

              <div className="vinq-vendor-search">
                <Search size={15} aria-hidden="true" />
                <input
                  type="text"
                  value={vendorSearch}
                  onChange={(e) => setVendorSearch(e.target.value)}
                  placeholder="Filter vendors by name, category, or area…"
                  aria-label="Filter vendors"
                />
              </div>

              {vendorsLoading ? (
                <p className="muted">Loading vendors…</p>
              ) : visibleVendors.length === 0 ? (
                <p className="muted">No matching vendors found.</p>
              ) : (
                <div className="vinq-vendor-grid">
                  {visibleVendors.map((vendor) => {
                    const isChecked = selected.includes(vendor.id);
                    const thumb = vendor.media?.[0] || vendorImage(vendor.category);
                    const priceText =
                      vendor.startingPriceEtb && vendor.startingPriceEtb > 0
                        ? formatETB(vendor.startingPriceEtb, locale)
                        : vendor.priceRange || "Quote";
                    return (
                      <label
                        key={vendor.id}
                        className={`vinq-vendor-option ${isChecked ? "is-selected" : ""}`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggle(vendor.id)}
                        />
                        <img
                          className="vinq-vendor-thumb"
                          src={thumb}
                          alt={vendor.name}
                          onError={(e) => {
                            if (!e.currentTarget.src.endsWith(FALLBACK_VENDOR_IMG)) {
                              e.currentTarget.src = FALLBACK_VENDOR_IMG;
                            }
                          }}
                        />
                        <span className="vinq-vendor-copy">
                          <strong>
                            {vendor.name}
                            {vendor.verified ? (
                              <>
                                {" "}
                                <ShieldCheck
                                  size={12}
                                  aria-hidden="true"
                                  style={{ verticalAlign: "-1px", color: "var(--teal)" }}
                                />
                              </>
                            ) : null}
                          </strong>
                          <small>
                            {localCategory(vendor.category, locale)} · {vendor.area || "Addis Ababa"} · {priceText}
                          </small>
                        </span>
                        <span className="vinq-vendor-check" aria-hidden="true">
                          {isChecked && <Check size={13} />}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              {errors.vendors && (
                <p className="field-error-text" role="alert">
                  {errors.vendors}
                </p>
              )}
            </fieldset>

            {isWeb && selected.length === 1 && vendorFaqs.length > 0 && (
              <ChatFaqChips
                faqs={vendorFaqs}
                label="Quick Questions — tap for an instant reply in chat"
                disabled={Boolean(faqSendingId) || status === "loading"}
                loadingId={faqSendingId}
                onSelect={handleQuickFaq}
              />
            )}

            <div>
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
            </div>

            <div className="form-actions">
              <Link className="btn btn-secondary" href="/vendors">
                {t("cancel", locale)}
              </Link>
              <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
                {t("sendInquiry", locale)} <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </div>

          <aside className="vinq-summary" aria-label="Quote request summary">
            <h2>Request summary</h2>
            <div className="vinq-summary-meta">
              <div className="vinq-summary-row">
                <span>Selected vendors</span>
                <strong>{formatNumber(selected.length, locale)}</strong>
              </div>
              <div className="vinq-summary-row">
                <span>Event date</span>
                <strong>{eventDate || "Not chosen"}</strong>
              </div>
            </div>

            {selectedVendorObjects.length > 0 ? (
              <div className="vinq-selected-list">
                {selectedVendorObjects.map((vendor) => (
                  <div className="vinq-selected-chip" key={vendor.id}>
                    <div className="vinq-selected-chip-copy">
                      <strong>{vendor.name}</strong>
                      <span>
                        {localCategory(vendor.category, locale)} · {vendor.area || "Addis Ababa"}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="vinq-selected-remove"
                      aria-label={`Remove ${vendor.name}`}
                      onClick={() => toggle(vendor.id)}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted" style={{ margin: 0, fontSize: "13px" }}>
                Select one or more vendors to receive custom quotes.
              </p>
            )}

            <p className="vinq-reassurance">
              Free quotes · Direct chat in My Inquiries · No payment required to inquire.
            </p>
          </aside>
        </form>
      </FormState>
    </div>
  );
}

export function InquirySent() {
  const { locale } = useDemo();
  const params = useSearchParams();
  const rawCount = Number(params.get("count"));
  const count = Number.isInteger(rawCount) && rawCount > 0 ? rawCount : 1;

  return (
    <section className="vinq-sent-card">
      <div className="vinq-sent-icon" aria-hidden="true">
        <CheckCircle2 size={30} />
      </div>
      <p className="eyebrow">{t("inquirySentTitle", locale)}</p>
      <h1>{t("inquirySentTitle", locale)}</h1>
      <p>
        {formatNumber(count, locale)} {t(count === 1 ? "vendor" : "vendors", locale)} ·{" "}
        {t("inquirySentText", locale)}
      </p>
      <div className="vinq-sent-actions">
        <Link className="btn btn-primary" href="/my-inquiries">
          {t("myInquiries", locale)}
        </Link>
        <Link className="btn btn-secondary" href="/vendors">
          Browse more vendors
        </Link>
      </div>
    </section>
  );
}
