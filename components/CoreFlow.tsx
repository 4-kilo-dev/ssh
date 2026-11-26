"use client";

import { Link, useRouter } from "@/lib/nav";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowRight, CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Grid2X2, Heart, List, MapPin, Search, ShieldAlert, SlidersHorizontal, Star, Users, X } from "lucide-react";
import type { Venue } from "@/lib/mock-data";
import { useDemo } from "@/lib/store";
import { formatDate, formatETB, formatMonthYear, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, ListState, type FormStatus } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { amenityLabel, venueTypeLabel } from "@/lib/venues";
import { useVenueFiltersV2, type SortKey } from "@/lib/venue-filters-v2";
import { tv2, type V2CopyKey } from "@/lib/venue-filters-v2-copy";
import { VenueFiltersV2 } from "@/components/venues-v2/VenueFiltersV2";
import { venueImage } from "@/lib/images";
import "./venues-v2/venues-v2.css";

export function useDemoLoading() {
  const [loading, setLoading] = useState(true);
  useEffect(() => { const timer = window.setTimeout(() => setLoading(false), 220); return () => window.clearTimeout(timer); }, []);
  return loading;
}
function PageHeading({ kicker, title, description }: { kicker?: string; title: string; description?: string }) {
  const { locale } = useDemo();
  return <header className="page-heading"><div className="eyebrow">{kicker || t("homeKicker", locale)}</div><h1>{title}</h1>{description && <p>{description}</p>}</header>;
}
export function VenueCard({ venue }: { venue: Venue }) {
  const { locale, savedVenues, toggleSavedVenue } = useDemo();
  const isSaved = (savedVenues ?? []).includes(venue.id);
  const rating = typeof venue.rating === "number" && Number.isFinite(venue.rating) ? venue.rating : null;
  return <article className="venue-card card">
    <div className="venue-image-wrap-rel">
      <Link href={`/venues/${venue.id}`} className="venue-image-link" aria-label={`${t("viewDetails", locale)}: ${venue.name}`}>
        <img className="venue-image" src={venueImage(venue)} alt={`${venue.area} event venue`} loading="lazy" />
        <span className="photo-chip"><MapPin size={13} aria-hidden="true" />{venue.area}</span>
        <span className="card-toprated"><Star size={12} fill="currentColor" aria-hidden="true" />{t("topRated", locale)}</span>
      </Link>
      <button type="button" className="card-save-btn" aria-pressed={isSaved} aria-label={t(isSaved ? "removeSaved" : "saveVendor", locale)} onClick={() => toggleSavedVenue(venue.id)}><Heart size={17} fill={isSaved ? "currentColor" : "none"} aria-hidden="true" /></button>
    </div>
    <div className="venue-card-body">
      <div className="card-title-row"><div><p className="eyebrow">{venueTypeLabel(venue.type, locale)}</p><h2><Link href={`/venues/${venue.id}`}>{venue.name}</Link></h2></div></div>
      {rating !== null && <div className="venue-card-rating"><Star size={16} fill="currentColor" aria-hidden="true" /><strong>{rating.toFixed(1)}</strong><span>· {venue.area}</span></div>}
      <p className="muted line-clamp-3">{venue.description}</p>
      <div className="venue-facts"><span><Users size={15} aria-hidden="true" />{formatNumber(venue.capacity, locale)} {t("guests", locale)}</span><span>{venue.price > 0 ? <>{t("startingAt", locale)} <strong>{formatETB(venue.price, locale)}</strong></> : <strong>Price on request</strong>}</span></div>
      <div className="tag-list">{venue.amenities.slice(0, 3).map((amenity) => <span className="tag" key={amenity}>{amenityLabel(amenity, locale)}</span>)}</div>
      <Link className="btn btn-primary full-width venue-card-cta" href={`/venues/${venue.id}`}>{t("viewDetails", locale)} <ArrowRight size={15} aria-hidden="true" /></Link>
    </div>
  </article>;
}

export function VenueBrowser() {
  const { locale, venues, bookings } = useDemo();
  const loading = useDemoLoading();
  const [view, setView] = useState<"grid" | "list">("grid");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const controller = useVenueFiltersV2(venues, bookings);
  const { results, activeCount, clear, sort, setSort } = controller;
  const filterContent = (idPrefix: string, withClear = true) => <>
    <h2><Search size={18} aria-hidden="true" />{t("filters", locale)}</h2>
    <VenueFiltersV2 locale={locale} controller={controller} idPrefix={idPrefix} />
    {withClear && <button className="btn btn-secondary full-width" type="button" onClick={clear}><X size={15} aria-hidden="true" />{t("clearFilters", locale)}</button>}
  </>;
  return <div className="page-stack">
    <div className="venue-discovery-intro">
      <div className="breadcrumbs"><Link href="/">{t("home", locale)}</Link><span aria-hidden="true">/</span><span>{t("venues", locale)}</span></div>
      <form className="venue-discovery-search" role="search" onSubmit={(event) => event.preventDefault()}>
        <Search size={20} aria-hidden="true" />
        <label className="sr-only" htmlFor="venue-discovery-search">{t("search", locale)}</label>
        <input id="venue-discovery-search" className="field" value={controller.filters.query} onChange={(event) => controller.update("query", event.target.value)} placeholder={t("searchPlaceholder", locale)} />
      </form>
      <PageHeading title={t("latestVenues", locale)} description={t("homeDescription", locale)} />
    </div>
    <div className="discovery-layout">
      <aside className="filter-panel card" aria-label={t("ariaFilters", locale)}>{filterContent("venue")}</aside>
      <div className="mobile-filter-bar">
        <button className="btn btn-secondary" type="button" onClick={() => setMobileFiltersOpen(true)} aria-haspopup="dialog" aria-expanded={mobileFiltersOpen}><SlidersHorizontal size={17} aria-hidden="true" />{t("filters", locale)}{activeCount > 0 ? ` (${formatNumber(activeCount, locale)})` : ""}</button>
        <span className="small-note">{formatNumber(results.length, locale)} {t("venues", locale)}</span>
      </div>
      <section className="results-section" aria-labelledby="venue-results-title">
        <div className="results-toolbar"><div><p className="eyebrow">{t("results", locale)}</p><h2 id="venue-results-title">{formatNumber(results.length, locale)} <span className="muted">{t("venues", locale)}</span></h2></div><div className="v2-toolbar-controls"><div className="v2-sort"><label htmlFor="venue-sort">{tv2("fSort", locale)}</label><select id="venue-sort" className="field" value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>{(["recommended", "priceLow", "priceHigh", "capacityHigh", "capacityLow"] as SortKey[]).map((key) => <option key={key} value={key}>{tv2(`sort.${key}` as V2CopyKey, locale)}</option>)}</select></div><div className="view-toggle" role="group" aria-label={t("listView", locale)}><button type="button" aria-pressed={view === "grid"} aria-label={t("gridView", locale)} onClick={() => setView("grid")}><Grid2X2 size={17} aria-hidden="true" /></button><button type="button" aria-pressed={view === "list"} aria-label={t("listView", locale)} onClick={() => setView("list")}><List size={18} aria-hidden="true" /></button></div></div></div>
        <ListState locale={locale} items={results.length} loading={loading} noResults={activeCount > 0} emptyKey="emptyVenues">
          <div className={view === "grid" ? "venue-grid" : "venue-list"}>{results.map((venue, index) => <VenueCard key={`${venue.id}-${index}`} venue={venue} />)}</div>
        </ListState>
      </section>
    </div>
    {mobileFiltersOpen && <div className="mobile-filter-drawer" role="dialog" aria-modal="true" aria-label={t("filters", locale)}>
      <button className="mobile-filter-backdrop" type="button" aria-label={t("cancel", locale)} onClick={() => setMobileFiltersOpen(false)} />
      <section className="mobile-filter-sheet">
        <span className="mobile-filter-sheet-handle" aria-hidden="true" />
        <header className="mobile-filter-sheet-head"><h2>{t("filters", locale)}</h2><button className="icon-link" type="button" aria-label={t("cancel", locale)} onClick={() => setMobileFiltersOpen(false)}><X size={20} aria-hidden="true" /></button></header>
        <div className="mobile-filter-sheet-body">{filterContent("venue-mobile", false)}</div>
        <footer className="mobile-filter-sheet-foot"><button className="btn btn-secondary" type="button" onClick={clear}><X size={15} aria-hidden="true" />{t("clearFilters", locale)}</button><button className="btn btn-primary" type="button" onClick={() => setMobileFiltersOpen(false)}>{t("applyFilters", locale)} · {formatNumber(results.length, locale)}</button></footer>
      </section>
    </div>}
  </div>;
}

