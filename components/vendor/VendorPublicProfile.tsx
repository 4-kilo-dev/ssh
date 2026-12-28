"use client";

import "@/app/styles/venue-detail-airbnb.css";
import "@/app/styles/vendor-directory.css";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Cake,
  Camera,
  Check,
  ExternalLink,
  FileText,
  Flower2,
  Heart,
  Mail,
  MapPin,
  MessageSquare,
  Music,
  Phone,
  PlayCircle,
  Share,
  ShieldCheck,
  Shirt,
  Sparkles,
  Utensils,
  Video,
} from "lucide-react";
import { Link, useNavBase, useRouter } from "@/lib/nav";
import { ChatFaqChips, openPartnerFaqChat } from "@/components/ChatFaqChips";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { VenueGalleryModal, type GallerySection } from "@/components/core/VenueGalleryModal";
import { ListingPhotoMosaic } from "@/components/core/listing/ListingPhotoMosaic";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { vendorGallery } from "@/lib/images";
import { localCategory } from "./shared";

export { InquiryRequest, InquirySent } from "./VendorInquiryRequest";

const FALLBACK_VENDOR_IMG = "/images/vendor-generic-1.svg";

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

function serviceIcon(serviceName: string, fallbackCategory: string) {
  const low = `${serviceName} ${fallbackCategory}`.toLowerCase();
  if (low.includes("video") || low.includes("film") || low.includes("cinema")) {
    return <Video size={18} aria-hidden="true" />;
  }
  if (low.includes("photo") || low.includes("portrait") || low.includes("album")) {
    return <Camera size={18} aria-hidden="true" />;
  }
  if (low.includes("music") || low.includes("sound") || low.includes("dj") || low.includes("audio")) {
    return <Music size={18} aria-hidden="true" />;
  }
  if (low.includes("cater") || low.includes("buffet") || low.includes("food") || low.includes("dinner")) {
    return <Utensils size={18} aria-hidden="true" />;
  }
  if (low.includes("cake") || low.includes("pastry") || low.includes("dessert")) {
    return <Cake size={18} aria-hidden="true" />;
  }
  if (low.includes("flower") || low.includes("floral") || low.includes("bouquet")) {
    return <Flower2 size={18} aria-hidden="true" />;
  }
  if (low.includes("attire") || low.includes("dress") || low.includes("habesha") || low.includes("suit")) {
    return <Shirt size={18} aria-hidden="true" />;
  }
  if (low.includes("decor") || low.includes("stage") || low.includes("light")) {
    return <Sparkles size={18} aria-hidden="true" />;
  }
  return <Check size={18} aria-hidden="true" />;
}

function videoHostLabel(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return "External video";
  }
}

