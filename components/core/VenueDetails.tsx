"use client";

import "@/app/styles/venue-detail-airbnb.css";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavBase, useRouter } from "@/lib/nav";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import {
  ArrowRight,
  Check,
  Clock,
  DoorOpen,
  Heart,
  MapPin,
  MessageSquare,
  Share,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { formatDate, formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { venueTypeLabel } from "@/lib/venues";
import { venueImage } from "@/lib/images";
import { VenueGalleryModal, type GallerySection } from "./VenueGalleryModal";
import { AvailabilityCalendar2Month } from "./listing/AvailabilityCalendar2Month";
import { ListingAmenitiesSection, amenityIcon } from "./listing/ListingAmenitiesSection";
import { ListingInquirySection } from "./listing/ListingInquirySection";
import { filterPackagesForHall, validateGuestCountForSelection } from "@/lib/booking-package-rules";
import { computeVenuePriceBasis, formatPriceUnitSuffix } from "@/lib/venue-price-basis";
import { ListingPhotoMosaic } from "./listing/ListingPhotoMosaic";
import { ListingThingsToKnow } from "./listing/ListingThingsToKnow";
import {
  computeDepositAmount,
  dateKey,
  hallSettingLabel,
  monthKey,
  readHallFree,
  type ListingFaqItem,
  type PublicAvailabilityDay,
  type PublicAvailabilityHall,
  type VenueCalendarSlotProps,
  type VenueHallDetailItem,
} from "./listing/listing-helpers";

export {
  amenityIcon,
  hallSettingLabel,
  readHallFree,
  type PublicAvailabilityDay,
  type PublicAvailabilityHall,
  type VenueCalendarSlotProps,
  type VenueHallDetailItem,
};

interface ServerPackage {
  id: string;
  hallId?: string | null;
  name: string;
  priceEtb: number;
  description?: string | null;
  pricingModel?: "flat" | "per_guest";
  minGuests?: number | null;
  maxGuests?: number | null;
}

export function VenueDetails({
  venueId,
  calendar,
}: {
  venueId: string;
  calendar?: (props: VenueCalendarSlotProps) => React.ReactNode;
}) {
  const { locale, venues, vendors, savedVenues, toggleSavedVenue } = useDemo();
  const { status: sessionStatus } = useSession();
  const isWeb = useNavBase() === "";
  const router = useRouter();

  const catalogVenue = venues.find((item) => item.id === venueId);
  const [serverVenue, setServerVenue] = useState<any>(null);
  const [halls, setHalls] = useState<VenueHallDetailItem[]>([]);
  const [serverPackages, setServerPackages] = useState<ServerPackage[]>([]);
  const [serverFaqs, setServerFaqs] = useState<ListingFaqItem[]>([]);
  const [availabilityMonth, setAvailabilityMonth] = useState(monthKey(new Date()));
  const [availabilityDays, setAvailabilityDays] = useState<PublicAvailabilityDay[]>([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityHallId, setAvailabilityHallId] = useState("");
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [selectedDate, setSelectedDate] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<"fullDay" | "morning" | "evening">("fullDay");
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(null);
  const [bookingGuests, setBookingGuests] = useState("");
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryInitialUrl, setGalleryInitialUrl] = useState<string | null>(null);
  const [showFullDesc, setShowFullDesc] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showStickyNav, setShowStickyNav] = useState(false);

  const mosaicRef = useRef<HTMLDivElement | null>(null);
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
  }, [serverVenue?.id]);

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
      const toDate = dateKey(new Date(cursor.getFullYear(), cursor.getMonth() + 2, 0, 12));
      if (!silent) setAvailabilityLoading(true);

      fetch(`/api/venues/${encodeURIComponent(venueId)}/availability?from=${fromDate}&to=${toDate}`)
        .then((res) => (res.ok ? res.json() : { days: [] }))
        .then((data) => setAvailabilityDays(Array.isArray(data.days) ? data.days : []))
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

  // Drop a package that the newly chosen hall cannot host (kept above early returns per Rules of Hooks).
  useEffect(() => {
    if (!selectedPackageId || !availabilityHallId) return;
    const hall = halls.find((h) => h.id === availabilityHallId);
    const pkg = serverPackages.find((p) => p.id === selectedPackageId);
    if (hall && pkg && filterPackagesForHall([pkg], hall).length === 0) {
      setSelectedPackageId(null);
    }
  }, [selectedPackageId, availabilityHallId, halls, serverPackages]);

  const venuePriceBasis = computeVenuePriceBasis({
    startingPriceEtb: serverVenue
      ? Number(serverVenue.startingPriceEtb ?? catalogVenue?.price ?? 0)
      : catalogVenue?.price ?? 0,
    halls,
    packages: serverPackages,
  });

  const venue = serverVenue
    ? {
        id: serverVenue.id as string,
        name: serverVenue.name as string,
        area: serverVenue.area as string,
        type: serverVenue.type as string,
        capacity:
          halls.length > 0
            ? Math.max(...halls.map((h) => h.capacity))
            : catalogVenue?.capacity ?? 0,
        price: venuePriceBasis.minPriceEtb,
        priceUnit: venuePriceBasis.priceUnit,
        description: (serverVenue.description || "") as string,
        amenities: (Array.isArray(serverVenue.amenities) ? serverVenue.amenities : []).filter((a: string) => a?.trim()),
        photos: (Array.isArray(serverVenue.photos) ? serverVenue.photos : []).filter(Boolean) as string[],
        policies: (serverVenue.policies || undefined) as string | undefined,
        contactPhone: (serverVenue.contactPhone || undefined) as string | undefined,
        contactEmail: (serverVenue.contactEmail || undefined) as string | undefined,
        verified: Boolean(serverVenue.verified),
        depositType: (serverVenue.depositType === "fixed" ? "fixed" : "percentage") as "percentage" | "fixed",
        depositValue: Number(serverVenue.depositValue ?? 25),
        rating: catalogVenue?.rating,
        mapLink: catalogVenue?.mapLink,
      }
    : catalogVenue
      ? {
          ...catalogVenue,
          amenities: (catalogVenue.amenities || []).filter((a) => a.trim()),
          photos: (catalogVenue.photos || []).filter(Boolean),
          depositType: "percentage" as const,
          depositValue: 25,
          contactPhone: undefined as string | undefined,
          contactEmail: undefined as string | undefined,
        }
      : null;

  const availabilityMonthStart = new Date(`${availabilityMonth}T12:00:00`);
  const availabilityByDate = useMemo(
    () => new Map(availabilityDays.map((day) => [day.date, day])),
    [availabilityDays]
  );

  const shiftAvailabilityMonth = (offset: number) => {
    setAvailabilityMonth(
      monthKey(new Date(availabilityMonthStart.getFullYear(), availabilityMonthStart.getMonth() + offset, 1, 12))
    );
  };

  const filterDayHalls = useCallback(
    (day: PublicAvailabilityDay | undefined) => {
      if (!day?.halls?.length) return [];
      return availabilityHallId ? day.halls.filter((h) => h.hallId === availabilityHallId) : day.halls;
    },
    [availabilityHallId]
  );

  const filteredHeldDates = useMemo(
    () =>
      availabilityDays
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
        .map((d) => d.date),
    [availabilityDays, filterDayHalls]
  );

  const getAvailabilityStatus = (date: string) => {
    const relevant = filterDayHalls(availabilityByDate.get(date));
    if (!relevant.length) return { kind: "unknown" as const };
    const total = relevant.length * 3;
    const free = relevant.reduce((count, hall) => {
      const f = readHallFree(hall);
      return count + Number(f.fullDay) + Number(f.morning) + Number(f.evening);
    }, 0);
    return { kind: free === 0 ? ("held" as const) : free === total ? ("open" as const) : ("partial" as const) };
  };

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

  const fallbackPhoto = venue.photos[0] || venueImage(venue);
  const isSaved = (savedVenues ?? []).includes(venue.id);

  const gallerySections: GallerySection[] = [];
  if (venue.photos.length > 0) {
    gallerySections.push({
      id: "venue-overview",
      title: venue.name,
      subtitle: `${venue.area} · Overview`,
      photos: venue.photos,
    });
  }
  for (const h of halls) {
    const hPhotos = Array.isArray(h.photos) ? h.photos.filter(Boolean) : [];
    if (hPhotos.length > 0) {
      gallerySections.push({
        id: `hall-${h.id}`,
        title: h.name,
        subtitle: `${hallSettingLabel(h.setting)} · Up to ${formatNumber(h.capacity, locale)} guests`,
        photos: hPhotos,
      });
    }
  }
  if (gallerySections.length === 0) {
    gallerySections.push({ id: "venue-fallback", title: venue.name, photos: [fallbackPhoto] });
  }

  const mosaicUrls: string[] = [];
  const seenUrls = new Set<string>();
  for (const url of [...venue.photos, ...halls.flatMap((h) => h.photos || [])]) {
    if (url && !seenUrls.has(url)) {
      seenUrls.add(url);
      mosaicUrls.push(url);
    }
    if (mosaicUrls.length === 5) break;
  }
  if (mosaicUrls.length === 0) mosaicUrls.push(fallbackPhoto);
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
          minGuests: pkg.minGuests ?? null,
          maxGuests: pkg.maxGuests ?? null,
        }))
      : catalogVenue?.packages && catalogVenue.packages.length > 0
        ? catalogVenue.packages
        : [];

  const selectedHall = availabilityHallId ? halls.find((h) => h.id === availabilityHallId) || null : null;
  const selectedPkg = selectedPackageId ? packages.find((p) => p.id === selectedPackageId) || null : null;

  const guestNum = Number(bookingGuests) || 0;
  const guestValidation = bookingGuests.trim()
    ? validateGuestCountForSelection({
        guests: Number(bookingGuests),
        hall: selectedHall,
        pkg: selectedPkg,
        fallbackMaxCapacity: venue.capacity || 1000,
      })
    : null;
  let estimatedTotal = venue.price;
  let priceLabel = formatPriceUnitSuffix(venue.priceUnit);
  if (selectedPkg && selectedPkg.price > 0) {
    if (selectedPkg.pricingModel === "per_guest") {
      estimatedTotal = guestNum > 0 ? selectedPkg.price * guestNum : selectedPkg.price;
      priceLabel = guestNum > 0 ? `for ${guestNum} guests` : "/ guest";
    } else {
      estimatedTotal = selectedPkg.price;
      priceLabel = "package";
    }
  } else if (selectedHall) {
    estimatedTotal = Number(
      (selectedSlot === "morning"
        ? selectedHall.morningPriceEtb || selectedHall.pricePerDayEtb
        : selectedSlot === "evening"
          ? selectedHall.eveningPriceEtb || selectedHall.pricePerDayEtb
          : selectedHall.pricePerDayEtb) || 0
    );
    priceLabel =
      selectedSlot === "morning" ? "morning slot" : selectedSlot === "evening" ? "evening slot" : "full day";
  }

  const estimatedDeposit = computeDepositAmount(estimatedTotal, venue.depositType, venue.depositValue);
  const depositLabel =
    venue.depositType === "fixed"
      ? `${formatETB(venue.depositValue, locale)} deposit`
      : `${venue.depositValue}% deposit`;

  const selectedDayEntries = selectedDate ? filterDayHalls(availabilityByDate.get(selectedDate)) : [];
  const mainSelectedSlots = selectedDayEntries.length
    ? {
        morning: selectedDayEntries.some((h) => readHallFree(h).morning),
        evening: selectedDayEntries.some((h) => readHallFree(h).evening),
        fullDay: selectedDayEntries.some((h) => readHallFree(h).fullDay),
      }
    : null;

  const navigateToBooking = (opts?: { hallId?: string; date?: string; packageId?: string }) => {
    const params = new URLSearchParams();
    params.set("venue", venue.id);
    const hId = opts?.hallId ?? availabilityHallId;
    const d = opts?.date ?? selectedDate;
    const pId = opts?.packageId ?? selectedPackageId ?? undefined;
    if (hId) params.set("hallId", hId);
    if (d) params.set("date", d);
    params.set("slot", selectedSlot);
    if (bookingGuests.trim()) params.set("guests", bookingGuests.trim());
    if (pId) {
      params.set("packageId", pId);
      const match = packages.find((p) => p.id === pId);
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

  const descIsLong = venue.description.length > 260;
  const shownDescription =
    descIsLong && !showFullDesc ? `${venue.description.slice(0, 260).trim()}…` : venue.description;
  const activeVendors = vendors.filter((v) => v.status === "Active").slice(0, 3);

  return (
    <div className="vd-page">
      {showStickyNav && isWeb && (
        <nav className="vd-sticky-nav" aria-label="Venue sections">
          <div className="vd-sticky-inner">
            <div className="vd-sticky-links">
              <a href="#photos">Photos</a>
              {halls.length > 0 && <a href="#spaces">Spaces</a>}
              {venue.amenities.length > 0 && <a href="#amenities">Amenities</a>}
              {packages.length > 0 && <a href="#packages">Packages</a>}
              <a href="#availability">Availability</a>
              <a href="#location">Location</a>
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

      <div className="vd-breadcrumbs">
        <Link href="/venues">{t("venues", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{venue.area}</span>
        <span aria-hidden="true">/</span>
        <span>{venue.name}</span>
      </div>

      <header className="vd-title-row">
        <h1>{venue.name}</h1>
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

      <ListingPhotoMosaic
        mosaicRef={mosaicRef}
        photos={mosaicUrls}
        title={venue.name}
        totalPhotoCount={totalPhotoCount}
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
                {venueTypeLabel(venue.type, locale)} in {venue.area}, Addis Ababa
              </h2>
              <p className="vd-lead-specs">
                {venue.capacity > 0
                  ? `Up to ${formatNumber(venue.capacity, locale)} guests`
                  : "Flexible guest capacity"}
                {halls.length > 0 ? ` · ${halls.length} bookable space${halls.length === 1 ? "" : "s"}` : ""}
                {venue.verified ? " · Verified venue" : ""}
              </p>
              <div className="vd-lead-chips">
                <span className="vd-subtle-chip">{depositLabel}</span>
                <span className="vd-subtle-chip">Direct venue booking</span>
                <span className="vd-subtle-chip">No booking fees to browse</span>
              </div>
            </div>

            <div className="vd-trust-bar">
              <div className="vd-trust-lead">
                <span className="vd-trust-badge" aria-hidden="true">
                  <Sparkles size={18} />
                </span>
                <div>
                  <strong>{venue.verified ? "Verified on Addis Gathering" : "Listed on Addis Gathering"}</strong>
                  <span>Real-time hall availability &amp; direct quotes</span>
                </div>
              </div>
              <div className="vd-trust-stat">
                <strong>{halls.length || 1}</strong>
                <span>{halls.length === 1 ? "Hall" : "Halls"}</span>
              </div>
              <div className="vd-trust-stat">
                <strong>{venue.capacity > 0 ? formatNumber(venue.capacity, locale) : "—"}</strong>
                <span>Max guests</span>
              </div>
              <div className="vd-trust-stat">
                <strong>{typeof venue.rating === "number" ? venue.rating.toFixed(1) : "New"}</strong>
                <span>Rating</span>
              </div>
            </div>
          </section>

          <section className="vd-section">
            <div className="vd-highlights">
              {venue.verified && (
                <div className="vd-highlight-row">
                  <ShieldCheck size={22} className="vd-highlight-icon" aria-hidden="true" />
                  <div>
                    <strong>Verified property</strong>
                    <span>Details and venue team reviewed by Addis Gathering.</span>
                  </div>
                </div>
              )}
              <div className="vd-highlight-row">
                <Clock size={22} className="vd-highlight-icon" aria-hidden="true" />
                <div>
                  <strong>Flexible day parts</strong>
                  <span>Book Morning (08:00–14:00), Evening (15:00–22:00), or Full Day.</span>
                </div>
              </div>
              <div className="vd-highlight-row">
                <MapPin size={22} className="vd-highlight-icon" aria-hidden="true" />
                <div>
                  <strong>Prime {venue.area} location</strong>
                  <span>Easy guest access in {venue.area}, Addis Ababa.</span>
                </div>
              </div>
              <div className="vd-highlight-row">
                <DoorOpen size={22} className="vd-highlight-icon" aria-hidden="true" />
                <div>
                  <strong>Independent hall scheduling</strong>
                  <span>Reserve a single hall or compare capacities and rates side by side.</span>
                </div>
              </div>
            </div>
          </section>

          {venue.description && (
            <section className="vd-section">
              <h2>About this venue</h2>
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

          {halls.length > 0 && (
            <section id="spaces" className="vd-section">
              <div>
                <h2>Spaces &amp; halls ({halls.length})</h2>
                <p className="vd-section-sub">
                  Open any hall for its full photo gallery, hourly slots, and dedicated availability calendar.
                </p>
              </div>
              <div className="vd-halls-grid">
                {halls.map((h) => {
                  const hPhotos = Array.isArray(h.photos) ? h.photos.filter(Boolean) : [];
                  const cover = hPhotos[0] || fallbackPhoto;
                  const isSelected = availabilityHallId === h.id;
                  return (
                    <article key={h.id} className={`vd-hall-card ${isSelected ? "is-selected" : ""}`}>
                      <Link
                        className="vd-hall-media"
                        href={`/venues/${venue.id}/halls/${h.id}`}
                        aria-label={`Explore ${h.name}`}
                      >
                        <img src={cover} alt={h.name} loading="lazy" />
                        <span className="vd-hall-media-tag">{hallSettingLabel(h.setting)}</span>
                        {hPhotos.length > 0 && (
                          <span className="vd-hall-media-count">
                            {hPhotos.length} photo{hPhotos.length === 1 ? "" : "s"}
                          </span>
                        )}
                      </Link>
                      <div className="vd-hall-body">
                        <h3>
                          <Link href={`/venues/${venue.id}/halls/${h.id}`} className="vd-hall-title-link">
                            {h.name}
                          </Link>
                        </h3>
                        <div className="vd-hall-meta">
                          Up to {formatNumber(h.capacity, locale)} guests
                        </div>
                        <div className="vd-hall-price">
                          {h.pricePerDayEtb > 0 ? (
                            <>
                              <strong>{formatETB(h.pricePerDayEtb, locale)}</strong> <span>/ day</span>
                            </>
                          ) : (
                            <span>Price on request</span>
                          )}
                        </div>
                        <div className="vd-hall-actions">
                          <Link
                            className="btn btn-secondary"
                            style={{ fontSize: "12.5px", padding: "6px 12px", flex: 1, justifyContent: "center" }}
                            href={`/venues/${venue.id}/halls/${h.id}`}
                          >
                            View space
                          </Link>
                          <button
                            type="button"
                            className={`btn ${isSelected ? "btn-primary" : "btn-outline"}`}
                            style={{ fontSize: "12.5px", padding: "6px 12px" }}
                            onClick={() => setAvailabilityHallId(isSelected ? "" : h.id)}
                          >
                            {isSelected ? "Selected" : "Select"}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          <ListingAmenitiesSection
            heading="What this venue offers"
            amenities={venue.amenities}
            locale={locale}
          />

          {packages.length > 0 && (
            <section id="packages" className="vd-section">
              <div>
                <h2>Event packages ({packages.length})</h2>
                <p className="vd-section-sub">
                  Select a package to preview the estimate in the booking panel.
                </p>
              </div>
              <div className="vd-packages-grid">
                {packages.map((pkg) => {
                  const isSelected = Boolean(pkg.id && selectedPackageId === pkg.id);
                  const scopedHall = pkg.hallId ? halls.find((h) => h.id === pkg.hallId) : null;
                  return (
                    <article
                      key={pkg.id || pkg.name}
                      className={`vd-pkg-card ${isSelected ? "is-selected" : ""}`}
                    >
                      <h3>{pkg.name}</h3>
                      {scopedHall && (
                        <span style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--teal)" }}>
                          {scopedHall.name}
                        </span>
                      )}
                      {(pkg.minGuests || pkg.maxGuests) && (
                        <span style={{ fontSize: "11.5px", color: "var(--muted)" }}>
                          {pkg.minGuests && pkg.maxGuests
                            ? `${formatNumber(pkg.minGuests, locale)}–${formatNumber(pkg.maxGuests, locale)} guests`
                            : pkg.minGuests
                              ? `Min ${formatNumber(pkg.minGuests, locale)} guests`
                              : `Up to ${formatNumber(pkg.maxGuests!, locale)} guests`}
                        </span>
                      )}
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
                            onClick={() => {
                              setSelectedPackageId(isSelected ? null : pkg.id!);
                              if (pkg.hallId) setAvailabilityHallId(pkg.hallId);
                            }}
                          >
                            {isSelected ? "Selected" : "Select"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-outline"
                          style={{ fontSize: "12.5px", padding: "6px 12px" }}
                          onClick={() =>
                            navigateToBooking({
                              hallId: pkg.hallId || undefined,
                              packageId: pkg.id,
                            })
                          }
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

          <section id="availability" className="vd-section">
            <div className="vd-cal-head">
              <div>
                <h2>
                  {selectedDate
                    ? `Selected: ${formatDate(selectedDate, locale)}`
                    : `Select event date in ${venue.area}`}
                </h2>
                <p className="vd-section-sub">
                  {selectedHall
                    ? `Showing availability for ${selectedHall.name}`
                    : "Showing combined availability across all halls"}
                  {" · "}Dates are held after venue acceptance and verified deposit.
                </p>
              </div>
              {halls.length > 1 && (
                <select
                  className="field"
                  style={{ width: "auto", minWidth: "180px", fontSize: "13px" }}
                  aria-label="Filter calendar by hall"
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
              )}
            </div>

            {calendar ? (
              calendar({
                selectedDate,
                onSelectDate: setSelectedDate,
                heldDates: filteredHeldDates,
                venueId: venue.id,
              })
            ) : (
              <AvailabilityCalendar2Month
                availabilityMonth={availabilityMonth}
                currentMonthKey={currentMonthKey}
                todayKey={todayKey}
                loading={availabilityLoading}
                locale={locale}
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
                onShiftMonth={shiftAvailabilityMonth}
                getDayStatus={getAvailabilityStatus}
                showClearButton
              >
                {selectedDate && mainSelectedSlots && (
                  <div className="vd-slot-pills">
                    <span className={`vd-slot-pill ${mainSelectedSlots.morning ? "is-open" : "is-booked"}`}>
                      Morning (08–14): {mainSelectedSlots.morning ? "Open" : "Booked"}
                    </span>
                    <span className={`vd-slot-pill ${mainSelectedSlots.evening ? "is-open" : "is-booked"}`}>
                      Evening (15–22): {mainSelectedSlots.evening ? "Open" : "Booked"}
                    </span>
                    <span className={`vd-slot-pill ${mainSelectedSlots.fullDay ? "is-open" : "is-booked"}`}>
                      Full Day (08–22): {mainSelectedSlots.fullDay ? "Open" : "Booked"}
                    </span>
                  </div>
                )}
              </AvailabilityCalendar2Month>
            )}
          </section>

          <section id="location" className="vd-section">
            <h2>Where you&apos;ll be</h2>
            <div className="vd-location-card">
              <div className="vd-location-info">
                <span className="vd-location-pin" aria-hidden="true">
                  <MapPin size={22} />
                </span>
                <div>
                  <strong style={{ display: "block", fontSize: "15.5px", color: "var(--ink)" }}>
                    {venue.area}, Addis Ababa
                  </strong>
                  <span style={{ fontSize: "13px", color: "var(--muted)" }}>
                    Exact directions are confirmed directly with the venue team.
                  </span>
                </div>
              </div>
              {venue.mapLink && (
                <a className="btn btn-secondary" href={venue.mapLink} target="_blank" rel="noreferrer">
                  {t("openMap", locale)}
                </a>
              )}
            </div>
          </section>

          <ListingThingsToKnow
            depositLabel={depositLabel}
            policies={venue.policies}
            contactPhone={venue.contactPhone}
            contactEmail={venue.contactEmail}
            locale={locale}
          />

          <ListingInquirySection
            id="venue-inquiry-box"
            venueId={venue.id}
            heading={`Ask ${venue.name} a question`}
            subtitle="Check custom seating, catering options, or pricing before you request a booking."
            defaultSubject={`Inquiry for ${venue.name}`}
            subjectPlaceholder="Subject (e.g. Wedding catering & sound)"
            messagePlaceholder="Ask about availability, seating, or outside vendors..."
            guestPlaceholder="e.g. 250"
            redirectPath={`/venues/${venue.id}`}
            faqs={serverFaqs}
            selectedDate={selectedDate}
            bookingGuests={bookingGuests}
            isWeb={isWeb}
            sessionStatus={sessionStatus}
          />

          {activeVendors.length > 0 && (
            <section className="vd-section">
              <h2>{t("suggestions", locale)}</h2>
              <div className="vendor-suggestions">
                {activeVendors.map((vendor) => (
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

        <aside className="vd-booking-wrap" aria-label="Booking quote">
          {venue.verified && (
            <div className="vd-demand-pill">
              <Sparkles size={15} aria-hidden="true" />
              Verified venue · Direct booking
            </div>
          )}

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
                  <label htmlFor="vd-date-input">Event Date</label>
                  <input
                    id="vd-date-input"
                    type="date"
                    value={selectedDate}
                    min={todayKey}
                    onChange={(e) => setSelectedDate(e.target.value)}
                  />
                </div>
                <div className="vd-input-cell">
                  <label htmlFor="vd-slot-select">Time Slot</label>
                  <select
                    id="vd-slot-select"
                    value={selectedSlot}
                    onChange={(e) => setSelectedSlot(e.target.value as "fullDay" | "morning" | "evening")}
                  >
                    <option value="fullDay">Full Day</option>
                    <option value="morning">Morning</option>
                    <option value="evening">Evening</option>
                  </select>
                </div>
              </div>

              {halls.length > 0 && (
                <div className="vd-input-row-single">
                  <div className="vd-input-cell">
                    <label htmlFor="vd-hall-select">Space / Hall</label>
                    <select
                      id="vd-hall-select"
                      value={availabilityHallId}
                      onChange={(e) => setAvailabilityHallId(e.target.value)}
                    >
                      <option value="">Any available hall</option>
                      {halls.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name} ({h.capacity} guests)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="vd-input-cell">
                <label htmlFor="vd-guests-input">Guests</label>
                <input
                  id="vd-guests-input"
                  type="number"
                  min={1}
                  placeholder={venue.capacity > 0 ? `Up to ${venue.capacity}` : "Number of guests"}
                  value={bookingGuests}
                  onChange={(e) => setBookingGuests(e.target.value)}
                  aria-invalid={Boolean(guestValidation && !guestValidation.valid)}
                />
                {guestValidation && !guestValidation.valid && guestValidation.error && (
                  <p className="field-error-text" style={{ marginTop: "4px" }}>
                    {guestValidation.error}
                  </p>
                )}
              </div>
            </div>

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
                      : selectedHall
                        ? `${selectedHall.name} (${selectedSlot === "morning" ? "Morning" : selectedSlot === "evening" ? "Evening" : "Full Day"})`
                        : "Starting rate"}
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
              href="#venue-inquiry-box"
              style={{ fontSize: "13px", padding: "10px 14px" }}
            >
              <MessageSquare size={15} aria-hidden="true" />
              Message Venue
            </a>
          </div>
        </aside>
      </div>

      {galleryOpen && (
        <VenueGalleryModal
          venueName={venue.name}
          sections={gallerySections}
          initialPhotoUrl={galleryInitialUrl}
          onClose={() => setGalleryOpen(false)}
        />
      )}
    </div>
  );
}
