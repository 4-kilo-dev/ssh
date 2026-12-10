"use client";

import React, { useEffect, useState } from "react";
import { Link, useNavBase, useRouter } from "@/lib/nav";
import { useSearchParams } from "next/navigation";
import { ArrowRight, CheckCircle2, Mail, MapPin, Phone, ShieldCheck } from "lucide-react";
import { ChatFaqChips, openPartnerFaqChat } from "@/components/ChatFaqChips";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { vendorGallery, vendorImage } from "@/lib/images";
import { Heading, localCategory } from "./shared";

interface ServerVendor {
  id: string;
  ownerId: string;
  name: string;
  category: string;
  description: string | null;
  priceRange: string | null;
  startingPriceEtb: number | null;
  phone: string | null;
  email: string | null;
  area: string | null;
  services?: string[];
  media?: string[];
  videos?: string[];
  verified: boolean;
  boostStatus: "standard" | "boosted";
}

export function VendorProfile({ vendorId }: { vendorId: string }) {
  const { locale, savedVendors, toggleSaved } = useDemo();
  const { status: sessionStatus } = useSession();
  const isWeb = useNavBase() === "";
  const router = useRouter();
  const [vendor, setVendor] = useState<ServerVendor | null>(null);
  const [faqs, setFaqs] = useState<Array<{ id: string; question: string; answer: string }>>([]);
  const [faqSendingId, setFaqSendingId] = useState<string | null>(null);
  const [faqError, setFaqError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setFaqs([]);
    fetch(`/api/vendors/${encodeURIComponent(vendorId)}`)
      .then(async (res) => {
        if (!res.ok) {
          if (!cancelled) setNotFound(true);
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (!cancelled && data?.vendor) {
          setVendor(data.vendor);
          setFaqs(Array.isArray(data.faqs) ? data.faqs : []);
        } else if (!cancelled && !data?.vendor) {
          setNotFound(true);
        }
      })
      .catch(() => {
        if (!cancelled) setNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [vendorId]);

  if (loading) {
    return (
      <section className="card" style={{ padding: "32px", textAlign: "center" }}>
        <p className="muted">Loading vendor profile...</p>
      </section>
    );
  }

  if (notFound || !vendor) {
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
  const services =
    Array.isArray(vendor.services) && vendor.services.length > 0
      ? vendor.services
      : [vendor.category];
  const gallery =
    Array.isArray(vendor.media) && vendor.media.length > 0
      ? vendor.media
      : vendorGallery(vendor.category);
  const heroImage = gallery[0] || vendorImage(vendor.category);
  const startingPriceText =
    vendor.startingPriceEtb && vendor.startingPriceEtb > 0
      ? formatETB(vendor.startingPriceEtb, locale)
      : vendor.priceRange || "Price on request";

  async function handleVendorFaqTap(faq: { id: string; question: string }) {
    if (!vendor || faqSendingId) return;
    if (sessionStatus !== "authenticated") {
      router.push(`/login?redirect=/vendors/${vendor.id}`);
      return;
    }

    setFaqSendingId(faq.id);
    setFaqError(null);
    try {
      const targetHref = await openPartnerFaqChat({
        partnerType: "vendor",
        partnerId: vendor.id,
        faq,
      });
      router.push(targetHref);
    } catch (err) {
      setFaqError(err instanceof Error ? err.message : "Unable to start chat");
    } finally {
      setFaqSendingId(null);
    }
  }

  return (
    <div className="page-stack">
      <div className="breadcrumbs">
        <Link href="/vendors">{t("vendors", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{vendor.name}</span>
      </div>
      <div className="vendor-profile-hero card">
        <img
          src={heroImage}
          alt={`${vendor.name} — ${localCategory(vendor.category, locale)}`}
          onError={(event) => {
            event.currentTarget.src = "/images/vendor-generic-1.svg";
          }}
        />
        <div>
          <p className="eyebrow">
            {localCategory(vendor.category, locale)}
            {vendor.verified && (
              <span style={{ marginLeft: "8px", color: "#059669", display: "inline-flex", alignItems: "center", gap: "3px" }}>
                <ShieldCheck size={13} aria-hidden="true" /> Verified
              </span>
            )}
          </p>
          <h1>{vendor.name}</h1>
          <p>{vendor.description || "Event service provider in Addis Ababa."}</p>
          <div className="vendor-card-facts">
            <span>
              <MapPin size={14} aria-hidden="true" /> {vendor.area || "Addis Ababa"}
            </span>
            <span>
              {t("startingAt", locale)} <strong>{startingPriceText}</strong>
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
            {services.map((service) => (
              <span className="tag" key={service}>
                {service}
              </span>
            ))}
          </div>
          <h2 className="mt-6">{t("serviceAreasLabel", locale)}</h2>
          <p>{vendor.area || "Addis Ababa"} · Addis Ababa</p>
          <h2>{t("gallery", locale)}</h2>
          <div className="vendor-gallery">
            {gallery.map((image, index) => (
              <img
                key={`${image}-${index}`}
                src={image}
                alt={`${vendor.name} photo ${index + 1}`}
                loading="lazy"
                onError={(event) => {
                  event.currentTarget.src = "/images/vendor-generic-1.svg";
                }}
              />
            ))}
          </div>
          {Array.isArray(vendor.videos) && vendor.videos.length > 0 && (
            <>
              <h2 className="mt-6">{t("videoLink", locale)}</h2>
              <ul>
                {vendor.videos.map((video, index) => (
                  <li key={`${video}-${index}`}>
                    <a href={video} target="_blank" rel="noreferrer">
                      {t("videoLink", locale)} {formatNumber(index + 1, locale)}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        <aside className="card">
          <h2>{t("contactInfo", locale)}</h2>
          {vendor.phone || vendor.email ? (
            <div style={{ display: "grid", gap: "8px", marginBottom: "14px" }}>
              {vendor.phone && (
                <p style={{ display: "flex", alignItems: "center", gap: "6px", margin: 0 }}>
                  <Phone size={15} aria-hidden="true" />
                  <span>{vendor.phone}</span>
                </p>
              )}
              {vendor.email && (
                <p style={{ display: "flex", alignItems: "center", gap: "6px", margin: 0 }}>
                  <Mail size={15} aria-hidden="true" />
                  <span>{vendor.email}</span>
                </p>
              )}
            </div>
          ) : (
            <p className="muted">
              Direct contact unlocks automatically after payment confirmation. Message {vendor.name} on Yabota to
              discuss scope, dates, and pricing, or proceed to payment once agreed.
            </p>
          )}
          {isWeb && faqs.length > 0 && (
            <div
              style={{
                borderTop: "1px solid var(--line)",
                paddingTop: "12px",
                marginTop: "12px",
                marginBottom: "14px",
                display: "grid",
                gap: "8px",
              }}
            >
              {faqError && (
                <div className="error-message" style={{ fontSize: "12px", padding: "8px 10px" }}>
                  {faqError}
                </div>
              )}
              <ChatFaqChips
                faqs={faqs}
                label="Common Questions — tap for an instant reply in chat"
                disabled={Boolean(faqSendingId)}
                loadingId={faqSendingId}
                onSelect={handleVendorFaqTap}
              />
            </div>
          )}
          <div style={{ display: "grid", gap: "8px" }}>
            <Link className="btn btn-primary full-width" href={`/inquiries/new?vendor=${vendor.id}`}>
              {t("sendInquiry", locale)}
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}

export function InquiryRequest() {
  const { locale } = useDemo();
  const { account, status: sessionStatus } = useSession();
  const isWeb = useNavBase() === "";
  const params = useSearchParams();
  const router = useRouter();
  const initialVendor = params.get("vendor") || "";
  const [vendors, setVendors] = useState<ServerVendor[]>([]);
  const [vendorsLoading, setVendorsLoading] = useState(true);
  const [selected, setSelected] = useState<string[]>(initialVendor ? [initialVendor] : []);
  const [vendorFaqs, setVendorFaqs] = useState<Array<{ id: string; question: string; answer: string }>>([]);
  const [faqSendingId, setFaqSendingId] = useState<string | null>(null);
  const [customer, setCustomer] = useState(account?.name || "");
  const [eventDate, setEventDate] = useState("");
  const [detail, setDetail] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (account?.name && !customer) {
      setCustomer(account.name);
    }
  }, [account?.name, customer]);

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
          setVendors(Array.isArray(data.vendors) ? data.vendors : []);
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
            {vendorsLoading ? (
              <p className="muted">Loading vendors...</p>
            ) : vendors.length === 0 ? (
              <p className="muted">No active vendors available right now.</p>
            ) : (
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
                        {localCategory(vendor.category, locale)} · {vendor.area || "Addis Ababa"}
                      </small>
                    </span>
                  </label>
                ))}
              </div>
            )}
            {errors.vendors && (
              <p className="field-error-text" role="alert">
                {errors.vendors}
              </p>
            )}
          </fieldset>
          {isWeb && selected.length === 1 && vendorFaqs.length > 0 && (
            <div style={{ marginBottom: "12px" }}>
              <ChatFaqChips
                faqs={vendorFaqs}
                label="Quick Questions — tap for an instant reply in chat"
                disabled={Boolean(faqSendingId) || status === "loading"}
                loadingId={faqSendingId}
                onSelect={handleQuickFaq}
              />
            </div>
          )}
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
      <p className="eyebrow">{t("inquirySentTitle", locale)}</p>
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