export function VendorProfile({ vendorId }: { vendorId: string }) {
  const { locale, vendors, savedVendors, toggleSaved } = useDemo();
  const { status: sessionStatus } = useSession();
  const isWeb = useNavBase() === "";
  const router = useRouter();

  const [vendor, setVendor] = useState<ServerVendor | null>(null);
  const [faqs, setFaqs] = useState<Array<{ id: string; question: string; answer: string }>>([]);
  const [faqSendingId, setFaqSendingId] = useState<string | null>(null);
  const [faqError, setFaqError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryInitialUrl, setGalleryInitialUrl] = useState<string | null>(null);
  const [showFullDesc, setShowFullDesc] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showStickyNav, setShowStickyNav] = useState(false);

  const [quoteDate, setQuoteDate] = useState("");
  const [quoteService, setQuoteService] = useState("");
  const [quoteBrief, setQuoteBrief] = useState("");

  const [msgDate, setMsgDate] = useState("");
  const [msgBody, setMsgBody] = useState("");
  const [msgSending, setMsgSending] = useState(false);
  const [msgFeedback, setMsgFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  const mosaicRef = useRef<HTMLDivElement | null>(null);
  const todayKey = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    const el = mosaicRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => setShowStickyNav(!entry.isIntersecting),
      { threshold: 0.05 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [vendor?.id]);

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

  const relatedVendors = useMemo(() => {
    if (!vendor) return [];
    const others = vendors.filter(
      (item) =>
        item.id !== vendor.id &&
        (!item.status || item.status === "Active" || item.status.toLowerCase() === "active")
    );
    const sameCat = others.filter((item) => item.category === vendor.category);
    const rest = others.filter((item) => item.category !== vendor.category);
    return [...sameCat, ...rest].slice(0, 3);
  }, [vendor, vendors]);

  if (loading) {
    return <LoadingSkeleton label="Loading vendor profile…" rows={6} />;
  }

  if (notFound || !vendor) {
    return (
      <div className="vd-page">
        <section className="card vprof-not-found">
          <h1>{t("pageNotFound", locale)}</h1>
          <p className="muted">This vendor profile could not be found.</p>
          <Link className="btn btn-secondary" href="/vendors">
            {t("backToVendors", locale)}
          </Link>
        </section>
      </div>
    );
  }

  const isSaved = savedVendors.includes(vendor.id);
  const isBoosted = vendor.boostStatus === "boosted";
  const areaLabel = vendor.area?.trim() || "Addis Ababa";
  const categoryName = localCategory(vendor.category, locale);
  const services =
    Array.isArray(vendor.services) && vendor.services.filter(Boolean).length > 0
      ? vendor.services.filter(Boolean)
      : [vendor.category];

  const rawGallery =
    Array.isArray(vendor.media) && vendor.media.filter(Boolean).length > 0
      ? vendor.media.filter(Boolean)
      : vendorGallery(vendor.category);

  const uniqueGallery: string[] = [];
  const seenUrls = new Set<string>();
  for (const url of rawGallery) {
    if (url && !seenUrls.has(url)) {
      seenUrls.add(url);
      uniqueGallery.push(url);
    }
  }
  const mosaicUrls = uniqueGallery.slice(0, 5);
  const gallerySections: GallerySection[] = [
    {
      id: "vendor-portfolio",
      title: vendor.name,
      subtitle: `${categoryName} · ${areaLabel}`,
      photos: uniqueGallery,
    },
  ];

  const videos = Array.isArray(vendor.videos) ? vendor.videos.filter(Boolean) : [];
  const hasStartingPrice = Boolean(vendor.startingPriceEtb && vendor.startingPriceEtb > 0);
  const startingPriceText = hasStartingPrice
    ? formatETB(vendor.startingPriceEtb!, locale)
    : vendor.priceRange || "Price on request";
  const showPriceRangeSub = Boolean(hasStartingPrice && vendor.priceRange);

  const descriptionText = vendor.description?.trim() || "";
  const descIsLong = descriptionText.length > 260;
  const shownDescription =
    descIsLong && !showFullDesc ? `${descriptionText.slice(0, 260).trim()}…` : descriptionText;

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      setCopiedLink(false);
    }
  };

  const navigateToQuote = () => {
    const params = new URLSearchParams();
    params.set("vendor", vendor.id);
    if (quoteDate) params.set("date", quoteDate);
    const noteParts = [
      quoteService ? `Service focus: ${quoteService}` : "",
      quoteBrief.trim(),
    ].filter(Boolean);
    if (noteParts.length > 0) params.set("note", noteParts.join("\n"));
    router.push(`/inquiries/new?${params.toString()}`);
  };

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

  async function handleDirectMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!vendor || !msgBody.trim()) return;
    setMsgSending(true);
    setMsgFeedback(null);
    try {
      const res = await fetch("/api/vendor-inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vendorId: vendor.id,
          eventDate: msgDate || quoteDate || todayKey,
          detail: msgBody.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to send message");
      setMsgBody("");
      setMsgDate("");
      setMsgFeedback({
        type: "success",
        text: "Message sent! View replies in My Inquiries.",
      });
    } catch (err) {
      setMsgFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Unable to send message",
      });
    } finally {
      setMsgSending(false);
    }
  }

  return (
    <div className="vd-page">
      {showStickyNav && isWeb && (
        <nav className="vd-sticky-nav" aria-label="Vendor profile sections">
          <div className="vd-sticky-inner">
            <div className="vd-sticky-links">
              <a href="#photos">Photos</a>
              {descriptionText && <a href="#about">About</a>}
              <a href="#services">Services</a>
              {videos.length > 0 && <a href="#portfolio">Portfolio</a>}
              <a href="#area">Service area</a>
              <a href="#vendor-inquiry-box">Message</a>
            </div>
            <div className="vd-sticky-cta">
              <div className="vd-sticky-price">
                <strong>{startingPriceText}</strong>
                <span>{hasStartingPrice ? "starting" : "custom quote"}</span>
              </div>
              <button
                type="button"
                className="btn btn-primary vprof-sticky-btn"
                onClick={navigateToQuote}
              >
                Request Quote
              </button>
            </div>
          </div>
        </nav>
      )}

      <div className="vd-breadcrumbs">
        <Link href="/vendors">{t("vendors", locale)}</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/vendors?category=${encodeURIComponent(vendor.category)}`}>
          {categoryName}
        </Link>
        <span aria-hidden="true">/</span>
        <span>{vendor.name}</span>
      </div>

      <header className="vd-title-row">
        <h1>{vendor.name}</h1>
        <div className="vd-title-actions">
          <button type="button" className="vd-ghost-btn" onClick={handleShare}>
            {copiedLink ? <Check size={15} aria-hidden="true" /> : <Share size={15} aria-hidden="true" />}
            {copiedLink ? "Copied" : "Share"}
          </button>
          <button
            type="button"
            className={`vd-ghost-btn ${isSaved ? "is-saved" : ""}`}
            onClick={() => toggleSaved(vendor.id)}
          >
            <Heart size={15} aria-hidden="true" />
            {isSaved ? "Saved" : "Save"}
          </button>
        </div>
      </header>

      <ListingPhotoMosaic
        mosaicRef={mosaicRef}
        photos={mosaicUrls}
        title={vendor.name}
        totalPhotoCount={uniqueGallery.length}
        fallbackSrc={FALLBACK_VENDOR_IMG}
        onOpenPhoto={(url) => {
          setGalleryInitialUrl(url);
          setGalleryOpen(true);
        }}
      />

      <div className="vd-main-grid">
        <div className="vd-editorial">
          <section className="vd-section">
            <div className="vd-lead-meta">
              <h2>
                {categoryName} in {areaLabel}, Addis Ababa
              </h2>
              <p className="vd-lead-specs">
                {formatNumber(services.length, locale)} service{services.length === 1 ? "" : "s"} ·{" "}
                {formatNumber(uniqueGallery.length, locale)} photo{uniqueGallery.length === 1 ? "" : "s"}
                {vendor.verified ? " · Verified partner" : ""}
              </p>
              <div className="vd-lead-chips">
                {isBoosted && (
                  <span className="vd-subtle-chip">
                    <Sparkles size={12} aria-hidden="true" />
                    Featured partner
                  </span>
                )}
                <span className="vd-subtle-chip">Direct vendor chat</span>
                <span className="vd-subtle-chip">Custom event quotes</span>
                <span className="vd-subtle-chip">No browsing fees</span>
              </div>
            </div>

            <div className="vd-trust-bar">
              <div className="vd-trust-lead">
                <span className="vd-trust-badge" aria-hidden="true">
                  {vendor.verified ? <ShieldCheck size={18} /> : <Sparkles size={18} />}
                </span>
                <div>
                  <strong>
                    {vendor.verified
                      ? "Verified on Addis Gathering"
                      : "Listed on Addis Gathering"}
                  </strong>
                  <span>Direct quotes &amp; protected booking workflow</span>
                </div>
              </div>
              <div className="vd-trust-stat">
                <strong>{formatNumber(services.length, locale)}</strong>
                <span>{services.length === 1 ? "Service" : "Services"}</span>
              </div>
              <div className="vd-trust-stat">
                <strong>{formatNumber(uniqueGallery.length, locale)}</strong>
                <span>{uniqueGallery.length === 1 ? "Photo" : "Photos"}</span>
              </div>
              <div className="vd-trust-stat">
                <strong>{vendor.verified ? "Verified" : "Active"}</strong>
                <span>Partner</span>
              </div>
            </div>
          </section>

          <section className="vd-section">
            <div className="vd-highlights">
              {vendor.verified && (
                <div className="vd-highlight-row">
                  <ShieldCheck size={22} className="vd-highlight-icon" aria-hidden="true" />
                  <div>
                    <strong>Verified partner</strong>
                    <span>Business details reviewed by Addis Gathering.</span>
                  </div>
                </div>
              )}
              <div className="vd-highlight-row">
                <MessageSquare size={22} className="vd-highlight-icon" aria-hidden="true" />
                <div>
                  <strong>Direct chat &amp; custom quotes</strong>
                  <span>Share your event date and scope to receive tailored pricing in chat.</span>
                </div>
              </div>
              <div className="vd-highlight-row">
                <MapPin size={22} className="vd-highlight-icon" aria-hidden="true" />
                <div>
                  <strong>Based in {areaLabel}</strong>
                  <span>Available for weddings, corporate events, and private celebrations in Addis Ababa.</span>
                </div>
              </div>
              <div className="vd-highlight-row">
                <FileText size={22} className="vd-highlight-icon" aria-hidden="true" />
                <div>
                  <strong>Protected contact unlock</strong>
                  <span>
                    {vendor.phone || vendor.email
                      ? "Direct contact details are visible below."
                      : "Phone and email unlock automatically after payment confirmation."}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {descriptionText && (
            <section id="about" className="vd-section">
              <h2>About {vendor.name}</h2>
              <p className="vd-description">{shownDescription}</p>
              {descIsLong && (
                <button
                  type="button"
                  className="vd-text-btn"
                  onClick={() => setShowFullDesc((v) => !v)}
                >
                  {showFullDesc ? "Show less" : "Show more"}
                </button>
              )}
            </section>
          )}

          <section id="services" className="vd-section">
            <div>
              <h2>Services &amp; specialties</h2>
              <p className="vd-section-sub">
                Discuss custom bundles and add-ons directly when requesting a quote.
              </p>
            </div>
            <div className="vd-amenities-grid">
              {services.map((service) => (
                <div className="vd-amenity-item" key={service}>
                  {serviceIcon(service, vendor.category)}
                  <span>{service}</span>
                </div>
              ))}
            </div>
          </section>

          {videos.length > 0 && (
            <section id="portfolio" className="vd-section">
              <div>
                <h2>Portfolio &amp; videos</h2>
                <p className="vd-section-sub">Watch reels and past event highlights.</p>
              </div>
              <div className="vprof-video-grid">
                {videos.map((video, index) => (
                  <a
                    key={`${video}-${index}`}
                    href={video}
                    target="_blank"
                    rel="noreferrer"
                    className="vprof-video-card"
                  >
                    <span className="vprof-video-icon" aria-hidden="true">
                      <PlayCircle size={20} />
                    </span>
                    <span className="vprof-video-copy">
                      <strong>
                        {t("videoLink", locale)} {formatNumber(index + 1, locale)}
                      </strong>
                      <span>{videoHostLabel(video)}</span>
                    </span>
                    <ExternalLink size={15} className="vprof-video-ext" aria-hidden="true" />
                  </a>
                ))}
              </div>
            </section>
          )}

          <section id="area" className="vd-section">
            <h2>{t("serviceAreasLabel", locale)}</h2>
            <div className="vd-location-card">
              <div className="vd-location-info">
                <span className="vd-location-pin" aria-hidden="true">
                  <MapPin size={22} />
                </span>
                <div>
                  <strong style={{ display: "block", fontSize: "15.5px", color: "var(--ink)" }}>
                    {areaLabel}, Addis Ababa
                  </strong>
                  <span style={{ fontSize: "13px", color: "var(--muted)" }}>
                    Serves events across Addis Ababa. Confirm travel logistics in chat for out-of-city venues.
                  </span>
                </div>
              </div>
            </div>
          </section>

          <section className="vd-section">
            <h2>Things to know</h2>
            <div className="vd-things-grid">
              <div className="vd-thing-col">
                <h3>
                  <FileText size={16} aria-hidden="true" />
                  Quotes &amp; payment
                </h3>
                <p>
                  Discuss scope and receive formal quotes inside your Addis Gathering chat thread.
                </p>
                <span>Pay securely via Telebirr or bank transfer once agreed.</span>
              </div>
              <div className="vd-thing-col">
                <h3>
                  <Phone size={16} aria-hidden="true" />
                  Direct contact
                </h3>
                {vendor.phone || vendor.email ? (
                  <div className="vprof-contact-list">
                    {vendor.phone && (
                      <span className="vprof-contact-item">
                        <Phone size={13} aria-hidden="true" /> {vendor.phone}
                      </span>
                    )}
                    {vendor.email && (
                      <span className="vprof-contact-item">
                        <Mail size={13} aria-hidden="true" /> {vendor.email}
                      </span>
                    )}
                  </div>
                ) : (
                  <p>
                    Direct contact unlocks automatically after payment confirmation. Message{" "}
                    {vendor.name} on Addis Gathering to discuss scope, dates, and pricing.
                  </p>
                )}
              </div>
              <div className="vd-thing-col">
                <h3>
                  <ShieldCheck size={16} aria-hidden="true" />
                  Verification &amp; support
                </h3>
                <p>
                  {vendor.verified ? (
                    <span className="vprof-verified-inline">
                      <ShieldCheck size={14} aria-hidden="true" /> Verified Addis Gathering partner
                    </span>
                  ) : (
                    "Active Addis Gathering vendor partner."
                  )}
                </p>
                <span>Keep conversations and receipts in chat for smooth event coordination.</span>
              </div>
            </div>
          </section>

          <section id="vendor-inquiry-box" className="vd-section">
            <div>
              <h2>Ask {vendor.name} a question</h2>
              <p className="vd-section-sub">
                Check availability, custom packages, or delivery details before requesting a formal quote.
              </p>
            </div>

            {faqError && (
              <div className="error-message" role="alert">
                {faqError}
              </div>
            )}

            {isWeb && faqs.length > 0 && (
              <ChatFaqChips
                faqs={faqs}
                label="Quick answers — tap for an instant reply in chat"
                disabled={Boolean(faqSendingId)}
                loadingId={faqSendingId}
                onSelect={handleVendorFaqTap}
              />
            )}

            {sessionStatus !== "authenticated" ? (
              <div>
                <Link className="btn btn-secondary" href={`/login?redirect=/vendors/${vendor.id}`}>
                  <MessageSquare size={15} aria-hidden="true" />
                  Sign in to message {vendor.name}
                </Link>
              </div>
            ) : (
              <form className="vprof-inline-form" onSubmit={handleDirectMessage}>
                {msgFeedback && (
                  <div className={msgFeedback.type === "error" ? "conflict-alert" : "success-message"}>
                    {msgFeedback.text}{" "}
                    {msgFeedback.type === "success" && (
                      <Link className="text-link" href="/my-inquiries">
                        Go to My Inquiries
                      </Link>
                    )}
                  </div>
                )}
                <div>
                  <label className="label" htmlFor="vprof-msg-date">
                    Event date
                  </label>
                  <input
                    id="vprof-msg-date"
                    type="date"
                    className="field"
                    min={todayKey}
                    value={msgDate || quoteDate}
                    onChange={(e) => setMsgDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="vprof-msg-body">
                    Message
                  </label>
                  <textarea
                    id="vprof-msg-body"
                    className="field textarea"
                    value={msgBody}
                    onChange={(e) => setMsgBody(e.target.value)}
                    placeholder={`Hi ${vendor.name}, we're planning an event and would love to check availability…`}
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-secondary vprof-submit-btn"
                  disabled={msgSending || !msgBody.trim()}
                >
                  {msgSending ? "Sending…" : "Send Message"}
                </button>
              </form>
            )}
          </section>

          {relatedVendors.length > 0 && (
            <section className="vd-section">
              <h2>More event vendors</h2>
              <div className="vendor-suggestions">
                {relatedVendors.map((item) => (
                  <Link className="suggested-vendor" key={item.id} href={`/vendors/${item.id}`}>
                    <span className="avatar-dot">{item.name.charAt(0)}</span>
                    <span>
                      <strong>{item.name}</strong>
                      <small>
                        {localCategory(item.category, locale)} · {item.area || "Addis Ababa"}
                      </small>
                    </span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="vd-booking-wrap" aria-label="Request a quote">
          {(vendor.verified || isBoosted) && (
            <div className="vd-demand-pill">
              {isBoosted ? (
                <Sparkles size={15} aria-hidden="true" />
              ) : (
                <ShieldCheck size={15} aria-hidden="true" />
              )}
              {isBoosted
                ? "Featured partner · Direct quotes"
                : "Verified partner · Direct quotes"}
            </div>
          )}

          <div className="vd-booking-card">
            <div className="vd-booking-price">
              <strong>{startingPriceText}</strong>
              {hasStartingPrice && <span>starting</span>}
            </div>
            {showPriceRangeSub && <p className="vprof-price-sub">{vendor.priceRange}</p>}

            <div className="vd-input-box">
              <div className="vd-input-row-single">
                <div className="vd-input-cell">
                  <label htmlFor="vprof-quote-date">Event Date</label>
                  <input
                    id="vprof-quote-date"
                    type="date"
                    min={todayKey}
                    value={quoteDate}
                    onChange={(e) => setQuoteDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="vd-input-row-single">
                <div className="vd-input-cell">
                  <label htmlFor="vprof-quote-service">Service Focus</label>
                  <select
                    id="vprof-quote-service"
                    value={quoteService}
                    onChange={(e) => setQuoteService(e.target.value)}
                  >
                    <option value="">Full package / General</option>
                    {services.map((service) => (
                      <option key={service} value={service}>
                        {service}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="vd-input-cell">
                <label htmlFor="vprof-quote-brief">Quick Brief</label>
                <input
                  id="vprof-quote-brief"
                  type="text"
                  className="vprof-quick-note"
                  placeholder="Guest count, venue, or vibe…"
                  value={quoteBrief}
                  onChange={(e) => setQuoteBrief(e.target.value)}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary vd-booking-cta"
              onClick={navigateToQuote}
            >
              Request Quote
            </button>

            <p className="vd-booking-reassurance">
              You won&apos;t be charged yet · Free quote. Final quote depends on event duration,
              guest count, equipment setup, and location.
            </p>

            <div className="vd-breakdown">
              <div className="vd-breakdown-row">
                <span>Category</span>
                <strong>{categoryName}</strong>
              </div>
              <div className="vd-breakdown-row">
                <span>Base area</span>
                <strong>{areaLabel}</strong>
              </div>
              <div className="vd-breakdown-row is-total">
                <span>Starting price</span>
                <strong>{startingPriceText}</strong>
              </div>
            </div>

            <a
              className="btn btn-secondary vd-booking-cta vprof-ask-btn"
              href="#vendor-inquiry-box"
            >
              <MessageSquare size={15} aria-hidden="true" />
              Ask a Question
            </a>
          </div>
        </aside>
      </div>

      {galleryOpen && (
        <VenueGalleryModal
          venueName={vendor.name}
          sections={gallerySections}
          initialPhotoUrl={galleryInitialUrl}
          fallbackSrc={FALLBACK_VENDOR_IMG}
          onClose={() => setGalleryOpen(false)}
        />
      )}
    </div>
  );
}
