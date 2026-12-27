"use client";

import "@/app/styles/venue-detail-airbnb.css";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavBase, useRouter } from "@/lib/nav";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  DoorOpen,
  FileText,
  Gem,
  Grid2x2,
  Heart,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Share,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { ChatFaqChips, openPartnerFaqChat } from "@/components/ChatFaqChips";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { formatDate, formatETB, formatMonthYear, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { amenityLabel } from "@/lib/venues";
import { venueImage } from "@/lib/images";
import {
  amenityIcon,
  hallSettingLabel,
  readHallFree,
  type PublicAvailabilityDay,
  type VenueCalendarSlotProps,
  type VenueHallDetailItem,
} from "./VenueDetails";
import { VenueGalleryModal, type GallerySection } from "./VenueGalleryModal";

interface ServerPackage {
  id: string;
  hallId?: string | null;
  name: string;
  priceEtb: number;
  description?: string | null;
  pricingModel?: "flat" | "per_guest";
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
}

export function HallDetails({
  venueId,
  hallId,
  calendar,
}: {
  venueId: string;
  hallId: string;
  calendar?: (props: VenueCalendarSlotProps) => React.ReactNode;
}) {
  const { locale, venues, savedVenues, toggleSavedVenue } = useDemo();
  const { status: sessionStatus } = useSession();
  const isWeb = useNavBase() === "";
  const router = useRouter();

  const catalogVenue = venues.find((item) => item.id === venueId);
  const [serverVenue, setServerVenue] = useState<any>(null);
  const [halls, setHalls] = useState<VenueHallDetailItem[]>([]);
  const [serverPackages, setServerPackages] = useState<ServerPackage[]>([]);
  const [serverFaqs, setServerFaqs] = useState<Array<{ id: string; question: string; answer: string }>>([]);
  const [faqSendingId, setFaqSendingId] = useState<string | null>(null);
  const [availabilityMonth, setAvailabilityMonth] = useState(monthKey(new Date()));
  const [availabilityDays, setAvailabilityDays] = useState<PublicAvailabilityDay[]>([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  // Interactive Booking Card & Modal state
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<"fullDay" | "morning" | "evening">("fullDay");
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(null);
  const [bookingGuests, setBookingGuests] = useState("");
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryInitialUrl, setGalleryInitialUrl] = useState<string | null>(null);
  const [amenitiesOpen, setAmenitiesOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showStickyNav, setShowStickyNav] = useState(false);

  const mosaicRef = useRef<HTMLDivElement | null>(null);

  // Inquiry composer state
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
  const currentMonthKey = monthKey(today);

  useEffect(() => {
    const el = mosaicRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => setShowStickyNav(!entry.isIntersecting),
      { threshold: 0.05 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [serverVenue?.id, hallId]);

  useEffect(() => {
    if (!amenitiesOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAmenitiesOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [amenitiesOpen]);

  const refreshVenueData = useCallback(
    (silent = false) => {
      if (!silent) {
        setLoading(true);
        setNotFound(false);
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
      const toCursor = new Date(cursor.getFullYear(), cursor.getMonth() + 2, 0, 12);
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

  useRealtimeSubscription(
    ["venues", "availability"],
    () => {
      refreshVenueData(true);
      refreshAvailability(true);
    },
    { enabled: isWeb }
  );

  const venue = serverVenue
    ? {
        id: serverVenue.id as string,
        name: serverVenue.name as string,
        area: serverVenue.area as string,
        type: serverVenue.type as string,
        price: Number(serverVenue.startingPriceEtb ?? catalogVenue?.price ?? 0),
        amenities: (Array.isArray(serverVenue.amenities) ? serverVenue.amenities : []).filter((a: string) => a?.trim()),
        photos: (Array.isArray(serverVenue.photos) ? serverVenue.photos : []).filter(Boolean) as string[],
        policies: (serverVenue.policies || undefined) as string | undefined,
        contactPhone: (serverVenue.contactPhone || undefined) as string | undefined,
        contactEmail: (serverVenue.contactEmail || undefined) as string | undefined,
        verified: Boolean(serverVenue.verified),
        depositType: (serverVenue.depositType === "fixed" ? "fixed" : "percentage") as "percentage" | "fixed",
        depositValue: Number(serverVenue.depositValue ?? 25),
      }
    : catalogVenue
      ? {
          id: catalogVenue.id,
          name: catalogVenue.name,
          area: catalogVenue.area,
          type: catalogVenue.type,
          price: Number(catalogVenue.price ?? 0),
          amenities: (catalogVenue.amenities || []).filter((a) => a.trim()),
          photos: (catalogVenue.photos || []).filter(Boolean),
          policies: catalogVenue.policies,
          contactPhone: undefined as string | undefined,
          contactEmail: undefined as string | undefined,
          verified: Boolean(catalogVenue.verified),
          depositType: "percentage" as const,
          depositValue: 25,
        }
      : null;

  const hall = useMemo(() => halls.find((h) => h.id === hallId) || null, [halls, hallId]);
  const otherHalls = useMemo(() => halls.filter((h) => h.id !== hallId), [halls, hallId]);

  const availabilityMonthStart = new Date(`${availabilityMonth}T12:00:00`);
  const secondMonthStart = new Date(
    availabilityMonthStart.getFullYear(),
    availabilityMonthStart.getMonth() + 1,
    1,
    12
  );
  const availabilityByDate = useMemo(
    () => new Map(availabilityDays.map((day) => [day.date, day])),
    [availabilityDays]
  );

  const shiftAvailabilityMonth = (offset: number) => {
    const next = new Date(
      availabilityMonthStart.getFullYear(),
      availabilityMonthStart.getMonth() + offset,
      1,
      12
    );
    setAvailabilityMonth(monthKey(next));
  };

  const hallHeldDates = useMemo(
    () =>
      availabilityDays
        .filter((d) => {
          const entry = d.halls.find((h) => h.hallId === hallId);
          if (!entry) return false;
          const f = readHallFree(entry);
          return !f.fullDay && !f.morning && !f.evening;
        })
        .map((d) => d.date),
    [availabilityDays, hallId]
  );

  const getHallDayStatus = (day: PublicAvailabilityDay | undefined) => {
    const entry = day?.halls.find((h) => h.hallId === hallId);
    if (!entry) return { kind: "unknown", free: null } as const;
    const free = readHallFree(entry);
    const openCount = Number(free.fullDay) + Number(free.morning) + Number(free.evening);
    return {
      kind: openCount === 0 ? "held" : openCount === 3 ? "open" : "partial",
      free,
    } as const;
  };

  if (loading && !hall) {
    return <LoadingSkeleton label="Loading space details…" rows={7} />;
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

  if (!hall) {
    return (
      <div className="page-stack">
        <section className="card not-found" style={{ textAlign: "center", padding: "48px 24px" }}>
          <h2>Space not found</h2>
          <p className="muted" style={{ marginBottom: "20px" }}>
            This hall or space is no longer listed under {venue.name}.
          </p>
          <Link className="btn btn-secondary" href={`/venues/${venue.id}`}>
            Back to {venue.name}
          </Link>
        </section>
      </div>
    );
  }

  const fallbackPhoto = venue.photos[0] || venueImage({ type: venue.type, photos: venue.photos });
  const hallPhotos = Array.isArray(hall.photos) ? hall.photos.filter(Boolean) : [];
  const mosaicUrls = (hallPhotos.length > 0 ? hallPhotos : [fallbackPhoto]).slice(0, 5);
  const isSaved = (savedVenues ?? []).includes(venue.id);

  // Build categorized Photo Tour sections starting with this hall
  const gallerySections: GallerySection[] = [
    {
      id: `hall-${hall.id}`,
      title: hall.name,
      subtitle: `${hallSettingLabel(hall.setting)} · Up to ${formatNumber(hall.capacity, locale)} guests`,
      photos: hallPhotos.length > 0 ? hallPhotos : [fallbackPhoto],
    },
  ];
  if (venue.photos.length > 0) {
    gallerySections.push({
      id: "venue-overview",
      title: `${venue.name} — Overview`,
      subtitle: venue.area,
      photos: venue.photos,
    });
  }
  const totalPhotoCount = gallerySections.reduce((sum, s) => sum + s.photos.length, 0);

  const packages =
    serverPackages.length > 0
      ? serverPackages.map((pkg) => ({
          id: pkg.id,
          hallId: pkg.hallId ?? null,
          name: pkg.name,
          price: Number(pkg.priceEtb ?? 0),
          description:
            pkg.description ||
            (pkg.pricingModel === "per_guest" ? "Per guest package" : "Venue package"),
          pricingModel: pkg.pricingModel ?? ("flat" as const),
        }))
      : [];

  const hallPackages = packages.filter((p) => !p.hallId || p.hallId === hall.id);
  const selectedPkg = selectedPackageId
    ? hallPackages.find((p) => p.id === selectedPackageId) || null
    : null;

  const guestNum = Number(bookingGuests) || 0;
  const overCapacity = guestNum > hall.capacity;

  const fullDayPrice = Number(hall.pricePerDayEtb || 0);
  const morningPrice = Number(hall.morningPriceEtb || 0);
  const eveningPrice = Number(hall.eveningPriceEtb || 0);

  let estimatedTotal = 0;
  let priceLabel = "full day";
  if (selectedPkg && selectedPkg.price > 0) {
    if (selectedPkg.pricingModel === "per_guest") {
      estimatedTotal = guestNum > 0 ? selectedPkg.price * guestNum : selectedPkg.price;
      priceLabel = guestNum > 0 ? `for ${guestNum} guests` : "/ guest";
    } else {
      estimatedTotal = selectedPkg.price;
      priceLabel = "package";
    }
  } else if (selectedSlot === "morning") {
    estimatedTotal = morningPrice || fullDayPrice;
    priceLabel = "morning slot";
  } else if (selectedSlot === "evening") {
    estimatedTotal = eveningPrice || fullDayPrice;
    priceLabel = "evening slot";
  } else {
    estimatedTotal = fullDayPrice;
    priceLabel = "full day";
  }

  const estimatedDeposit =
    estimatedTotal > 0
      ? venue.depositType === "fixed"
        ? Math.min(estimatedTotal, venue.depositValue)
        : Math.round((estimatedTotal * venue.depositValue) / 100)
      : 0;

  const depositLabel =
    venue.depositType === "fixed"
      ? `${formatETB(venue.depositValue, locale)} deposit`
      : `${venue.depositValue}% deposit`;

  const selectedDayStatus = selectedDate
    ? getHallDayStatus(availabilityByDate.get(selectedDate))
    : null;
  const selectedFree = selectedDayStatus?.free ?? null;

  const navigateToBooking = (opts?: { date?: string; packageId?: string }) => {
    const params = new URLSearchParams();
    params.set("venue", venue.id);
    params.set("hallId", hall.id);
    const d = opts?.date ?? selectedDate;
    const pId = opts?.packageId ?? selectedPackageId ?? undefined;
    if (d) params.set("date", d);
    if (pId) {
      params.set("packageId", pId);
      const match = hallPackages.find((p) => p.id === pId);
      if (match) params.set("package", match.name);
    }
    router.push(`/bookings/new?${params.toString()}`);
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      setCopiedLink(false);
    }
  };

  async function handleFaqTap(faq: { id: string; question: string }) {
    if (!venue || !hall || faqSendingId) return;
    if (sessionStatus !== "authenticated") {
      router.push(`/login?redirect=/venues/${venue.id}/halls/${hall.id}`);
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

  async function submitHallInquiry(e: React.FormEvent) {
    e.preventDefault();
    if (!inquiryBody.trim() || !venue || !hall) return;
    setInquirySending(true);
    setInquiryFeedback(null);
    try {
      const res = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venueId: venue.id,
          subject: inquirySubject.trim() || `Inquiry about ${hall.name} at ${venue.name}`,
          initialMessage: inquiryBody.trim(),
          eventDate: inquiryEventDate || selectedDate || null,
          eventStartTime: inquiryStartTime || null,
          eventEndTime: inquiryEndTime || null,
          guestCount: inquiryGuestCount ? Number(inquiryGuestCount) : guestNum || 0,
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

  const renderMonthGrid = (monthStart: Date, showPrev: boolean, showNext: boolean) => {
    const daysInMonth = new Date(
      monthStart.getFullYear(),
      monthStart.getMonth() + 1,
      0
    ).getDate();
    const lead = monthStart.getDay();
    return (
      <div className="vd-cal-month" key={monthKey(monthStart)}>
        <div className="vd-cal-month-bar">
          {showPrev ? (
            <button
              type="button"
              className="vd-cal-step"
              onClick={() => shiftAvailabilityMonth(-1)}
              disabled={availabilityMonth <= currentMonthKey}
              aria-label="Previous month"
            >
              <ChevronLeft size={16} />
            </button>
          ) : (
            <span style={{ width: 32 }} />
          )}
          <div className="vd-cal-month-title">
            <strong>{formatMonthYear(monthStart, locale)}</strong>
            <small>
              {new Intl.DateTimeFormat("am-ET-u-ca-ethiopic", {
                month: "long",
                year: "numeric",
              }).format(monthStart)}
            </small>
          </div>
          {showNext ? (
            <button
              type="button"
              className="vd-cal-step"
              onClick={() => shiftAvailabilityMonth(1)}
              disabled={availabilityLoading}
              aria-label="Next month"
            >
              <ChevronRight size={16} />
            </button>
          ) : (
            <span style={{ width: 32 }} />
          )}
        </div>

        <div className="vd-cal-weekdays" aria-hidden="true">
          {Array.from({ length: 7 }, (_, i) =>
            new Intl.DateTimeFormat(locale === "am" ? "am-ET" : "en-US", {
              weekday: "narrow",
            }).format(new Date(2024, 0, 7 + i))
          ).map((wd, idx) => (
            <span key={`${wd}-${idx}`}>{wd}</span>
          ))}
        </div>

        <div className="vd-cal-grid" aria-busy={availabilityLoading}>
          {Array.from({ length: lead }, (_, idx) => (
            <span key={`blank-${idx}`} />
          ))}
          {Array.from({ length: daysInMonth }, (_, i) => {
            const day = i + 1;
            const date = dateKey(
              new Date(monthStart.getFullYear(), monthStart.getMonth(), day, 12)
            );
            const status = getHallDayStatus(availabilityByDate.get(date));
            const past = date < todayKey;
            const unavailable = status.kind === "held" || status.kind === "unknown";
            return (
              <button
                key={date}
                type="button"
                className={`vd-cal-day is-${status.kind} ${selectedDate === date ? "is-selected" : ""}`}
                disabled={unavailable || past}
                aria-label={`${formatDate(date, locale)} — ${
                  status.kind === "held"
                    ? t("reserved", locale)
                    : status.kind === "partial"
                      ? "Partly booked"
                      : status.kind === "open"
                        ? t("dateOpen", locale)
                        : "Loading"
                }`}
                aria-pressed={selectedDate === date}
                onClick={() => setSelectedDate(date)}
              >
                {day}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const visibleAmenities = venue.amenities.slice(0, 10);

  return (
    <div className="vd-page">
      {/* Sticky Section Anchor Bar on Scroll */}
      {showStickyNav && isWeb && (
        <nav className="vd-sticky-nav" aria-label="Space sections">
          <div className="vd-sticky-inner">
            <div className="vd-sticky-links">
              <a href="#photos">Photos</a>
              <a href="#rates">Rates</a>
              <a href="#availability">Availability</a>
              {hallPackages.length > 0 && <a href="#packages">Packages</a>}
              {venue.amenities.length > 0 && <a href="#amenities">Amenities</a>}
              {otherHalls.length > 0 && <a href="#other-spaces">Other Spaces</a>}
            </div>
            <div className="vd-sticky-cta">
              {estimatedTotal > 0 && (
                <div className="vd-sticky-price">
                  <strong>{formatETB(estimatedTotal, locale)}</strong>
                  <span>{priceLabel}</span>
                </div>
              )}
              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: "8px 16px", fontSize: "13px" }}
                onClick={() => navigateToBooking()}
              >
                Request Booking
              </button>
            </div>
          </div>
        </nav>
      )}

      {/* Breadcrumbs */}
      <div className="vd-breadcrumbs">
        <Link href="/venues">{t("venues", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{venue.area}</span>
        <span aria-hidden="true">/</span>
        <Link href={`/venues/${venue.id}`}>{venue.name}</Link>
        <span aria-hidden="true">/</span>
        <span>{hall.name}</span>
      </div>

      {/* Title Above Mosaic + Share / Save */}
      <header className="vd-title-row">
        <div>
          <h1>{hall.name}</h1>
          <p className="vd-hall-subtitle">
            Part of <Link href={`/venues/${venue.id}`}>{venue.name}</Link> · {venue.area}, Addis Ababa
          </p>
        </div>
        <div className="vd-title-actions">
          <button type="button" className="vd-ghost-btn" onClick={handleShare}>
            {copiedLink ? <Check size={15} aria-hidden="true" /> : <Share size={15} aria-hidden="true" />}
            {copiedLink ? "Copied" : "Share"}
          </button>
          <button
            type="button"
            className={`vd-ghost-btn ${isSaved ? "is-saved" : ""}`}
            onClick={() => toggleSavedVenue(venue.id)}
          >
            <Heart size={15} aria-hidden="true" />
            {isSaved ? "Saved" : "Save"}
          </button>
        </div>
      </header>

      {/* Photo Bento Mosaic */}
      <div id="photos" ref={mosaicRef} className="vd-mosaic-wrap">
        <div className="vd-mosaic" data-count={mosaicUrls.length}>
          {mosaicUrls.map((url, idx) => (
            <button
              key={`${url}-${idx}`}
              type="button"
              className="vd-mosaic-item"
              onClick={() => {
                setGalleryInitialUrl(url);
                setGalleryOpen(true);
              }}
              aria-label={`View ${hall.name} photo ${idx + 1}`}
            >
              <img src={url} alt={`${hall.name} photo ${idx + 1}`} />
            </button>
          ))}
        </div>
        <button
          type="button"
          className="vd-show-all-btn"
          onClick={() => {
            setGalleryInitialUrl(null);
            setGalleryOpen(true);
          }}
        >
          <Grid2x2 size={15} aria-hidden="true" />
          Show all {totalPhotoCount} photos
        </button>
      </div>

      {/* Main 2-Column Editorial + Sticky Booking Card */}
      <div className="vd-main-grid">
        <div className="vd-editorial">
          {/* Lead Meta & Specs */}
          <section className="vd-section">
            <div className="vd-lead-meta">
              <h2>
                {hallSettingLabel(hall.setting)} space at {venue.name}
              </h2>
              <p className="vd-lead-specs">
                Up to {formatNumber(hall.capacity, locale)} guests · {venue.area}, Addis Ababa
                {venue.verified ? " · Verified venue" : ""}
              </p>
              <div className="vd-lead-chips">
                <span className="vd-subtle-chip">{hallSettingLabel(hall.setting)}</span>
                <span className="vd-subtle-chip">{depositLabel}</span>
                <span className="vd-subtle-chip">Direct venue booking</span>
              </div>
            </div>
          </section>

          {/* Interactive Slot Rates */}
          <section id="rates" className="vd-section">
            <div>
              <h2>Rates &amp; time slots</h2>
              <p className="vd-section-sub">
                Select a time slot below to preview its rate in the booking panel.
              </p>
            </div>
            <div className="vd-rates-strip">
              <button
                type="button"
                className={`vd-rate-cell is-interactive ${selectedSlot === "fullDay" && !selectedPkg ? "is-active" : ""}`}
                onClick={() => {
                  setSelectedPackageId(null);
                  setSelectedSlot("fullDay");
                }}
              >
                <span>Full Day (08:00–22:00)</span>
                <strong>{fullDayPrice > 0 ? formatETB(fullDayPrice, locale) : "On request"}</strong>
              </button>
              <button
                type="button"
                className={`vd-rate-cell is-interactive ${selectedSlot === "morning" && !selectedPkg ? "is-active" : ""}`}
                onClick={() => {
                  setSelectedPackageId(null);
                  setSelectedSlot("morning");
                }}
              >
                <span>Morning (08:00–14:00)</span>
                <strong>{morningPrice > 0 ? formatETB(morningPrice, locale) : "—"}</strong>
              </button>
              <button
                type="button"
                className={`vd-rate-cell is-interactive ${selectedSlot === "evening" && !selectedPkg ? "is-active" : ""}`}
                onClick={() => {
                  setSelectedPackageId(null);
                  setSelectedSlot("evening");
                }}
              >
                <span>Evening (15:00–22:00)</span>
                <strong>{eveningPrice > 0 ? formatETB(eveningPrice, locale) : "—"}</strong>
              </button>
            </div>
          </section>

          {/* About & Highlights */}
          <section className="vd-section">
            <h2>About this space</h2>
            {hall.notes && <p className="vd-description">{hall.notes}</p>}
            <div className="vd-highlights">
              <div className="vd-highlight-row">
                <Users size={22} className="vd-highlight-icon" aria-hidden="true" />
                <div>
                  <strong>Capacity for up to {formatNumber(hall.capacity, locale)} guests</strong>
                  <span>{hallSettingLabel(hall.setting)} layout configured for events and gatherings.</span>
                </div>
              </div>
              <div className="vd-highlight-row">
                <Clock size={22} className="vd-highlight-icon" aria-hidden="true" />
                <div>
                  <strong>Flexible day parts</strong>
                  <span>Reserve Morning (08:00–14:00), Evening (15:00–22:00), or Full Day.</span>
                </div>
              </div>
              <div className="vd-highlight-row">
                <DoorOpen size={22} className="vd-highlight-icon" aria-hidden="true" />
                <div>
                  <strong>Independent scheduling</strong>
                  <span>Availability below applies strictly to {hall.name}.</span>
                </div>
              </div>
              {venue.verified && (
                <div className="vd-highlight-row">
                  <ShieldCheck size={22} className="vd-highlight-icon" aria-hidden="true" />
                  <div>
                    <strong>Verified property</strong>
                    <span>Details and venue team reviewed by Addis Gathering.</span>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Dedicated Single-Hall 2-Month Availability Calendar */}
          <section id="availability" className="vd-section">
            <div className="vd-cal-head">
              <div>
                <h2>
                  <CalendarDays
                    size={19}
                    style={{ display: "inline", verticalAlign: "-3px", marginRight: "8px" }}
                    aria-hidden="true"
                  />
                  {selectedDate
                    ? `Selected: ${formatDate(selectedDate, locale)}`
                    : `${hall.name} availability`}
                </h2>
                <p className="vd-section-sub">
                  Pick a date to check Morning, Evening, and Full-Day openings for this space.
                </p>
              </div>
              {selectedDate && (
                <button
                  type="button"
                  className="vd-text-btn"
                  onClick={() => setSelectedDate("")}
                >
                  Clear date
                </button>
              )}
            </div>

            {calendar ? (
              calendar({
                selectedDate,
                onSelectDate: setSelectedDate,
                heldDates: hallHeldDates,
                venueId: venue.id,
              })
            ) : (
              <>
                <div className="vd-cal-months">
                  {renderMonthGrid(availabilityMonthStart, true, false)}
                  {renderMonthGrid(secondMonthStart, false, true)}
                </div>

                {selectedDate && selectedFree && (
                  <div className="vd-slot-pills">
                    <button
                      type="button"
                      disabled={!selectedFree.morning}
                      className={`vd-slot-pill ${selectedFree.morning ? "is-open" : "is-booked"} ${selectedSlot === "morning" && selectedFree.morning ? "is-chosen" : ""}`}
                      onClick={() => {
                        setSelectedPackageId(null);
                        setSelectedSlot("morning");
                      }}
                    >
                      Morning (08–14): {selectedFree.morning ? "Open" : "Booked"}
                    </button>
                    <button
                      type="button"
                      disabled={!selectedFree.evening}
                      className={`vd-slot-pill ${selectedFree.evening ? "is-open" : "is-booked"} ${selectedSlot === "evening" && selectedFree.evening ? "is-chosen" : ""}`}
                      onClick={() => {
                        setSelectedPackageId(null);
                        setSelectedSlot("evening");
                      }}
                    >
                      Evening (15–22): {selectedFree.evening ? "Open" : "Booked"}
                    </button>
                    <button
                      type="button"
                      disabled={!selectedFree.fullDay}
                      className={`vd-slot-pill ${selectedFree.fullDay ? "is-open" : "is-booked"} ${selectedSlot === "fullDay" && selectedFree.fullDay ? "is-chosen" : ""}`}
                      onClick={() => {
                        setSelectedPackageId(null);
                        setSelectedSlot("fullDay");
                      }}
                    >
                      Full Day (08–22): {selectedFree.fullDay ? "Open" : "Booked"}
                    </button>
                  </div>
                )}

                <div className="vd-cal-footer">
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "12px" }}>
                    <span className="legend-dot open" /> Open
                    <span className="legend-dot partial" /> Partial
                    <span className="legend-dot held" /> Booked
                  </span>
                </div>
              </>
            )}
          </section>

          {/* Packages for this hall */}
          {hallPackages.length > 0 && (
            <section id="packages" className="vd-section">
              <div>
                <h2>Packages for {hall.name} ({hallPackages.length})</h2>
                <p className="vd-section-sub">
                  Select a package to preview the estimate in the booking panel.
                </p>
              </div>
              <div className="vd-packages-grid">
                {hallPackages.map((pkg) => {
                  const isSelected = Boolean(pkg.id && selectedPackageId === pkg.id);
                  return (
                    <article
                      key={pkg.id || pkg.name}
                      className={`vd-pkg-card ${isSelected ? "is-selected" : ""}`}
                    >
                      <h3>{pkg.name}</h3>
                      <p>{pkg.description}</p>
                      <div className="vd-pkg-price">
                        {pkg.price > 0
                          ? `${formatETB(pkg.price, locale)}${pkg.pricingModel === "per_guest" ? " / guest" : ""}`
                          : "Custom Quote"}
                      </div>
                      <div style={{ marginTop: "auto", paddingTop: "6px", display: "flex", gap: "8px" }}>
                        {pkg.id && (
                          <button
                            type="button"
                            className={`btn ${isSelected ? "btn-primary" : "btn-secondary"}`}
                            style={{ fontSize: "12.5px", padding: "6px 12px" }}
                            onClick={() => setSelectedPackageId(isSelected ? null : pkg.id!)}
                          >
                            {isSelected ? "Selected" : "Select"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-outline"
                          style={{ fontSize: "12.5px", padding: "6px 12px" }}
                          onClick={() => navigateToBooking({ packageId: pkg.id })}
                        >
                          Book
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Included Venue Amenities */}
          {venue.amenities.length > 0 && (
            <section id="amenities" className="vd-section">
              <h2>Included venue amenities</h2>
              <div className="vd-amenities-grid">
                {visibleAmenities.map((item: string) => (
                  <div className="vd-amenity-item" key={item}>
                    {amenityIcon(item)}
                    <span>{amenityLabel(item, locale)}</span>
                  </div>
                ))}
              </div>
              {venue.amenities.length > 10 && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: "fit-content", fontSize: "13px" }}
                  onClick={() => setAmenitiesOpen(true)}
                >
                  Show all {venue.amenities.length} amenities
                </button>
              )}
            </section>
          )}

          {/* Other Spaces at This Venue */}
          {otherHalls.length > 0 && (
            <section id="other-spaces" className="vd-section">
              <div className="vd-cal-head">
                <div>
                  <h2>Other spaces at {venue.name}</h2>
                  <p className="vd-section-sub">
                    Compare capacities and rates across all halls at this venue.
                  </p>
                </div>
                <Link className="vd-text-btn" href={`/venues/${venue.id}`}>
                  View full venue overview
                </Link>
              </div>
              <div className="vd-halls-grid">
                {otherHalls.map((other) => {
                  const otherPhotos = Array.isArray(other.photos) ? other.photos.filter(Boolean) : [];
                  const cover = otherPhotos[0] || fallbackPhoto;
                  return (
                    <article key={other.id} className="vd-hall-card">
                      <Link
                        className="vd-hall-media"
                        href={`/venues/${venue.id}/halls/${other.id}`}
                        aria-label={`Explore ${other.name}`}
                      >
                        <img src={cover} alt={other.name} loading="lazy" />
                        <span className="vd-hall-media-tag">{hallSettingLabel(other.setting)}</span>
                        {otherPhotos.length > 0 && (
                          <span className="vd-hall-media-count">
                            {otherPhotos.length} photo{otherPhotos.length === 1 ? "" : "s"}
                          </span>
                        )}
                      </Link>
                      <div className="vd-hall-body">
                        <h3>
                          <Link
                            href={`/venues/${venue.id}/halls/${other.id}`}
                            className="vd-hall-title-link"
                          >
                            {other.name}
                          </Link>
                        </h3>
                        <div className="vd-hall-meta">
                          Up to {formatNumber(other.capacity, locale)} guests
                        </div>
                        <div className="vd-hall-price">
                          {other.pricePerDayEtb > 0 ? (
                            <>
                              <strong>{formatETB(other.pricePerDayEtb, locale)}</strong>{" "}
                              <span>/ day</span>
                            </>
                          ) : (
                            <span>Price on request</span>
                          )}
                        </div>
                        <div className="vd-hall-actions">
                          <Link
                            className="btn btn-secondary"
                            style={{ fontSize: "12.5px", padding: "6px 12px", flex: 1, justifyContent: "center" }}
                            href={`/venues/${venue.id}/halls/${other.id}`}
                          >
                            View space
                          </Link>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Things to know */}
          <section className="vd-section">
            <h2>Things to know</h2>
            <div className="vd-things-grid">
              <div className="vd-thing-col">
                <h3>
                  <Gem size={16} aria-hidden="true" />
                  Deposit &amp; booking
                </h3>
                <p>
                  {depositLabel} required to lock your event date once confirmed by the venue.
                </p>
                <span>Direct bank / Telebirr transfer accepted.</span>
              </div>
              <div className="vd-thing-col">
                <h3>
                  <FileText size={16} aria-hidden="true" />
                  Venue policies
                </h3>
                <p>{venue.policies || t("dateRule", locale)}</p>
              </div>
              <div className="vd-thing-col">
                <h3>
                  <Phone size={16} aria-hidden="true" />
                  Direct contact
                </h3>
                {venue.contactPhone && <span>{venue.contactPhone}</span>}
                {venue.contactEmail && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                    <Mail size={13} aria-hidden="true" /> {venue.contactEmail}
                  </span>
                )}
                {!venue.contactPhone && !venue.contactEmail && (
                  <p>Message the venue below for direct phone and email details.</p>
                )}
              </div>
            </div>
          </section>

          {/* Ask about this space */}
          <section id="hall-inquiry-box" className="vd-section">
            <div>
              <h2>Ask about {hall.name}</h2>
              <p className="vd-section-sub">
                Check seating layouts, custom catering, or AV options with {venue.name}.
              </p>
            </div>

            {isWeb && serverFaqs.length > 0 && (
              <ChatFaqChips
                faqs={serverFaqs}
                label="Quick answers — tap for an instant reply in chat"
                disabled={Boolean(faqSendingId)}
                loadingId={faqSendingId}
                onSelect={handleFaqTap}
              />
            )}

            {sessionStatus !== "authenticated" ? (
              <div>
                <Link
                  className="btn btn-secondary"
                  href={`/login?redirect=/venues/${venue.id}/halls/${hall.id}`}
                >
                  <MessageSquare size={15} aria-hidden="true" />
                  Sign in to message venue
                </Link>
              </div>
            ) : (
              <form onSubmit={submitHallInquiry} style={{ display: "grid", gap: "10px", maxWidth: "620px" }}>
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
                  placeholder={`Inquiry about ${hall.name} at ${venue.name}`}
                />
                <div className="form-grid-2col">
                  <div>
                    <label className="label" htmlFor="hall-inquiry-event-date">Event date</label>
                    <input
                      id="hall-inquiry-event-date"
                      type="date"
                      className="field"
                      value={inquiryEventDate || selectedDate}
                      onChange={(e) => setInquiryEventDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="hall-inquiry-guests">Guests</label>
                    <input
                      id="hall-inquiry-guests"
                      type="number"
                      min="1"
                      className="field"
                      value={inquiryGuestCount || bookingGuests}
                      onChange={(e) => setInquiryGuestCount(e.target.value)}
                      placeholder={`Up to ${hall.capacity}`}
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="hall-inquiry-start-time">Start time</label>
                    <input
                      id="hall-inquiry-start-time"
                      type="time"
                      className="field"
                      value={inquiryStartTime}
                      onChange={(e) => setInquiryStartTime(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="hall-inquiry-end-time">End time</label>
                    <input
                      id="hall-inquiry-end-time"
                      type="time"
                      className="field"
                      value={inquiryEndTime}
                      onChange={(e) => setInquiryEndTime(e.target.value)}
                    />
                  </div>
                </div>
                <textarea
                  className="field textarea"
                  value={inquiryBody}
                  onChange={(e) => setInquiryBody(e.target.value)}
                  placeholder={`Ask about ${hall.name} availability, seating, or outside vendors...`}
                  required
                />
                <button
                  type="submit"
                  className="btn btn-secondary"
                  style={{ width: "fit-content" }}
                  disabled={inquirySending || !inquiryBody.trim()}
                >
                  {inquirySending ? "Sending…" : "Send Message"}
                </button>
              </form>
            )}
          </section>
        </div>

        {/* Sticky Floating Right Booking Card */}
        <aside className="vd-booking-wrap" aria-label={`Book ${hall.name}`}>
          <div className="vd-demand-pill">
            <Sparkles size={15} aria-hidden="true" />
            <span>
              {hall.name} · Up to {formatNumber(hall.capacity, locale)} guests
            </span>
          </div>

          <div className="vd-booking-card">
            <div className="vd-booking-price">
              <strong>
                {estimatedTotal > 0 ? formatETB(estimatedTotal, locale) : "Price on request"}
              </strong>
              {estimatedTotal > 0 && <span>{priceLabel}</span>}
            </div>

            <div className="vd-input-box">
              <div className="vd-input-row-2">
                <div className="vd-input-cell">
                  <label htmlFor="hd-date-input">Event Date</label>
                  <input
                    id="hd-date-input"
                    type="date"
                    value={selectedDate}
                    min={todayKey}
                    onChange={(e) => setSelectedDate(e.target.value)}
                  />
                </div>
                <div className="vd-input-cell">
                  <label htmlFor="hd-slot-select">Time Slot</label>
                  <select
                    id="hd-slot-select"
                    value={selectedSlot}
                    onChange={(e) => {
                      setSelectedPackageId(null);
                      setSelectedSlot(e.target.value as "fullDay" | "morning" | "evening");
                    }}
                  >
                    <option value="fullDay">Full Day</option>
                    <option value="morning">Morning</option>
                    <option value="evening">Evening</option>
                  </select>
                </div>
              </div>

              <div className="vd-input-cell">
                <label htmlFor="hd-guests-input">Guests</label>
                <input
                  id="hd-guests-input"
                  type="number"
                  min={1}
                  max={hall.capacity}
                  placeholder={`Up to ${hall.capacity}`}
                  value={bookingGuests}
                  onChange={(e) => setBookingGuests(e.target.value)}
                />
              </div>
            </div>

            {overCapacity && (
              <p className="vd-capacity-warn">
                {hall.name} seats up to {formatNumber(hall.capacity, locale)} guests.{" "}
                {otherHalls.length > 0 && (
                  <a href="#other-spaces" className="vd-text-btn" style={{ fontSize: "12px" }}>
                    Compare other halls
                  </a>
                )}
              </p>
            )}

            {selectedPkg && (
              <div className="vd-pkg-selected">
                <span>Package: {selectedPkg.name}</span>
                <button
                  type="button"
                  aria-label="Clear package"
                  onClick={() => setSelectedPackageId(null)}
                >
                  <X size={14} />
                </button>
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary vd-booking-cta"
              onClick={() => navigateToBooking()}
            >
              Request Booking
            </button>

            <p className="vd-booking-reassurance">You won&apos;t be charged yet</p>

            {estimatedTotal > 0 && (
              <div className="vd-breakdown">
                <div className="vd-breakdown-row">
                  <span>
                    {selectedPkg
                      ? selectedPkg.name
                      : `${hall.name} (${selectedSlot === "morning" ? "Morning" : selectedSlot === "evening" ? "Evening" : "Full Day"})`}
                  </span>
                  <strong>{formatETB(estimatedTotal, locale)}</strong>
                </div>
                {estimatedDeposit > 0 && (
                  <div className="vd-breakdown-row is-total">
                    <span>Deposit to lock date</span>
                    <strong>{formatETB(estimatedDeposit, locale)}</strong>
                  </div>
                )}
              </div>
            )}

            <a
              className="btn btn-secondary vd-booking-cta"
              href="#hall-inquiry-box"
              style={{ fontSize: "13px", padding: "10px 14px" }}
            >
              <MessageSquare size={15} aria-hidden="true" />
              Ask about this space
            </a>

            <Link
              className="vd-text-btn"
              href={`/venues/${venue.id}`}
              style={{ justifySelf: "center", fontSize: "13px" }}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              Back to {venue.name}
            </Link>

            {otherHalls.length > 0 && (
              <a
                href="#other-spaces"
                className="vd-text-btn"
                style={{ justifySelf: "center", fontSize: "12.5px", color: "var(--muted)" }}
              >
                Compare other halls ({otherHalls.length})
              </a>
            )}
          </div>
        </aside>
      </div>

      {/* Full Categorized Photo Tour Modal */}
      {galleryOpen && (
        <VenueGalleryModal
          venueName={hall.name}
          sections={gallerySections}
          initialPhotoUrl={galleryInitialUrl}
          onClose={() => setGalleryOpen(false)}
        />
      )}

      {/* All Amenities Modal */}
      {amenitiesOpen && (
        <div
          className="vd-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="All amenities"
          onClick={() => setAmenitiesOpen(false)}
        >
          <div className="vd-modal-sheet is-narrow" onClick={(e) => e.stopPropagation()}>
            <div className="vd-modal-head">
              <div>
                <h2>Included venue amenities</h2>
                <p>{venue.amenities.length} amenities</p>
              </div>
              <button
                type="button"
                className="vd-modal-close"
                onClick={() => setAmenitiesOpen(false)}
                aria-label="Close amenities"
              >
                <X size={18} />
              </button>
            </div>
            <div className="vd-modal-body">
              <div style={{ display: "grid", gap: "14px" }}>
                {venue.amenities.map((item: string) => (
                  <div
                    className="vd-amenity-item"
                    key={item}
                    style={{ paddingBottom: "12px", borderBottom: "1px solid var(--line)" }}
                  >
                    {amenityIcon(item)}
                    <span>{amenityLabel(item, locale)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
