"use client";

import React, { useEffect, useState } from "react";
import { Link, useRouter } from "@/lib/nav";
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Mail, MapPin, MessageSquare, Phone, ShieldCheck, Users } from "lucide-react";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { formatDate, formatETB, formatMonthYear, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { amenityLabel, venueTypeLabel } from "@/lib/venues";
import { venueImage } from "@/lib/images";

export type VenueCalendarSlotProps = {
  selectedDate: string;
  onSelectDate: (date: string) => void;
  heldDates: string[];
  venueId: string;
};

interface ServerHall {
  id: string;
  name: string;
  capacity: number;
  pricePerDayEtb: number;
}

interface ServerPackage {
  id: string;
  hallId?: string | null;
  name: string;
  priceEtb: number;
  description?: string | null;
  pricingModel?: "flat" | "per_guest";
}

interface PublicAvailabilityDay {
  date: string;
  halls: Array<{ fullDay: boolean; morning: boolean; evening: boolean }>;
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
}

export function VenueDetails({
  venueId,
  calendar,
}: {
  venueId: string;
  calendar?: (props: VenueCalendarSlotProps) => React.ReactNode;
}) {
  const { locale, venues, vendors } = useDemo();
  const { status: sessionStatus } = useSession();
  const router = useRouter();

  const catalogVenue = venues.find((item) => item.id === venueId);
  const [serverVenue, setServerVenue] = useState<any>(null);
  const [halls, setHalls] = useState<ServerHall[]>([]);
  const [serverPackages, setServerPackages] = useState<ServerPackage[]>([]);
  const [heldDates, setHeldDates] = useState<string[]>([]);
  const [availabilityMonth, setAvailabilityMonth] = useState(monthKey(new Date()));
  const [availabilityDays, setAvailabilityDays] = useState<PublicAvailabilityDay[]>([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [selectedDate, setSelectedDate] = useState("");
  const [inquirySubject, setInquirySubject] = useState("");
  const [inquiryBody, setInquiryBody] = useState("");
  const [inquirySending, setInquirySending] = useState(false);
  const [inquiryFeedback, setInquiryFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const today = new Date();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setNotFound(false);

    const fromDate = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().slice(0, 10);
    const toDateObj = new Date(today.getFullYear(), today.getMonth(), 1);
    toDateObj.setDate(toDateObj.getDate() + 59);
    const toDate = toDateObj.toISOString().slice(0, 10);

    Promise.all([
      fetch(`/api/venues/${encodeURIComponent(venueId)}`),
      fetch(`/api/venues/${encodeURIComponent(venueId)}/availability?from=${fromDate}&to=${toDate}`),
    ])
      .then(async ([venueRes, availRes]) => {
        if (cancelled) return;
        if (!venueRes.ok) {
          setNotFound(true);
          return;
        }
        const vData = await venueRes.json();
        setServerVenue(vData.venue || null);
        setHalls(Array.isArray(vData.halls) ? vData.halls : []);
        setServerPackages(Array.isArray(vData.packages) ? vData.packages : []);

        if (availRes.ok) {
          const aData = await availRes.json();
          const days = Array.isArray(aData.days) ? aData.days : [];
          setAvailabilityDays(days);
          const fullDates = days
            .filter(
              (d: any) =>
                Array.isArray(d.halls) &&
                d.halls.length > 0 &&
                d.halls.every((h: any) => !h.fullDay && !h.morning && !h.evening)
            )
            .map((d: any) => d.date as string);
          setHeldDates(fullDates);
        }
      })
      .catch(() => {
        if (!cancelled && !catalogVenue) setNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venueId]);

  useEffect(() => {
    let cancelled = false;
    const cursor = new Date(`${availabilityMonth}T12:00:00`);
    const fromDate = monthKey(cursor);
    const toDate = dateKey(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 12));
    setAvailabilityLoading(true);

    fetch(`/api/venues/${encodeURIComponent(venueId)}/availability?from=${fromDate}&to=${toDate}`)
      .then((response) => (response.ok ? response.json() : { days: [] }))
      .then((data) => {
        if (!cancelled) setAvailabilityDays(Array.isArray(data.days) ? data.days : []);
      })
      .catch(() => {
        if (!cancelled) setAvailabilityDays([]);
      })
      .finally(() => {
        if (!cancelled) setAvailabilityLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [availabilityMonth, venueId]);

  const availabilityMonthStart = new Date(`${availabilityMonth}T12:00:00`);
  const availabilityDaysInMonth = new Date(availabilityMonthStart.getFullYear(), availabilityMonthStart.getMonth() + 1, 0).getDate();
  const availabilityLead = availabilityMonthStart.getDay();
  const availabilityByDate = new Map(availabilityDays.map((day) => [day.date, day]));
  const currentMonthKey = monthKey(today);

  const shiftAvailabilityMonth = (offset: number) => {
    const next = new Date(availabilityMonthStart.getFullYear(), availabilityMonthStart.getMonth() + offset, 1, 12);
    setAvailabilityMonth(monthKey(next));
  };

  const getAvailabilityStatus = (day: PublicAvailabilityDay | undefined) => {
    if (!day?.halls?.length) return { kind: "unknown", free: 0, total: 0 } as const;
    const total = day.halls.length * 3;
    const free = day.halls.reduce((count, hall) => count + Number(hall.fullDay) + Number(hall.morning) + Number(hall.evening), 0);
    return { kind: free === 0 ? "held" : free === total ? "open" : "partial", free, total } as const;
  };

  const venue = serverVenue
    ? {
        id: serverVenue.id,
        name: serverVenue.name,
        area: serverVenue.area,
        type: serverVenue.type,
        capacity:
          halls.length > 0
            ? Math.max(...halls.map((h) => h.capacity))
            : catalogVenue?.capacity ?? 0,
        price: Number(serverVenue.startingPriceEtb ?? catalogVenue?.price ?? 0),
        description: serverVenue.description || "",
        amenities: Array.isArray(serverVenue.amenities) ? serverVenue.amenities : [],
        photos: Array.isArray(serverVenue.photos) ? serverVenue.photos : [],
        policies: serverVenue.policies || undefined,
        contactPhone: serverVenue.contactPhone || undefined,
        contactEmail: serverVenue.contactEmail || undefined,
        verified: Boolean(serverVenue.verified),
        rating: catalogVenue?.rating,
        mapLink: catalogVenue?.mapLink,
        videos: catalogVenue?.videos,
      }
    : catalogVenue;

  if (loading && !venue) {
    return (
      <div className="page-stack">
        <section className="card not-found" style={{ textAlign: "center", padding: "48px 24px" }}>
          <h2>Loading venue details...</h2>
          <p className="muted">Retrieving venue and hall availability from the server.</p>
        </section>
      </div>
    );
  }

  if (notFound || !venue) {
    return (
      <div className="page-stack">
        <section className="card not-found" style={{ textAlign: "center", padding: "48px 24px" }}>
          <h2>{t("pageNotFound", locale)}</h2>
          <p className="muted" style={{ marginBottom: "20px" }}>
            This venue listing could not be found.
          </p>
          <Link className="btn btn-secondary" href="/venues">
            Back to Venues
          </Link>
        </section>
      </div>
    );
  }

  const packages =
    serverPackages.length > 0
      ? serverPackages.map((pkg) => ({
          id: pkg.id,
          hallId: pkg.hallId ?? null,
          name: pkg.name,
          price: Number(pkg.priceEtb ?? 0),
          description: pkg.description || (pkg.pricingModel === "per_guest" ? "Per guest package" : "Venue package"),
          pricingModel: pkg.pricingModel ?? ("flat" as const),
        }))
      : catalogVenue?.packages && catalogVenue.packages.length > 0
      ? catalogVenue.packages
      : [
          {
            id: undefined,
            hallId: null,
            name: "Standard Hall Reservation",
            price: venue.price || 0,
            description: "Full hall hire and event access",
            pricingModel: "flat" as const,
          },
        ];

  const heroSrc = venue.photos?.[0] || venueImage(venue);

  async function submitVenueInquiry(e: React.FormEvent) {
    e.preventDefault();
    if (!inquiryBody.trim() || !venue) return;
    setInquirySending(true);
    setInquiryFeedback(null);
    try {
      const res = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venueId: venue.id,
          subject: inquirySubject.trim() || `Inquiry for ${venue.name}`,
          initialMessage: inquiryBody.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to send inquiry");
      setInquirySubject("");
      setInquiryBody("");
      setInquiryFeedback({
        type: "success",
        text: "Message sent! View replies in My Inquiries.",
      });
    } catch (err) {
      setInquiryFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Unable to send inquiry",
      });
    } finally {
      setInquirySending(false);
    }
  }

  return (
    <div className="page-stack">
      <div className="breadcrumbs">
        <Link href="/venues">{t("venues", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{venue.name}</span>
      </div>
      <div className="detail-hero">
        <img src={heroSrc} alt={`${venue.name} — ${venue.area}`} />
        <div className="detail-hero-caption">
          <span className="eyebrow">{venueTypeLabel(venue.type, locale)}</span>
          <h1>{venue.name}</h1>
          <p>
            <MapPin size={16} aria-hidden="true" />
            {venue.area}, Addis Ababa
          </p>
        </div>
      </div>
      <div className="detail-columns">
        <div className="page-stack">
          <section className="card">
            <h2>{t("description", locale)}</h2>
            <p>{venue.description}</p>
            <div className="key-facts">
              <span>
                <Users size={17} aria-hidden="true" />
                {venue.capacity > 0
                  ? `${formatNumber(venue.capacity, locale)} ${t("capacity", locale)}`
                  : "Contact for capacity"}
              </span>
              {venue.verified && (
                <span>
                  <ShieldCheck size={16} aria-hidden="true" /> Verified Venue
                </span>
              )}
              {typeof venue.rating === "number" && (
                <span>★ {venue.rating.toFixed(1)} / 5</span>
              )}
              <span>
                {venue.price > 0
                  ? `${t("startingAt", locale)} ${formatETB(venue.price, locale)}`
                  : "Price on request"}
              </span>
            </div>
          </section>

          {halls.length > 0 && (
            <section className="card">
              <h2>Halls &amp; Spaces ({halls.length})</h2>
              <div className="package-grid">
                {halls.map((h) => (
                  <article className="package-card" key={h.id}>
                    <h3>{h.name}</h3>
                    <p>{formatNumber(h.capacity, locale)} guests max</p>
                    <strong>
                      {h.pricePerDayEtb > 0 ? formatETB(h.pricePerDayEtb, locale) : "Price on request"}
                    </strong>
                  </article>
                ))}
              </div>
            </section>
          )}

          {venue.amenities.filter((amenity: string) => amenity.trim()).length > 0 && (
            <section className="card">
              <h2>{t("amenities", locale)}</h2>
              <div className="tag-list">
                {venue.amenities.filter((value: string) => value.trim()).map((value: string) => (
                  <span className="tag" key={value}>
                    {amenityLabel(value, locale)}
                  </span>
                ))}
              </div>
            </section>
          )}

          <section className="card">
            <h2>{t("packages", locale)}</h2>
            <div className="package-grid">
              {packages.map((item) => (
                <article className="package-card" key={item.id || item.name}>
                  <h3>{item.name}</h3>
                  <p>{item.description}</p>
                  <strong>
                    {item.price > 0
                      ? `${formatETB(item.price, locale)}${item.pricingModel === "per_guest" ? " / guest" : ""}`
                      : "Custom Quote"}
                  </strong>
                  <button
                    className="btn btn-secondary full-width"
                    type="button"
                    onClick={() => {
                      setSelectedDate("");
                      const pkgQuery = item.id ? `&packageId=${encodeURIComponent(item.id)}` : "";
                      router.push(
                        `/bookings/new?venue=${venue.id}&package=${encodeURIComponent(item.name)}${pkgQuery}`
                      );
                    }}
                  >
                    {t("requestBooking", locale)}
                  </button>
                </article>
              ))}
            </div>
          </section>

          <section className="card">
            <h2>{t("location", locale)}</h2>
            <div className="map-placeholder">
              <MapPin size={24} aria-hidden="true" />
              <span>{venue.area}, Addis Ababa</span>
              {venue.mapLink && (
                <a className="text-link" href={venue.mapLink} target="_blank" rel="noreferrer">
                  {t("openMap", locale)}
                </a>
              )}
            </div>
          </section>

          <section className="card">
            <h2>{t("policies", locale)}</h2>
            <p>{venue.policies || t("dateRule", locale)}</p>
          </section>

          <section className="card">
            <h2>{t("gallery", locale)}</h2>
            {venue.photos?.length ? (
              <div className="vendor-gallery">
                {venue.photos.map((photo: string, index: number) => (
                  <img
                    key={`${photo}-${index}`}
                    src={photo}
                    alt={`${venue.name} photo ${index + 1}`}
                    loading="lazy"
                  />
                ))}
              </div>
            ) : (
              <p className="muted">No additional gallery photos uploaded yet.</p>
            )}
          </section>

          <section id="venue-inquiry-box" className="card">
            <h2>{t("contactInfo", locale)}</h2>
            {(venue as any).contactPhone || (venue as any).contactEmail ? (
              <div style={{ display: "grid", gap: "6px", marginBottom: "12px" }}>
                {(venue as any).contactPhone && (
                  <p style={{ display: "flex", alignItems: "center", gap: "6px", margin: 0 }}>
                    <Phone size={15} aria-hidden="true" />
                    <span>{(venue as any).contactPhone}</span>
                  </p>
                )}
                {(venue as any).contactEmail && (
                  <p style={{ display: "flex", alignItems: "center", gap: "6px", margin: 0 }}>
                    <Mail size={15} aria-hidden="true" />
                    <span>{(venue as any).contactEmail}</span>
                  </p>
                )}
              </div>
            ) : (
              <p className="muted">
                Direct phone &amp; email unlock automatically once your booking payment is confirmed. Message the
                venue below to plan dates and pricing safely on Yabota.
              </p>
            )}

            <div style={{ borderTop: "1px solid var(--line)", paddingTop: "14px", marginTop: "10px" }}>
              <h3 style={{ fontSize: "15px", display: "flex", alignItems: "center", gap: "6px", margin: "0 0 8px" }}>
                <MessageSquare size={15} aria-hidden="true" /> Ask Venue a Question
              </h3>
              {sessionStatus !== "authenticated" ? (
                <Link className="btn btn-secondary" href={`/login?redirect=/venues/${venue.id}`}>
                  Sign in to message venue
                </Link>
              ) : (
                <form onSubmit={submitVenueInquiry} style={{ display: "grid", gap: "8px" }}>
                  {inquiryFeedback && (
                    <div className={inquiryFeedback.type === "error" ? "conflict-alert" : "success-message"}>
                      {inquiryFeedback.text}{" "}
                      {inquiryFeedback.type === "success" && (
                        <Link className="text-link" href="/my-inquiries">
                          Go to My Inquiries
                        </Link>
                      )}
                    </div>
                  )}
                  <input
                    className="field"
                    value={inquirySubject}
                    onChange={(e) => setInquirySubject(e.target.value)}
                    placeholder="Subject (e.g. Catering or dates)"
                  />
                  <textarea
                    className="field textarea"
                    value={inquiryBody}
                    onChange={(e) => setInquiryBody(e.target.value)}
                    placeholder="Ask about availability, seating, or outside vendors..."
                    required
                  />
                  <button
                    type="submit"
                    className="btn btn-secondary"
                    disabled={inquirySending || !inquiryBody.trim()}
                  >
                    {inquirySending ? "Sending..." : "Send Message"}
                  </button>
                </form>
              )}
            </div>
          </section>

          {vendors.filter((v) => v.status === "Active").length > 0 && (
            <section className="card">
              <h2>{t("suggestions", locale)}</h2>
              <div className="vendor-suggestions">
                {vendors
                  .filter((vendor) => vendor.status === "Active")
                  .slice(0, 3)
                  .map((vendor) => (
                    <Link className="suggested-vendor" key={vendor.id} href={`/vendors/${vendor.id}`}>
                      <span className="avatar-dot">{vendor.name.charAt(0)}</span>
                      <span>
                        <strong>{vendor.name}</strong>
                        <small>
                          {vendor.category} · {vendor.area}
                        </small>
                      </span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  ))}
              </div>
            </section>
          )}
        </div>

        <aside className="card availability-panel">
          <h2>
            <CalendarDays size={18} aria-hidden="true" />
            {t("availability", locale)}
          </h2>
          {calendar ? (
            calendar({ selectedDate, onSelectDate: setSelectedDate, heldDates, venueId: venue.id })
          ) : (
            <>
              <div className="availability-month-toolbar">
                <button type="button" className="availability-month-step" onClick={() => shiftAvailabilityMonth(-1)} disabled={availabilityMonth <= currentMonthKey} aria-label="Previous month">
                  <ChevronLeft size={15} aria-hidden="true" />
                </button>
                <div>
                  <strong>{formatMonthYear(availabilityMonthStart, locale)}</strong>
                  <small>{new Intl.DateTimeFormat("am-ET-u-ca-ethiopic", { month: "long", year: "numeric" }).format(availabilityMonthStart)}</small>
                </div>
                <button type="button" className="availability-month-step" onClick={() => shiftAvailabilityMonth(1)} disabled={availabilityLoading} aria-label="Next month">
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              </div>
              <div className="date-weekdays" aria-hidden="true">
                {Array.from({ length: 7 }, (_, index) => new Intl.DateTimeFormat(locale === "am" ? "am-ET" : "en-US", { weekday: "narrow" }).format(new Date(2024, 0, 7 + index))).map((weekday, index) => <span key={`${weekday}-${index}`}>{weekday}</span>)}
              </div>
              <div className="date-grid" role="group" aria-label={t("availability", locale)} aria-busy={availabilityLoading}>
                {Array.from({ length: availabilityLead }, (_, index) => <span key={`availability-blank-${index}`} className="date-cell-blank" />)}
                {Array.from({ length: availabilityDaysInMonth }, (_, i) => {
                  const day = i + 1;
                  const date = dateKey(new Date(availabilityMonthStart.getFullYear(), availabilityMonthStart.getMonth(), day, 12));
                  const status = getAvailabilityStatus(availabilityByDate.get(date));
                  const past = date < today.toISOString().slice(0, 10);
                  const unavailable = status.kind === "held" || status.kind === "unknown";
                  return (
                    <button
                      key={date}
                      type="button"
                      className={`date-cell is-${status.kind}`}
                      disabled={unavailable || past}
                      aria-label={`${formatDate(date, locale)} — ${status.kind === "held" ? t("reserved", locale) : status.kind === "partial" ? "Partly booked" : status.kind === "open" ? t("dateOpen", locale) : "Availability loading"}`}
                      aria-pressed={selectedDate === date}
                      onClick={() => setSelectedDate(date)}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
              <p className="availability-legend">
                <span className="legend-dot open" />
                {t("dateOpen", locale)} <span className="legend-dot partial" />
                Partly booked <span className="legend-dot held" /> {t("reserved", locale)}
              </p>
            </>
          )}
          <p className="muted">{t("dateRule", locale)}</p>
          {selectedDate && (
            <div style={{ display: "grid", gap: "8px" }}>
              <button
                type="button"
                className="btn btn-primary full-width"
                onClick={() => router.push(`/bookings/new?venue=${venue.id}&date=${selectedDate}`)}
              >
                {t("requestBooking", locale)} · {formatDate(selectedDate, locale)}
              </button>
              <a className="btn btn-secondary full-width" href="#venue-inquiry-box">
                <MessageSquare size={15} aria-hidden="true" /> Message Venue
              </a>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
