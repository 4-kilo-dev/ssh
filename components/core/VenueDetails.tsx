"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavBase, useRouter } from "@/lib/nav";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { ChatFaqChips, openPartnerFaqChat } from "@/components/ChatFaqChips";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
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
  setting?: "indoor" | "covered-outdoor" | "uncovered-outdoor";
  notes?: string | null;
  pricePerDayEtb: number;
  morningPriceEtb?: number | null;
  eveningPriceEtb?: number | null;
  photos?: string[] | null;
}

interface ServerPackage {
  id: string;
  hallId?: string | null;
  name: string;
  priceEtb: number;
  description?: string | null;
  pricingModel?: "flat" | "per_guest";
}

export interface PublicAvailabilityHall {
  hallId: string;
  free?: { fullDay: boolean; morning: boolean; evening: boolean };
  fullDay?: boolean;
  morning?: boolean;
  evening?: boolean;
}

export interface PublicAvailabilityDay {
  date: string;
  halls: PublicAvailabilityHall[];
}

export function readHallFree(entry: PublicAvailabilityHall | undefined) {
  const source = entry?.free ?? entry;
  return {
    fullDay: Boolean(source?.fullDay),
    morning: Boolean(source?.morning),
    evening: Boolean(source?.evening),
  };
}

function hallSettingLabel(setting?: ServerHall["setting"]) {
  if (setting === "covered-outdoor") return "Covered outdoor";
  if (setting === "uncovered-outdoor") return "Uncovered outdoor";
  return "Indoor";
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
  const isWeb = useNavBase() === "";
  const router = useRouter();

  const catalogVenue = venues.find((item) => item.id === venueId);
  const [serverVenue, setServerVenue] = useState<any>(null);
  const [halls, setHalls] = useState<ServerHall[]>([]);
  const [serverPackages, setServerPackages] = useState<ServerPackage[]>([]);
  const [serverFaqs, setServerFaqs] = useState<Array<{ id: string; question: string; answer: string }>>([]);
  const [faqSendingId, setFaqSendingId] = useState<string | null>(null);
  const [availabilityMonth, setAvailabilityMonth] = useState(monthKey(new Date()));
  const [availabilityDays, setAvailabilityDays] = useState<PublicAvailabilityDay[]>([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityHallId, setAvailabilityHallId] = useState("");
  const [hallPhotoIndex, setHallPhotoIndex] = useState<Record<string, number>>({});
  const [lightboxPhoto, setLightboxPhoto] = useState<{ url: string; caption: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [selectedDate, setSelectedDate] = useState("");
  const [inquirySubject, setInquirySubject] = useState("");
  const [inquiryBody, setInquiryBody] = useState("");
  const [inquiryEventDate, setInquiryEventDate] = useState("");
  const [inquiryStartTime, setInquiryStartTime] = useState("");
  const [inquiryEndTime, setInquiryEndTime] = useState("");
  const [inquiryGuestCount, setInquiryGuestCount] = useState("");
  const [inquirySending, setInquirySending] = useState(false);
  const [inquiryFeedback, setInquiryFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const today = new Date();
  const todayKey = dateKey(today);

  useEffect(() => {
    if (!lightboxPhoto) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxPhoto(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxPhoto]);

  const refreshVenueData = useCallback(
    (silent = false) => {
      if (!silent) {
        setLoading(true);
        setNotFound(false);
        setAvailabilityHallId("");
        setServerFaqs([]);
      }
      fetch(`/api/venues/${encodeURIComponent(venueId)}`)
        .then(async (venueRes) => {
          if (!venueRes.ok) {
            if (!silent) setNotFound(true);
            return;
          }
          const vData = await venueRes.json();
          setServerVenue(vData.venue || null);
          setHalls(Array.isArray(vData.halls) ? vData.halls : []);
          setServerPackages(Array.isArray(vData.packages) ? vData.packages : []);
          setServerFaqs(Array.isArray(vData.faqs) ? vData.faqs : []);
        })
        .catch(() => {
          if (!silent && !catalogVenue) setNotFound(true);
        })
        .finally(() => {
          if (!silent) setLoading(false);
        });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [venueId]
  );

  const refreshAvailability = useCallback(
    (silent = false) => {
      const cursor = new Date(`${availabilityMonth}T12:00:00`);
      const fromDate = monthKey(cursor);
      const toCursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 59, 12);
      const toDate = dateKey(toCursor);
      if (!silent) setAvailabilityLoading(true);

      fetch(`/api/venues/${encodeURIComponent(venueId)}/availability?from=${fromDate}&to=${toDate}`)
        .then((response) => (response.ok ? response.json() : { days: [] }))
        .then((data) => {
          setAvailabilityDays(Array.isArray(data.days) ? data.days : []);
        })
        .catch(() => {
          if (!silent) setAvailabilityDays([]);
        })
        .finally(() => {
          if (!silent) setAvailabilityLoading(false);
        });
    },
    [availabilityMonth, venueId]
  );

  useEffect(() => {
    refreshVenueData(false);
  }, [refreshVenueData]);

  useEffect(() => {
    refreshAvailability(false);
  }, [refreshAvailability]);

  useRealtimeSubscription(["venues", "availability"], () => {
    refreshVenueData(true);
    refreshAvailability(true);
  }, { enabled: isWeb });

  const availabilityMonthStart = new Date(`${availabilityMonth}T12:00:00`);
  const availabilityDaysInMonth = new Date(availabilityMonthStart.getFullYear(), availabilityMonthStart.getMonth() + 1, 0).getDate();
  const availabilityLead = availabilityMonthStart.getDay();
  const availabilityByDate = new Map(availabilityDays.map((day) => [day.date, day]));
  const currentMonthKey = monthKey(today);
  const availabilityMonthPrefix = availabilityMonth.slice(0, 7);
  const shortMonthLabel = availabilityMonthStart.toLocaleDateString(
    locale === "am" ? "am-ET" : "en-US",
    { month: "short" }
  );

  const shiftAvailabilityMonth = (offset: number) => {
    const next = new Date(availabilityMonthStart.getFullYear(), availabilityMonthStart.getMonth() + offset, 1, 12);
    setAvailabilityMonth(monthKey(next));
  };

  const filterDayHalls = (day: PublicAvailabilityDay | undefined) => {
    if (!day?.halls?.length) return [];
    if (!availabilityHallId) return day.halls;
    return day.halls.filter((h) => h.hallId === availabilityHallId);
  };

  const filteredHeldDates = availabilityDays
    .filter((d) => {
      const relevant = filterDayHalls(d);
      return (
        relevant.length > 0 &&
        relevant.every((h) => {
          const f = readHallFree(h);
          return !f.fullDay && !f.morning && !f.evening;
        })
      );
    })
    .map((d) => d.date);

  const getAvailabilityStatus = (day: PublicAvailabilityDay | undefined) => {
    const relevant = filterDayHalls(day);
    if (!relevant.length) return { kind: "unknown", free: 0, total: 0 } as const;
    const total = relevant.length * 3;
    const free = relevant.reduce((count, hall) => {
      const f = readHallFree(hall);
      return count + Number(f.fullDay) + Number(f.morning) + Number(f.evening);
    }, 0);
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
    return <LoadingSkeleton label="Loading venue details…" rows={7} />;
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

  async function handleVenueFaqTap(faq: { id: string; question: string }) {
    if (!venue || faqSendingId) return;
    if (sessionStatus !== "authenticated") {
      router.push(`/login?redirect=/venues/${venue.id}`);
      return;
    }

    setFaqSendingId(faq.id);
    setInquiryFeedback(null);
    try {
      const targetHref = await openPartnerFaqChat({
        partnerType: "venue",
        partnerId: venue.id,
        faq,
      });
      router.push(targetHref);
    } catch (err) {
      setInquiryFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Unable to send question",
      });
    } finally {
      setFaqSendingId(null);
    }
  }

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
          eventDate: inquiryEventDate || null,
          eventStartTime: inquiryStartTime || null,
          eventEndTime: inquiryEndTime || null,
          guestCount: inquiryGuestCount ? Number(inquiryGuestCount) : 0,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to send inquiry");
      setInquirySubject("");
      setInquiryBody("");
      setInquiryEventDate("");
      setInquiryStartTime("");
      setInquiryEndTime("");
      setInquiryGuestCount("");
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
              <div className="hall-cards-grid">
                {halls.map((h) => {
                  const photos = Array.isArray(h.photos) ? h.photos.filter(Boolean) : [];
                  const activeIdx = Math.min(
                    hallPhotoIndex[h.id] ?? 0,
                    Math.max(0, photos.length - 1)
                  );
                  const activePhoto = photos[activeIdx] || null;
                  const monthHallDays = availabilityDays
                    .filter((d) => d.date.startsWith(availabilityMonthPrefix))
                    .map((d) => ({
                      date: d.date,
                      entry: d.halls.find((item) => item.hallId === h.id),
                    }))
                    .filter((item) => Boolean(item.entry));
                  const openDaysCount = monthHallDays.filter(({ entry }) => {
                    const f = readHallFree(entry);
                    return f.morning || f.evening || f.fullDay;
                  }).length;
                  const upcomingOpenDates = monthHallDays
                    .filter(({ date, entry }) => {
                      if (date < todayKey) return false;
                      const f = readHallFree(entry);
                      return f.morning || f.evening || f.fullDay;
                    })
                    .slice(0, 5);
                  const selectedDayEntry = selectedDate
                    ? availabilityByDate
                        .get(selectedDate)
                        ?.halls.find((item) => item.hallId === h.id)
                    : undefined;
                  const selectedFree = selectedDayEntry ? readHallFree(selectedDayEntry) : null;
                  const isFilteredOnCalendar = availabilityHallId === h.id;

                  return (
                    <article
                      className={`hall-card${isFilteredOnCalendar ? " is-highlighted" : ""}`}
                      key={h.id}
                    >
                      <div className="hall-card-media">
                        {activePhoto ? (
                          <button
                            type="button"
                            className="hall-card-cover-btn"
                            onClick={() =>
                              setLightboxPhoto({
                                url: activePhoto,
                                caption: `${h.name} — Photo ${activeIdx + 1} of ${photos.length}`,
                              })
                            }
                            aria-label={`View larger photo of ${h.name}`}
                          >
                            <img
                              src={activePhoto}
                              alt={`${h.name} photo ${activeIdx + 1}`}
                              loading="lazy"
                            />
                            {photos.length > 1 && (
                              <span className="hall-card-photo-count">
                                {activeIdx + 1} / {photos.length}
                              </span>
                            )}
                          </button>
                        ) : (
                          <div className="hall-card-media-empty">No hall photos yet</div>
                        )}
                        {photos.length > 1 && (
                          <div className="hall-card-thumbs">
                            {photos.map((photoUrl, idx) => (
                              <button
                                key={`${photoUrl}-${idx}`}
                                type="button"
                                className={`hall-card-thumb${idx === activeIdx ? " is-active" : ""}`}
                                aria-label={`Show ${h.name} photo ${idx + 1}`}
                                aria-pressed={idx === activeIdx}
                                onClick={() =>
                                  setHallPhotoIndex((prev) => ({ ...prev, [h.id]: idx }))
                                }
                              >
                                <img
                                  src={photoUrl}
                                  alt={`${h.name} thumbnail ${idx + 1}`}
                                  loading="lazy"
                                />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="hall-card-body">
                        <div className="hall-card-header">
                          <h3>{h.name}</h3>
                          <span className="hall-setting-badge">
                            {hallSettingLabel(h.setting)}
                          </span>
                        </div>

                        <div className="hall-card-specs">
                          <span>{formatNumber(h.capacity, locale)} guests max</span>
                          <strong>
                            {h.pricePerDayEtb > 0
                              ? `${formatETB(h.pricePerDayEtb, locale)} / day`
                              : "Price on request"}
                          </strong>
                        </div>

                        {(Boolean(h.morningPriceEtb) || Boolean(h.eveningPriceEtb)) && (
                          <div className="hall-card-slot-prices">
                            {h.morningPriceEtb ? (
                              <span>Morning: {formatETB(h.morningPriceEtb, locale)}</span>
                            ) : null}
                            {h.eveningPriceEtb ? (
                              <span>Evening: {formatETB(h.eveningPriceEtb, locale)}</span>
                            ) : null}
                          </div>
                        )}

                        {h.notes && <p className="hall-card-notes">{h.notes}</p>}

                        <div className="hall-availability-box">
                          <div className="hall-availability-summary">
                            <span>Availability</span>
                            <strong>
                              {availabilityLoading && monthHallDays.length === 0
                                ? "Checking availability..."
                                : monthHallDays.length > 0
                                  ? openDaysCount > 0
                                    ? `${openDaysCount} open days in ${shortMonthLabel}`
                                    : `Fully booked in ${shortMonthLabel}`
                                  : "Schedule ready"}
                            </strong>
                          </div>

                          {selectedDate && selectedFree && (
                            <div>
                              <div className="hall-selected-date-label">
                                On {formatDate(selectedDate, locale)}:
                              </div>
                              <div className="hall-slot-pills">
                                {[
                                  { label: "Full Day", open: selectedFree.fullDay },
                                  { label: "Morning (8–14)", open: selectedFree.morning },
                                  { label: "Evening (15–22)", open: selectedFree.evening },
                                ].map((slot) => (
                                  <span
                                    key={slot.label}
                                    className={`hall-slot-pill ${slot.open ? "is-open" : "is-booked"}`}
                                  >
                                    {slot.label}: {slot.open ? "Open" : "Booked"}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          {upcomingOpenDates.length > 0 && (
                            <div className="hall-upcoming-dates">
                              {upcomingOpenDates.map(({ date }) => (
                                <button
                                  key={date}
                                  type="button"
                                  className={`hall-date-chip${selectedDate === date ? " is-active" : ""}`}
                                  onClick={() => {
                                    setSelectedDate(date);
                                    setAvailabilityHallId(h.id);
                                  }}
                                >
                                  {new Date(`${date}T12:00:00`).toLocaleDateString(
                                    locale === "am" ? "am-ET" : "en-US",
                                    { month: "short", day: "numeric" }
                                  )}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="hall-card-actions">
                          <button
                            type="button"
                            className={`btn ${isFilteredOnCalendar ? "btn-primary" : "btn-secondary"}`}
                            onClick={() =>
                              setAvailabilityHallId(isFilteredOnCalendar ? "" : h.id)
                            }
                          >
                            {isFilteredOnCalendar ? "Filtered on calendar" : "View calendar"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() =>
                              router.push(
                                `/bookings/new?venue=${venue.id}&hallId=${h.id}${selectedDate ? `&date=${selectedDate}` : ""}`
                              )
                            }
                          >
                            Book this hall
                          </button>
                        </div>
                        <p className="small-note">Requesting this hall opens a conversation. {t("dateRule", locale)}</p>
                      </div>
                    </article>
                  );
                })}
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
              {isWeb && serverFaqs.length > 0 && (
                <div style={{ marginBottom: "12px" }}>
                  <ChatFaqChips
                    faqs={serverFaqs}
                    label="Frequently Asked Questions — tap for an instant reply in chat"
                    disabled={Boolean(faqSendingId)}
                    loadingId={faqSendingId}
                    onSelect={handleVenueFaqTap}
                  />
                </div>
              )}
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
                  <div className="form-grid-2col">
                    <div>
                      <label className="label" htmlFor="inquiry-event-date">Event date</label>
                      <input id="inquiry-event-date" type="date" className="field" value={inquiryEventDate} onChange={(e) => setInquiryEventDate(e.target.value)} />
                    </div>
                    <div>
                      <label className="label" htmlFor="inquiry-guests">Guests</label>
                      <input id="inquiry-guests" type="number" min="1" className="field" value={inquiryGuestCount} onChange={(e) => setInquiryGuestCount(e.target.value)} placeholder="e.g. 250" />
                    </div>
                    <div>
                      <label className="label" htmlFor="inquiry-start-time">Start time</label>
                      <input id="inquiry-start-time" type="time" className="field" value={inquiryStartTime} onChange={(e) => setInquiryStartTime(e.target.value)} />
                    </div>
                    <div>
                      <label className="label" htmlFor="inquiry-end-time">End time</label>
                      <input id="inquiry-end-time" type="time" className="field" value={inquiryEndTime} onChange={(e) => setInquiryEndTime(e.target.value)} />
                    </div>
                  </div>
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
          {halls.length > 1 && (
            <div className="availability-hall-filter">
              <select
                className="field"
                aria-label="Filter availability by hall"
                value={availabilityHallId}
                onChange={(e) => setAvailabilityHallId(e.target.value)}
              >
                <option value="">All halls ({halls.length})</option>
                {halls.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {calendar ? (
            calendar({ selectedDate, onSelectDate: setSelectedDate, heldDates: filteredHeldDates, venueId: venue.id })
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
                  const past = date < todayKey;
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
                onClick={() =>
                  router.push(
                    `/bookings/new?venue=${venue.id}&date=${selectedDate}${availabilityHallId ? `&hallId=${availabilityHallId}` : ""}`
                  )
                }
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

      {lightboxPhoto && (
        <div
          className="hall-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxPhoto.caption}
          onClick={() => setLightboxPhoto(null)}
        >
          <div className="hall-lightbox-dialog" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="hall-lightbox-close"
              aria-label="Close photo preview"
              onClick={() => setLightboxPhoto(null)}
            >
              <X size={18} aria-hidden="true" />
            </button>
            <img src={lightboxPhoto.url} alt={lightboxPhoto.caption} />
            <p className="hall-lightbox-caption">{lightboxPhoto.caption}</p>
          </div>
        </div>
      )}
    </div>
  );
}