export type VenueCalendarSlotProps = { selectedDate: string; onSelectDate: (date: string) => void; heldDates: string[]; venueId: string };
export function VenueDetails({ venueId, calendar }: { venueId: string; calendar?: (props: VenueCalendarSlotProps) => React.ReactNode }) {
  const { locale, bookings, venues, vendors, customers, contactVenueAfterDeposit } = useDemo();
  const customerName = customers.find((item) => item.id === "customer-1")?.name || "Hana Bekele";
  const router = useRouter();
  const venue = venues.find((item) => item.id === venueId);
  const [selectedDate, setSelectedDate] = useState("");
  const today = new Date();
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const monthDays = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();

  if (!venue) {
    return (
      <div className="page-stack">
        <section className="card not-found" style={{ textAlign: "center", padding: "48px 24px" }}>
          <h2>Loading Venue Details...</h2>
          <p className="muted" style={{ marginBottom: "20px" }}>
            Retrieving real-time venue and hall information from the server.
          </p>
          <Link className="btn btn-secondary" href="/venues">
            Back to Venues
          </Link>
        </section>
      </div>
    );
  }

  const packages =
    venue.packages && venue.packages.length > 0
      ? venue.packages
      : [{ name: "Standard Hall Reservation", price: venue.price || 0, description: "Full hall hire and event access", pricingModel: "flat" as const }];

  const heldDates = bookings.filter((b) => b.venueId === venue.id && (b.status === "Reserved" || b.status === "Confirmed")).map((b) => b.eventDate);
  const depositPaid = bookings.some((b) => b.venueId === venue.id && b.customer === customerName && (b.status === "Reserved" || b.status === "Confirmed" || b.status === "Completed"));
  const canRevealContact = !contactVenueAfterDeposit || depositPaid;
  return <div className="page-stack">
    <div className="breadcrumbs"><Link href="/venues">{t("venues", locale)}</Link><span aria-hidden="true">/</span><span>{venue.name}</span></div>
    <div className="detail-hero">
      <img src={venueImage(venue)} alt={`${venue.area} venue`} />
      <div className="detail-hero-caption"><span className="eyebrow">{venueTypeLabel(venue.type, locale)}</span><h1>{venue.name}</h1><p><MapPin size={16} aria-hidden="true" />{venue.area}, Addis Ababa</p></div>
    </div>
    <div className="detail-columns">
      <div className="page-stack">
        <section className="card"><h2>{t("description", locale)}</h2><p>{venue.description}</p><div className="key-facts"><span><Users size={17} aria-hidden="true" />{formatNumber(venue.capacity, locale)} {t("capacity", locale)}</span><span>★ {venue.rating.toFixed(1)} / 5</span><span>{venue.price > 0 ? `${t("startingAt", locale)} ${formatETB(venue.price, locale)}` : "Price on request"}</span></div></section>
        <section className="card"><h2>{t("amenities", locale)}</h2><div className="tag-list">{venue.amenities.map((value) => <span className="tag" key={value}>{amenityLabel(value, locale)}</span>)}</div></section>
        <section className="card"><h2>{t("packages", locale)}</h2><div className="package-grid">{packages.map((item) => <article className="package-card" key={item.id || item.name}><h3>{item.name}</h3><p>{item.description}</p><strong>{item.price > 0 ? `${formatETB(item.price, locale)}${item.pricingModel === "per_guest" ? " / guest" : ""}` : "Custom Quote"}</strong><button className="btn btn-secondary full-width" type="button" onClick={() => { setSelectedDate(""); const pkgQuery = item.id ? `&packageId=${encodeURIComponent(item.id)}` : ""; router.push(`/bookings/new?venue=${venue.id}&package=${encodeURIComponent(item.name)}${pkgQuery}`); }}>{t("requestBooking", locale)}</button></article>)}</div></section>
        <section className="card"><h2>{t("mapPlaceholder", locale)}</h2><div className="map-placeholder"><MapPin size={24} aria-hidden="true" /><span>{venue.area}, Addis Ababa</span>{venue.mapLink && <a className="text-link" href={venue.mapLink} target="_blank" rel="noreferrer">{t("openMap", locale)}</a>}</div></section>
        <section className="card"><h2>{t("policies", locale)}</h2><p>{venue.policies || t("dateRule", locale)}</p><p>{t("maskedContact", locale)}</p></section><section className="card"><h2>{t("gallery", locale)}</h2>{venue.photos?.length ? <div className="vendor-gallery">{venue.photos.map((photo, index) => <img key={`${photo}-${index}`} src={photo} alt={`${venue.name} gallery ${index + 1}`} loading="lazy" />)}</div> : <p className="muted">{t("sampleGalleryNote", locale)}</p>}{venue.videos?.length ? <ul>{venue.videos.map((video, index) => <li key={`${video}-${index}`}><a href={video} target="_blank" rel="noreferrer">{t("videoLink", locale)} {formatNumber(index + 1, locale)}</a></li>)}</ul> : null}</section><section className="card"><h2>{t("contactInfo", locale)}</h2><p>{canRevealContact ? (venue.contact || t("sampleVenueContact", locale)) : t("contactHiddenVenue", locale)}</p></section>
        <section className="card"><h2>{t("suggestions", locale)}</h2><div className="vendor-suggestions">{vendors.filter((vendor) => vendor.status === "Active").slice(0, 3).map((vendor) => <Link className="suggested-vendor" key={vendor.id} href={`/vendors/${vendor.id}`}><span className="avatar-dot">{vendor.name.charAt(0)}</span><span><strong>{vendor.name}</strong><small>{vendor.category} · {vendor.area}</small></span><ArrowRight size={16} aria-hidden="true" /></Link>)}</div></section>
      </div>
      <aside className="card availability-panel"><h2><CalendarDays size={18} aria-hidden="true" />{t("availability", locale)}</h2>{calendar ? calendar({ selectedDate, onSelectDate: setSelectedDate, heldDates, venueId: venue.id }) : <><p className="muted">{formatMonthYear(monthStart, locale)}</p><div className="date-grid" role="group" aria-label={t("availability", locale)}>{Array.from({ length: monthDays }, (_, i) => { const day = i + 1; const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`; const held = heldDates.includes(date); return <button key={date} type="button" className={`date-cell ${held ? "is-held" : ""}`} disabled={held || date < today.toISOString().slice(0, 10)} aria-label={`${formatDate(date, locale)}${held ? ` — ${t("reserved", locale)}` : ""}`} aria-pressed={selectedDate === date} onClick={() => setSelectedDate(date)}>{day}</button>; })}</div><p className="availability-legend"><span className="legend-dot open" />{t("dateOpen", locale)} <span className="legend-dot held" />{t("reserved", locale)}</p></>}<p className="muted">{t("dateRule", locale)}</p>{selectedDate && <button type="button" className="btn btn-primary full-width" onClick={() => router.push(`/bookings/new?venue=${venue.id}&date=${selectedDate}`)}>{t("requestBooking", locale)} · {formatDate(selectedDate, locale)}</button>}
        <p className="small-note"><ShieldAlert size={14} aria-hidden="true" />{t("demoNotice", locale)}</p>
      </aside>
    </div>
  </div>;
}

export function BookingRequestForm() {
  const { locale, venues, customers, createBooking, isDateHeld } = useDemo();
  const router = useRouter(); const params = useSearchParams();
  const venue = venues.find((v) => v.id === params.get("venue")) || venues[0];

  if (!venue) {
    return (
      <div className="page-stack narrow-form">
        <section className="card not-found" style={{ textAlign: "center", padding: "48px 24px" }}>
          <h2>Loading Booking Form...</h2>
          <p className="muted" style={{ marginBottom: "20px" }}>
            Please select a venue to begin reservation.
          </p>
          <Link className="btn btn-primary" href="/venues">
            Browse Venues
          </Link>
        </section>
      </div>
    );
  }

  const packages =
    venue.packages && venue.packages.length > 0
      ? venue.packages
      : [{ name: "Standard Hall Reservation", price: venue.price || 0, description: "Full hall reservation", pricingModel: "flat" as const }];

  const initialPackage =
    packages.find((p) => p.id && p.id === params.get("packageId")) ||
    packages.find((p) => p.name === params.get("package")) ||
    packages[0];

  const [customerName, setCustomerName] = useState(customers.find((item) => item.id === "customer-1")?.name || "Hana Bekele");
  const [eventDate, setEventDate] = useState(params.get("date") || "");
  const [guests, setGuests] = useState("");
  const [packageName, setPackageName] = useState(initialPackage.name);
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle"); const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const chosenPackage = packages.find((item) => item.name === packageName) || packages[0];
  const guestCountNum = Math.max(0, Number(guests) || 0);
  const estimatedTotal =
    chosenPackage.pricingModel === "per_guest"
      ? chosenPackage.price * Math.max(1, guestCountNum)
      : chosenPackage.price;
  const depositType = venue.depositType ?? "percentage";
  const depositValue = venue.depositValue ?? 25;
  const estimatedDeposit =
    estimatedTotal <= 0
      ? 0
      : depositType === "fixed"
      ? Math.min(estimatedTotal, Math.max(0, depositValue))
      : Math.round((estimatedTotal * Math.min(100, Math.max(0, depositValue))) / 100);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const next: Record<string, string> = {};
    if (!customerName.trim()) next.customer = t("enterName", locale);
    if (!eventDate) next.date = t("dateRequired", locale);
    else if (eventDate < new Date().toISOString().slice(0, 10)) next.date = t("futureDate", locale);
    else if (isDateHeld(venue.id, eventDate)) next.date = t("dateError", locale);
    const guestCount = Number(guests); if (!guests || !Number.isInteger(guestCount) || guestCount < 1 || guestCount > venue.capacity) next.guests = t("guestsError", locale);
    if (!packageName) next.package = t("packageRequired", locale);
    setErrors(next);
    if (Object.keys(next).length) { setStatus("error"); setMessage(t("fixFields", locale)); return; }
    setStatus("loading"); setMessage("");

    let serverSubtotal = estimatedTotal;
    let serverDeposit = estimatedDeposit;
    let serverBookingId: string | undefined;

    try {
      const vRes = await fetch(`/api/venues/${venue.id}`);
      let hallId = "";
      if (vRes.ok) {
        const vData = await vRes.json();
        const availableHalls = Array.isArray(vData.halls) ? vData.halls : [];
        if (chosenPackage.hallId && availableHalls.some((h: any) => h.id === chosenPackage.hallId)) {
          hallId = chosenPackage.hallId;
        } else if (availableHalls.length > 0) {
          hallId = availableHalls[0].id;
        }
      }
      if (hallId) {
        const bRes = await fetch("/api/bookings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            venueId: venue.id,
            hallIds: [hallId],
            startTime: `${eventDate}T10:00:00+03:00`,
            endTime: `${eventDate}T14:00:00+03:00`,
            guestCount,
            packageId: chosenPackage.id ?? null,
            notes: notes.trim() ? `${packageName}: ${notes.trim()}` : packageName,
          }),
        });
        if (bRes.ok) {
          const serverBooking = await bRes.json();
          if (typeof serverBooking.id === "string") serverBookingId = serverBooking.id;
          if (typeof serverBooking.subtotalEtb === "number") serverSubtotal = serverBooking.subtotalEtb;
          if (typeof serverBooking.depositRequiredEtb === "number") serverDeposit = serverBooking.depositRequiredEtb;
        } else if (bRes.status !== 401) {
          const errData = await bRes.json().catch(() => ({}));
          if (errData?.error) {
            setStatus("error");
            setMessage(errData.error);
            return;
          }
        }
      }
    } catch (err) {
      console.warn("Backend booking submission:", err);
    }

    const booking = createBooking({
      id: serverBookingId,
      venueId: venue.id,
      customer: customerName.trim(),
      eventDate,
      guests: guestCount,
      packageName,
      notes: notes.trim(),
      total: serverSubtotal,
      deposit: serverDeposit,
    });
    setStatus("success"); setMessage(t("bookingSubmitted", locale));
    window.setTimeout(() => router.push(`/bookings/submitted?booking=${booking.id}`), 350);
  }
  return <div className="page-stack narrow-form">
    <PageHeading title={t("bookingRequest", locale)} description={venue.name} />
    <div className="booking-layout">
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card" onSubmit={onSubmit} noValidate>
          <div className="form-section"><h2>{t("eventDetails", locale)}</h2>
            <label className="label" htmlFor="booking-customer">{t("fullName", locale)} <span aria-hidden="true">*</span></label><input id="booking-customer" className={`field ${errors.customer ? "field-error" : ""}`} value={customerName} onChange={(e) => { setCustomerName(e.target.value); setErrors((v) => ({ ...v, customer: "" })); }} aria-invalid={Boolean(errors.customer)} aria-describedby={errors.customer ? "customer-error" : undefined} />{errors.customer && <p id="customer-error" className="field-error-text">{errors.customer}</p>}
            <label className="label" htmlFor="booking-date">{t("eventDateLabel", locale)} <span aria-hidden="true">*</span></label><input id="booking-date" className={`field ${errors.date ? "field-error" : ""}`} type="date" min={new Date().toISOString().slice(0, 10)} value={eventDate} onChange={(e) => { setEventDate(e.target.value); setErrors((v) => ({ ...v, date: "" })); }} aria-invalid={Boolean(errors.date)} aria-describedby={errors.date ? "date-error" : "date-help"} />{errors.date && <p id="date-error" className="field-error-text">{errors.date}</p>}<p id="date-help" className="field-help">{t("dateRule", locale)}</p>
            <label className="label" htmlFor="booking-guests">{t("guestLabel", locale)} <span aria-hidden="true">*</span></label><input id="booking-guests" className={`field ${errors.guests ? "field-error" : ""}`} type="number" min="1" max={venue.capacity} value={guests} onChange={(e) => { setGuests(e.target.value); setErrors((v) => ({ ...v, guests: "" })); }} aria-invalid={Boolean(errors.guests)} aria-describedby={errors.guests ? "guests-error" : undefined} />{errors.guests && <p id="guests-error" className="field-error-text">{errors.guests}</p>}
            <label className="label" htmlFor="booking-package">{t("package", locale)} <span aria-hidden="true">*</span></label><select id="booking-package" className={`field ${errors.package ? "field-error" : ""}`} value={packageName} onChange={(e) => { setPackageName(e.target.value); setErrors((v) => ({ ...v, package: "" })); }} aria-invalid={Boolean(errors.package)}>{packages.map((item) => <option key={item.id || item.name} value={item.name}>{item.name} — {item.price > 0 ? `${formatETB(item.price, locale)}${item.pricingModel === "per_guest" ? " / guest" : ""}` : "Custom Quote"}</option>)}</select>{errors.package && <p className="field-error-text">{errors.package}</p>}
            <label className="label" htmlFor="booking-notes">{t("notes", locale)}</label><textarea id="booking-notes" className="field textarea" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("notesPlaceholder", locale)} />
          </div>
          <div className="form-actions"><Link className="btn btn-secondary" href={`/venues/${venue.id}`}>{t("cancel", locale)}</Link><button className="btn btn-primary" type="submit" data-tg-primary disabled={status === "loading"}>{status === "loading" ? t("saving", locale) : t("submit", locale)} <ArrowRight size={16} aria-hidden="true" /></button></div>
          <p className="small-note">{t("noBackend", locale)}</p>
        </form>
      </FormState>
      <aside className="card booking-summary"><h2>{t("bookingSummary", locale)}</h2><img className="summary-image" src={venueImage(venue)} alt={`${venue.area} venue`} /><h3>{venue.name}</h3><p><MapPin size={15} aria-hidden="true" />{venue.area}</p><dl><div><dt>{t("package", locale)}</dt><dd>{packageName}</dd></div><div><dt>{t("date", locale)}</dt><dd>{eventDate ? formatDate(eventDate, locale) : "—"}</dd></div><div><dt>{t("guests", locale)}</dt><dd>{guests || "—"}</dd></div><div><dt>{t("amount", locale)}</dt><dd>{estimatedTotal > 0 ? formatETB(estimatedTotal, locale) : "Custom Quote"}</dd></div><div><dt>{t("depositDue", locale)}</dt><dd>{estimatedDeposit > 0 ? formatETB(estimatedDeposit, locale) : "—"}</dd></div></dl><p className="muted">{t("availabilityHint", locale)}</p></aside>
    </div>
  </div>;
}

export function BookingSubmitted() {
  const { locale, bookings, venues } = useDemo(); const params = useSearchParams(); const router = useRouter();
  const booking = bookings.find((b) => b.id === params.get("booking"));
  return <div className="page-stack narrow-form"><div className="success-hero"><span className="success-mark"><Check size={25} aria-hidden="true" /></span><p className="eyebrow">{t("bookingSubmitted", locale)}</p><h1>{t("bookingRequest", locale)}</h1><p>{t("requested", locale)} · {booking?.id || "—"}</p></div>
    {booking && <div className="card booking-summary"><h2>{t("bookingSummary", locale)}</h2><p>{venues.find((v) => v.id === booking.venueId)?.name}</p><p>{formatDate(booking.eventDate, locale)} · {formatNumber(booking.guests, locale)} {t("guests", locale)}</p><StatusBadge status={booking.status} locale={locale} /><p>{t("dateRule", locale)}</p><div className="form-actions"><Link className="btn btn-secondary" href="/venues">{t("venues", locale)}</Link><button className="btn btn-primary" type="button" data-tg-primary onClick={() => router.push(`/payments/deposit?booking=${booking.id}`)}>{t("payDeposit", locale)} <ArrowRight size={16} aria-hidden="true" /></button></div></div>}
  </div>;
}

export function PaymentScreen({ receiptOnly = false }: { receiptOnly?: boolean }) {
  const demo = useDemo(); const { locale, bookings, payments, venues } = demo; const params = useSearchParams(); const router = useRouter();
  const bookingParam = params.get("booking") || "";
  const booking = bookings.find((b) => b.id === bookingParam);
  const payment = payments.find((p) => p.bookingId === booking?.id);
  const outcomeParam = params.get("outcome");
  const outcome = outcomeParam || (payment?.status === "Success" ? "success" : payment?.status === "Pending" ? "pending" : payment?.status === "Failure" ? "failure" : null);
  const [status, setStatus] = useState<FormStatus>("idle"); const [message, setMessage] = useState("");
  const venue = venues.find((v) => v.id === booking?.venueId);

  const [checkoutInfo, setCheckoutInfo] = useState<any>(null);
  const [checkoutLoaded, setCheckoutLoaded] = useState(false);
  const [provider, setProvider] = useState<"telebirr" | "cbe" | "bank_transfer">("telebirr");
  const [referenceCode, setReferenceCode] = useState("");
  const [receiptNote, setReceiptNote] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [createdServerPayment, setCreatedServerPayment] = useState<any>(null);
  const [splitCheckoutSession, setSplitCheckoutSession] = useState<any>(null);

  useEffect(() => {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookingParam);
    if (!isUuid) {
      setCheckoutLoaded(true);
      return;
    }
    fetch(`/api/payments/checkout-info?bookingId=${encodeURIComponent(bookingParam)}`)
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.booking && data?.settlement) {
          setCheckoutInfo(data);
          const suggested =
            data.booking.depositRemainingEtb > 0
              ? data.booking.depositRemainingEtb
              : data.booking.totalRemainingEtb || data.booking.depositRequiredEtb || data.booking.subtotalEtb;
          if (suggested > 0) setAmountInput(String(suggested));
        }
      })
      .catch(() => {})
      .finally(() => setCheckoutLoaded(true));
  }, [bookingParam]);

  async function submitRealPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!checkoutInfo) return;
    const mode = checkoutInfo.settlement.effectiveSettlementMode as "platform_collected" | "direct_to_venue" | "gateway_split";
    const parsedAmount = Number(amountInput);
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      setStatus("error");
      setMessage("Enter a valid whole-Birr ETB amount.");
      return;
    }
    if (mode !== "gateway_split" && !referenceCode.trim()) {
      setStatus("error");
      setMessage("Enter the Telebirr or CBE transfer reference / FT code.");
      return;
    }

    setStatus("loading");
    setMessage("");
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "booking_deposit",
          bookingId: checkoutInfo.booking.id,
          provider: mode === "gateway_split" ? "gateway_split" : provider,
          amountEtb: parsedAmount,
          referenceCode: referenceCode.trim() || undefined,
          receiptNote: receiptNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to record payment");
      }
      setCreatedServerPayment(data.payment);
      setSplitCheckoutSession(data.checkoutSession || null);
      setStatus("success");
      setMessage(
        mode === "gateway_split"
          ? "Split payment intent created and awaiting gateway confirmation."
          : mode === "direct_to_venue"
          ? "Transfer reference submitted directly to the venue for verification."
          : "Transfer reference submitted to Yabota operations for verification."
      );
    } catch (err: any) {
      setStatus("error");
      setMessage(err.message || "Payment submission failed");
    }
  }

  function simulate() {
    if (!booking) { setStatus("error"); setMessage(t("loadError", locale)); return; }
    setStatus("loading"); setMessage("");
    window.setTimeout(() => {
      const result = demo.simulatePayment(booking.id);
      const outcomePath = result.outcome === "success" ? "/payments/success" : "/payments/failed";
      setStatus("success"); setMessage(result.outcome === "success" ? t("paymentSuccessText", locale) : result.outcome === "pending" ? t("paymentPendingText", locale) : t("paymentFailedText", locale));
      window.setTimeout(() => router.push(`${outcomePath}?booking=${booking.id}&payment=${result.payment.id}&outcome=${result.outcome}`), 450);
    }, 300);
  }

  if (checkoutLoaded && checkoutInfo) {
    const { booking: sb, settlement } = checkoutInfo;
    const mode = settlement.effectiveSettlementMode as "platform_collected" | "direct_to_venue" | "gateway_split";
    const modeLabel =
      mode === "gateway_split"
        ? "Gateway Split Checkout"
        : mode === "direct_to_venue"
        ? "Direct to Venue Account"
        : "Yabota Collected & Routed";
    const latestServerPayment = createdServerPayment || checkoutInfo.existingPayments?.[0] || null;

    return (
      <div className="page-stack narrow-form">
        <PageHeading
          title={createdServerPayment ? t("receipt", locale) : "Booking Deposit Checkout"}
          description={modeLabel}
        />
        <FormState status={status} locale={locale} message={message}>
          <section className="card payment-card">
            <div className="payment-heading">
              <span className="payment-symbol">ETB</span>
              <div>
                <p className="eyebrow">{modeLabel}</p>
                <h2>{sb.packageName || "Hall Reservation"}</h2>
              </div>
            </div>

            <dl className="summary-dl">
              <div><dt>Booking Total</dt><dd>{formatETB(sb.subtotalEtb, locale)}</dd></div>
              <div><dt>Deposit Required</dt><dd>{formatETB(sb.depositRequiredEtb, locale)}</dd></div>
              <div><dt>Paid So Far</dt><dd>{formatETB(sb.amountPaidEtb, locale)}</dd></div>
              <div><dt>Remaining Due</dt><dd><strong>{formatETB(sb.depositRemainingEtb || sb.totalRemainingEtb, locale)}</strong></dd></div>
            </dl>

            {mode === "platform_collected" && settlement.receivingAccounts?.type === "platform" && (
              <div className="inline-notice" style={{ textAlign: "left", display: "grid", gap: "4px" }}>
                <strong>Pay to Yabota Escrow / Collection Account</strong>
                <span>Telebirr Merchant: <code>{settlement.receivingAccounts.telebirrMerchantCode}</code> ({settlement.receivingAccounts.telebirrPhone})</span>
                <span>CBE Account: <code>{settlement.receivingAccounts.cbeAccountNumber}</code> · {settlement.receivingAccounts.cbeAccountHolder}</span>
                <small>After verification by Yabota operations, net venue payout (after commission) is routed to the venue.</small>
              </div>
            )}

            {mode === "direct_to_venue" && (
              <div className="inline-notice" style={{ textAlign: "left", display: "grid", gap: "4px" }}>
                <strong>Pay Directly to {settlement.receivingAccounts?.venueName || "Venue"}</strong>
                {settlement.receivingAccounts?.accounts?.length > 0 ? (
                  settlement.receivingAccounts.accounts.map((acct: any) => (
                    <span key={acct.id}>
                      {acct.provider.toUpperCase()}: <code>{acct.accountNumber}</code> ({acct.accountHolderName}){acct.merchantCode ? ` · Merchant ${acct.merchantCode}` : ""}
                    </span>
                  ))
                ) : (
                  <span>Venue payout account verification pending — contact Yabota concierge before transferring.</span>
                )}
              </div>
            )}

            {mode === "gateway_split" && (
              <div className="inline-notice" style={{ textAlign: "left", display: "grid", gap: "4px" }}>
                <strong>Automated Gateway Subaccount Split</strong>
                <span>Subaccount: <code>{settlement.splitAccount?.gatewaySubaccountId || "Not configured"}</code> ({settlement.splitAccount?.gatewayProvider || "Gateway"})</span>
                <span>Estimated Split: Venue Share {formatETB(settlement.splitPreview?.netVenueAmountEtb ?? 0, locale)} · Platform Fee {formatETB(settlement.splitPreview?.platformFeeEtb ?? 0, locale)}</span>
              </div>
            )}

            {createdServerPayment ? (
              <div className="outcome-message pending-message" role="status" style={{ textAlign: "left", display: "grid", gap: "6px" }}>
                <strong>Reference Recorded: <code>{createdServerPayment.referenceCode}</code></strong>
                <span>Amount: {formatETB(createdServerPayment.amountEtb, locale)} · Status: {createdServerPayment.status}</span>
                {splitCheckoutSession && (
                  <span>Split Breakdown: Subaccount {splitCheckoutSession.subaccountId} receives {formatETB(splitCheckoutSession.splitNetVenueEtb, locale)} · Platform Fee {formatETB(splitCheckoutSession.splitCommissionEtb, locale)}</span>
                )}
                <div className="form-actions" style={{ marginTop: "8px" }}>
                  <Link className="btn btn-primary" href="/my-payments">View Payment Status</Link>
                  <Link className="btn btn-secondary" href={`/my-bookings/${sb.id}`}>Back to Booking</Link>
                </div>
              </div>
            ) : (
              <form onSubmit={submitRealPayment} style={{ display: "grid", gap: "10px", marginTop: "12px" }}>
                <label className="label" htmlFor="pay-amount-etb">Amount (ETB)</label>
                <input
                  id="pay-amount-etb"
                  className="field"
                  type="number"
                  min={1}
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  required
                />

                {mode !== "gateway_split" && (
                  <>
                    <label className="label" htmlFor="pay-provider">Payment Method</label>
                    <select
                      id="pay-provider"
                      className="field"
                      value={provider}
                      onChange={(e) => setProvider(e.target.value as any)}
                    >
                      <option value="telebirr">Telebirr</option>
                      <option value="cbe">CBE Bank / Mobile Transfer</option>
                      <option value="bank_transfer">Other Bank Transfer</option>
                    </select>

                    <label className="label" htmlFor="pay-ref">Transfer Reference / CBE FT Code *</label>
                    <input
                      id="pay-ref"
                      className="field"
                      value={referenceCode}
                      onChange={(e) => setReferenceCode(e.target.value)}
                      placeholder="e.g. FT26330ABC12 or Telebirr Txn ID"
                      required
                    />
                  </>
                )}

                <label className="label" htmlFor="pay-note">Note (optional)</label>
                <input
                  id="pay-note"
                  className="field"
                  value={receiptNote}
                  onChange={(e) => setReceiptNote(e.target.value)}
                  placeholder="Sender name or transfer time"
                />

                <div className="form-actions">
                  <Link className="btn btn-secondary" href="/my-bookings">Back</Link>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    data-tg-primary
                    disabled={status === "loading"}
                  >
                    {status === "loading"
                      ? t("saving", locale)
                      : mode === "gateway_split"
                      ? "Create Split Checkout Intent"
                      : "Submit Transfer Reference"}{" "}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </form>
            )}

            {latestServerPayment && !createdServerPayment && (
              <p className="small-note" style={{ marginTop: "8px" }}>
                Latest recorded attempt: <code>{latestServerPayment.referenceCode}</code> ·{" "}
                {formatETB(latestServerPayment.amountEtb, locale)} · {latestServerPayment.status}
              </p>
            )}
          </section>
        </FormState>
      </div>
    );
  }

  const isResult = receiptOnly || Boolean(outcomeParam);
  const resultCopy = outcome === "success" ? t("paymentSuccessText", locale) : outcome === "pending" ? t("paymentPendingText", locale) : outcome === "failure" ? t("paymentFailedText", locale) : "";
  const resolvedPayment = params.get("payment") ? payments.find((p) => p.id === params.get("payment")) : payment;
  return <div className="page-stack narrow-form">
    <PageHeading title={isResult ? t("receipt", locale) : t("paymentMethod", locale)} description={t("demoNotice", locale)} />
    <div className="persistent-demo-notice" role="note"><ShieldAlert size={18} aria-hidden="true" /><strong>{t("demoNotice", locale)}</strong><span>{t("noTransactions", locale)}</span></div>
    <FormState status={status} locale={locale} message={message}>
      <section className="card payment-card">
        <div className="payment-heading"><span className="payment-symbol">ETB</span><div><p className="eyebrow">{t("simulationOnly", locale)}</p><h2>{isResult ? (outcome === "success" ? t("success", locale) : outcome === "pending" ? t("pending", locale) : outcome === "failure" ? t("failure", locale) : t("receipt", locale)) : t("telebirr", locale)}</h2></div></div>
        {booking ? <dl className="summary-dl"><div><dt>{t("venue", locale)}</dt><dd>{venue?.name || "—"}</dd></div><div><dt>{t("date", locale)}</dt><dd>{formatDate(booking.eventDate, locale)}</dd></div><div><dt>{t("bookingStatus", locale)}</dt><dd><StatusBadge status={booking.status} locale={locale} /></dd></div><div><dt>{t("depositDue", locale)}</dt><dd>{formatETB(booking.deposit, locale)}</dd></div></dl> : <p>{t("loadError", locale)}</p>}
        {isResult && <div className={`outcome-message ${outcome === "success" ? "success-message" : outcome === "failure" ? "error-message" : "pending-message"}`} role="status">{outcome === "success" ? <Check size={18} aria-hidden="true" /> : outcome === "failure" ? <X size={18} aria-hidden="true" /> : <Clock3 size={18} aria-hidden="true" />}<p>{resultCopy || t("noTransactions", locale)}</p></div>}
        {isResult && <p className="sample-stamp">{t("sampleReceipt", locale)} · {t("sample", locale)}</p>}
        {!isResult && <><p className="field-help">{t("paymentSelect", locale)}: <StatusBadge status={demo.paymentOutcome === "success" ? "Success" : demo.paymentOutcome === "pending" ? "Pending" : "Failure"} locale={locale} /></p><p className="muted">{t("noCredentials", locale)} {t("noTransactions", locale)}</p><div className="form-actions"><Link className="btn btn-secondary" href={`/bookings/submitted?booking=${booking?.id || ""}`}>{t("back", locale)}</Link><button type="button" className="btn btn-primary" data-tg-primary onClick={simulate} disabled={status === "loading" || !booking}>{status === "loading" ? t("saving", locale) : t("payDeposit", locale)} <ArrowRight size={16} aria-hidden="true" /></button></div></>}
        {isResult && <div className="form-actions">{outcome !== "success" && booking && <button className="btn btn-primary" type="button" data-tg-primary onClick={() => router.push(`/payments/deposit?booking=${booking.id}`)}>{t("retryPayment", locale)}</button>}<Link className="btn btn-secondary" href="/my-event">{t("myEvent", locale)}</Link><Link className="btn btn-secondary" href="/venues">{t("venues", locale)}</Link></div>}
      </section>
    </FormState>
    {isResult && resolvedPayment && <section className="card receipt-card"><div className="receipt-header"><h2>{t("sampleReceipt", locale)}</h2><span className="sample-stamp">{t("sample", locale)}</span></div><p>{t("demoNotice", locale)}</p><dl className="summary-dl"><div><dt>{t("booking", locale)}</dt><dd>{booking?.id}</dd></div><div><dt>{t("date", locale)}</dt><dd>{booking ? formatDate(booking.eventDate, locale) : "—"}</dd></div><div><dt>{t("paymentDate", locale)}</dt><dd>{formatDate(resolvedPayment.date, locale)}</dd></div><div><dt>{t("paymentStatus", locale)}</dt><dd><StatusBadge status={resolvedPayment.status} locale={locale} /></dd></div><div><dt>{t("amount", locale)}</dt><dd>{formatETB(resolvedPayment.amount, locale)}</dd></div></dl><p className="small-note">{t("noTransactions", locale)}</p></section>}
  </div>;
}

export function MyEventDashboard() {
  const { locale, bookings, payments, venues, customers, inquiries } = useDemo(); const customerName = customers.find((item) => item.id === "customer-1")?.name || "Hana Bekele"; const myBookings = bookings.filter((b) => b.customer === customerName); const myInquiries = inquiries.filter((item) => item.customer === customerName);
  const latest = [...myBookings].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))[0];
  const venue = venues.find((v) => v.id === latest?.venueId);
  return <div className="page-stack"><PageHeading title={t("myEventTitle", locale)} description={t("customerDashboard", locale)} />
    <div className="stats-grid"><div className="stat-card"><span>{t("myBookings", locale)}</span><strong>{formatNumber(myBookings.length, locale)}</strong></div><div className="stat-card"><span>{t("inquiries", locale)}</span><strong>{formatNumber(myInquiries.length, locale)}</strong></div><div className="stat-card"><span>{t("payments", locale)}</span><strong>{formatNumber(payments.filter((p) => myBookings.some((b) => b.id === p.bookingId)).length, locale)}</strong></div></div>
    {latest ? <section className="card my-event-feature"><div><p className="eyebrow">{t("recentActivity", locale)}</p><h2>{venue?.name || "—"}</h2><p><CalendarDays size={16} aria-hidden="true" />{formatDate(latest.eventDate, locale)} · {formatNumber(latest.guests, locale)} {t("guests", locale)}</p><StatusBadge status={latest.status} locale={locale} /><div className="form-actions"><Link className="btn btn-primary" href={`/my-bookings/${latest.id}`}>{t("bookingDetail", locale)}</Link><Link className="btn btn-secondary" href="/my-bookings">{t("myBookings", locale)}</Link></div></div><img src={venueImage(venue)} alt={venue?.name || "Event venue"} /></section> : <div className="card"><h2>{t("noBookings", locale)}</h2><Link className="btn btn-primary" href="/venues">{t("exploreVenues", locale)}</Link></div>}
    <div className="link-card-grid"><Link className="card link-card" href="/my-inquiries"><strong>{t("myInquiries", locale)}</strong><ArrowRight size={17} aria-hidden="true" /></Link><Link className="card link-card" href="/my-payments"><strong>{t("payments", locale)}</strong><ArrowRight size={17} aria-hidden="true" /></Link><Link className="card link-card" href="/saved"><strong>{t("saved", locale)}</strong><ArrowRight size={17} aria-hidden="true" /></Link></div>
  </div>;
}

export function AdminBookings() {
  const { locale, bookings, venues } = useDemo(); const loading = useDemoLoading(); const [query, setQuery] = useState(""); const [statusFilter, setStatusFilter] = useState("");
  const filtered = bookings.filter((b) => `${b.id} ${b.customer} ${venues.find((v) => v.id === b.venueId)?.name}`.toLowerCase().includes(query.toLowerCase()) && (!statusFilter || b.status === statusFilter));
  const noResults = Boolean(query || statusFilter);
  return <div className="page-stack"><PageHeading title={t("bookingTable", locale)} description={t("adminDashboard", locale)} />
    <div className="card list-toolbar"><label className="search-field"><Search size={16} aria-hidden="true" /><input className="field" aria-label={t("searchRecords", locale)} placeholder={t("searchPlaceholder", locale)} value={query} onChange={(e) => setQuery(e.target.value)} /></label><label><span className="sr-only">{t("status", locale)}</span><select className="field" aria-label={t("status", locale)} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="">{t("allStatuses", locale)}</option>{["Requested", "Reserved", "Confirmed", "Completed", "Canceled"].map((s) => <option key={s} value={s}>{t(s.toLowerCase(), locale)}</option>)}</select></label><Link className="btn btn-primary" href="/admin/bookings/new">{t("manualBooking", locale)}</Link></div>
    <ListState locale={locale} items={filtered.length} loading={loading} noResults={noResults} emptyKey="noBookings">
      <div className="responsive-table"><table><thead><tr><th>{t("booking", locale)}</th><th>{t("customer", locale)}</th><th>{t("venue", locale)}</th><th>{t("date", locale)}</th><th>{t("source", locale)}</th><th>{t("status", locale)}</th><th>{t("action", locale)}</th></tr></thead><tbody>{filtered.map((b) => <tr key={b.id}><td data-label={t("booking", locale)}><strong>{b.id}</strong></td><td data-label={t("customer", locale)}>{b.customer}</td><td data-label={t("venue", locale)}>{venues.find((v) => v.id === b.venueId)?.name}</td><td data-label={t("date", locale)}>{formatDate(b.eventDate, locale)}</td><td data-label={t("source", locale)}><span className="tag">{t(b.source.toLowerCase(), locale)}</span></td><td data-label={t("status", locale)}><StatusBadge status={b.status} locale={locale} /></td><td data-label={t("action", locale)}><Link className="text-link" href={`/admin/bookings/${b.id}`}>{t("viewDetails", locale)} <ArrowRight size={14} aria-hidden="true" /></Link></td></tr>)}</tbody></table></div>
    </ListState>
  </div>;
}

export function AdminBookingDetail({ bookingId }: { bookingId: string }) {
  const { locale, bookings, venues, payments, setBookingStatus, rescheduleBooking, conflictsFor } = useDemo();
  const loading = useDemoLoading();
  const booking = bookings.find((item) => item.id === bookingId);
  const [newDate, setNewDate] = useState(booking?.eventDate || "");
  const [message, setMessage] = useState("");
  const [formStatus, setFormStatus] = useState<FormStatus>("idle");
  if (!booking) return <div className="card"><h1>{t("notFound", locale)}</h1><Link href="/admin/bookings">{t("back", locale)}</Link></div>;

  const selectedBooking = booking;
  const venue = venues.find((item) => item.id === selectedBooking.venueId);
  const conflicts = conflictsFor(selectedBooking);
  const paymentHistory = payments.filter((payment) => payment.bookingId === selectedBooking.id);
  const latestPayment = paymentHistory[0];

  function action(status: "Confirmed" | "Canceled") {
    setBookingStatus(selectedBooking.id, status);
    setFormStatus("success");
    setMessage(t("statusUpdated", locale));
  }
  function submitReschedule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const today = new Date().toISOString().slice(0, 10);
    if (!newDate) { setFormStatus("error"); setMessage(t("dateRequired", locale)); return; }
    if (newDate < today) { setFormStatus("error"); setMessage(t("futureDate", locale)); return; }
    setFormStatus("loading");
    setMessage("");
    window.setTimeout(() => {
      try {
        rescheduleBooking(selectedBooking.id, newDate);
        setFormStatus("success");
        setMessage(t("statusUpdated", locale));
      } catch {
        setFormStatus("error");
        setMessage(t("actionFailed", locale));
      }
    }, 240);
  }

  return <div className="page-stack">
    <div className="breadcrumbs"><Link href="/admin/bookings">{t("bookings", locale)}</Link><span>/</span><span>{booking.id}</span></div>
    <PageHeading title={`${t("bookingDetail", locale)} · ${booking.id}`} description={venue?.name} />
    <FormState status={formStatus} locale={locale} message={message}>
      <section className="card detail-record">
        <div className="detail-record-header"><div><p className="eyebrow">{t("source", locale)} · {t(booking.source.toLowerCase(), locale)}</p><h2>{venue?.name}</h2><p>{booking.customer} · {formatDate(booking.eventDate, locale)}</p></div><StatusBadge status={booking.status} locale={locale} /></div>
        <dl className="summary-dl">
          <div><dt>{t("customer", locale)}</dt><dd>{booking.customer}</dd></div>
          <div><dt>{t("guests", locale)}</dt><dd>{formatNumber(booking.guests, locale)}</dd></div>
          <div><dt>{t("package", locale)}</dt><dd>{booking.packageName}</dd></div>
          <div><dt>{t("amount", locale)}</dt><dd>{formatETB(booking.total, locale)}</dd></div>
          <div><dt>{t("deposit", locale)}</dt><dd>{formatETB(booking.deposit, locale)}</dd></div>
          <div><dt>{t("paymentStatus", locale)}</dt><dd>{latestPayment ? <StatusBadge status={latestPayment.status} locale={locale} /> : t("noPaymentRecord", locale)}</dd></div>
        </dl>
        {booking.notes && <section className="booking-notes"><h3>{t("notes", locale)}</h3><p>{booking.notes}</p></section>}
        <section className="booking-notes">
          <h3>{t("payments", locale)} · {formatNumber(paymentHistory.length, locale)}</h3>
          <p className="small-note">{t("demoNotice", locale)}</p>
          <ListState locale={locale} items={paymentHistory.length} loading={loading} emptyKey="noPaymentRecord">
            <ul className="admin-activity-list">{paymentHistory.map((payment) => <li key={payment.id}><strong><StatusBadge status={payment.status} locale={locale} /></strong><span>{formatETB(payment.amount, locale)}</span><small>{formatDate(payment.date, locale)} · {t("sample", locale)}</small></li>)}</ul>
          </ListState>
        </section>
        {conflicts.length > 0 && <div className="conflict-alert" role="alert"><ShieldAlert size={18} aria-hidden="true" /><div><strong>{t("conflictWarning", locale)}</strong><p>{formatNumber(conflicts.length, locale)} {t("overlapFlag", locale)}.</p><p>{t("noAutoChange", locale)}</p></div></div>}
        <h3>{t("statusTimeline", locale)}</h3><div className="timeline"><span><i />{t("requested", locale)} · {formatDate(booking.createdAt, locale)}</span><span><i />{t(booking.status.toLowerCase(), locale)} · {formatDate(booking.eventDate, locale)}</span></div>
        <div className="form-actions"><Link className="btn btn-secondary" href="/admin/bookings">{t("back", locale)}</Link>{booking.status === "Reserved" && <button className="btn btn-primary" type="button" onClick={() => action("Confirmed")}>{t("approveBooking", locale)}</button>}{(booking.status === "Reserved" || booking.status === "Requested") && <button className="btn btn-danger" type="button" onClick={() => action("Canceled")}>{t("rejectBooking", locale)}</button>}{booking.status === "Confirmed" && <button className="btn btn-danger" type="button" onClick={() => action("Canceled")}>{t("cancelBooking", locale)}</button>}</div>
      </section>
      <form className="card reschedule-form" onSubmit={submitReschedule} noValidate>
        <h2>{t("reschedule", locale)}</h2>
        <label className="label" htmlFor="reschedule-date">{t("eventDateLabel", locale)}</label>
        <input id="reschedule-date" className="field" type="date" min={new Date().toISOString().slice(0, 10)} value={newDate} onChange={(event) => { setNewDate(event.target.value); setFormStatus("idle"); setMessage(""); }} />
        <button className="btn btn-secondary" type="submit" disabled={formStatus === "loading"}>{formStatus === "loading" ? t("saving", locale) : t("reschedule", locale)}</button>
        <p className="field-help">{t("adminConflictHint", locale)} {t("noAutoChange", locale)}</p>
      </form>
    </FormState>
  </div>;
}

export function AdminCalendar() {
  const { locale, bookings, venues } = useDemo(); const [selectedVenue, setSelectedVenue] = useState("");
  const items = bookings.filter((b) => !selectedVenue || b.venueId === selectedVenue).sort((a, b) => a.eventDate.localeCompare(b.eventDate));
  const reserved = items.filter((b) => b.status === "Reserved" || b.status === "Confirmed");
  const requestedConflicts = items.filter((b) => b.status === "Requested" && reserved.some((held) => held.venueId === b.venueId && held.eventDate === b.eventDate));
  const overlapCount = items.reduce((n, b) => n + ((b.status === "Reserved" || b.status === "Confirmed") ? bookings.filter((other) => other.id !== b.id && other.venueId === b.venueId && other.eventDate === b.eventDate && other.status === "Requested").length : 0), 0);
  return <div className="page-stack"><PageHeading title={t("calendarOverview", locale)} description={t("calendarAgenda", locale)} />
    <div className="card list-toolbar"><label className="label" htmlFor="calendar-venue">{t("venue", locale)}</label><select id="calendar-venue" className="field" value={selectedVenue} onChange={(e) => setSelectedVenue(e.target.value)}><option value="">{t("all", locale)} {t("venues", locale)}</option>{venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></div>
    {overlapCount > 0 && <div className="conflict-alert" role="alert"><ShieldAlert size={18} aria-hidden="true" /><div><strong>{t("conflictWarning", locale)}</strong><p>{requestedConflicts.length} {t("overlapFlag", locale)}. {t("adminConflictHint", locale)} {t("noAutoChange", locale)}</p></div></div>}
    <ListState locale={locale} items={items.length} loading={useDemoLoading()} emptyKey="noBookings"><div className="agenda-list">{items.map((b) => { const venue = venues.find((v) => v.id === b.venueId); const flagged = b.status === "Requested" && bookings.some((other) => other.venueId === b.venueId && other.eventDate === b.eventDate && (other.status === "Reserved" || other.status === "Confirmed")); return <article className={`agenda-item ${flagged ? "has-conflict" : ""}`} key={b.id}><div className="agenda-date"><strong>{formatDate(b.eventDate, locale)}</strong><span>{formatNumber(b.guests, locale)} {t("guests", locale)}</span></div><div className="agenda-body"><h3>{venue?.name} <span>· {b.customer}</span></h3><StatusBadge status={b.status} locale={locale} />{flagged && <StatusBadge status="Needs reschedule or reject" locale={locale} />}<p>{b.packageName} · {formatETB(b.total, locale)}</p></div><Link className="btn btn-secondary" href={`/admin/bookings/${b.id}`}>{t("viewDetails", locale)}</Link></article>; })}</div></ListState>
  </div>;
}
