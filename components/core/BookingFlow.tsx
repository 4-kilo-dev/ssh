"use client";

import React, { useEffect, useRef, useState } from "react";
import { Link, useRouter } from "@/lib/nav";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Check, MapPin } from "lucide-react";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { formatDate, formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { StatusBadge } from "@/components/StatusBadge";
import { venueImage } from "@/lib/images";
import { PageHeading } from "./shared";
import { inquiryHref, parseInquiryThreadId, venueInquiryReceiptHref } from "@/lib/inquiry-links";
import { type PublicAvailabilityDay, readHallFree } from "./VenueDetails";

interface ServerHall {
  id: string;
  name: string;
  capacity: number;
  pricePerDayEtb: number;
  morningPriceEtb?: number | null;
  eveningPriceEtb?: number | null;
}

interface ServerPackage {
  id: string;
  hallId?: string | null;
  name: string;
  priceEtb: number;
  description?: string | null;
  pricingModel?: "flat" | "per_guest";
}

function newSubmissionId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function BookingRequestForm() {
  const { locale, venues } = useDemo();
  const { account } = useSession();
  const router = useRouter();
  const params = useSearchParams();

  const initialVenueId = params.get("venue") || venues[0]?.id || "";
  const [selectedVenueId, setSelectedVenueId] = useState(initialVenueId);
  const [serverVenue, setServerVenue] = useState<any>(null);
  const [halls, setHalls] = useState<ServerHall[]>([]);
  const [packages, setPackages] = useState<ServerPackage[]>([]);
  const [selectedHallId, setSelectedHallId] = useState("");
  const [timeSlot, setTimeSlot] = useState<"full_day" | "morning" | "evening">("full_day");
  const [heldDates, setHeldDates] = useState<string[]>([]);
  const [venueLoading, setVenueLoading] = useState(true);

  const [customerName, setCustomerName] = useState(account?.name || "");
  const [eventDate, setEventDate] = useState(params.get("date") || "");
  const [guests, setGuests] = useState("");
  const [packageName, setPackageName] = useState(params.get("package") || "");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submission = useRef<{ fingerprint: string; id: string } | null>(null);
  const submitting = useRef(false);

  useEffect(() => {
    if (account?.name && !customerName) {
      setCustomerName(account.name);
    }
  }, [account?.name, customerName]);

  useEffect(() => {
    if (!selectedVenueId && venues.length > 0) {
      setSelectedVenueId(venues[0].id);
    }
  }, [venues, selectedVenueId]);

  useEffect(() => {
    if (!selectedVenueId) {
      setVenueLoading(false);
      return;
    }
    let cancelled = false;
    setVenueLoading(true);
    const fromDate = new Date().toISOString().slice(0, 10);
    const toDateObj = new Date();
    toDateObj.setDate(toDateObj.getDate() + 60);
    const toDate = toDateObj.toISOString().slice(0, 10);

    Promise.all([
      fetch(`/api/venues/${encodeURIComponent(selectedVenueId)}`),
      fetch(`/api/venues/${encodeURIComponent(selectedVenueId)}/availability?from=${fromDate}&to=${toDate}`),
    ])
      .then(async ([vRes, aRes]) => {
        if (cancelled) return;
        if (vRes.ok) {
          const data = await vRes.json();
          setServerVenue(data.venue || null);
          const nextHalls: ServerHall[] = Array.isArray(data.halls) ? data.halls : [];
          setHalls(nextHalls);
          const nextPkgs: ServerPackage[] = Array.isArray(data.packages) ? data.packages : [];
          setPackages(nextPkgs);

          const requestedHallId = params.get("hallId") || params.get("hall");
          const matchedPkg =
            nextPkgs.find((p) => p.id === params.get("packageId")) ||
            nextPkgs.find((p) => p.name === params.get("package")) ||
            nextPkgs[0];
          setPackageName(matchedPkg ? matchedPkg.name : "Standard Hall Reservation");
          if (requestedHallId && nextHalls.some((h) => h.id === requestedHallId)) {
            setSelectedHallId(requestedHallId);
          } else if (matchedPkg?.hallId && nextHalls.some((h) => h.id === matchedPkg.hallId)) {
            setSelectedHallId(matchedPkg.hallId);
          } else if (nextHalls[0]) {
            setSelectedHallId(nextHalls[0].id);
          }
        }
        if (aRes.ok) {
          const aData = await aRes.json();
          const days: PublicAvailabilityDay[] = Array.isArray(aData.days) ? aData.days : [];
          setHeldDates(
            days
              .filter(
                (d) =>
                  Array.isArray(d.halls) &&
                  d.halls.length > 0 &&
                  d.halls.every((h) => {
                    const f = readHallFree(h);
                    return !f.fullDay && !f.morning && !f.evening;
                  })
              )
              .map((d) => d.date)
          );
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setVenueLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVenueId]);

  const catalogVenue = venues.find((v) => v.id === selectedVenueId);
  const venue = serverVenue
    ? {
        id: serverVenue.id,
        name: serverVenue.name,
        area: serverVenue.area,
        type: serverVenue.type,
        capacity:
          halls.length > 0
            ? Math.max(...halls.map((h) => h.capacity))
            : catalogVenue?.capacity ?? 500,
        price: Number(serverVenue.startingPriceEtb ?? catalogVenue?.price ?? 0),
        depositType: serverVenue.depositType === "fixed" ? ("fixed" as const) : ("percentage" as const),
        depositValue: typeof serverVenue.depositValue === "number" ? serverVenue.depositValue : 25,
        photos: Array.isArray(serverVenue.photos) ? serverVenue.photos : [],
        imageLabel: serverVenue.name,
      }
    : catalogVenue;

  if (venueLoading && !venue) {
    return <LoadingSkeleton label="Loading booking form…" rows={7} />;
  }

  if (!venue) {
    return (
      <div className="page-stack narrow-form">
        <section className="card not-found" style={{ textAlign: "center", padding: "48px 24px" }}>
          <h2>Select a venue first</h2>
          <p className="muted" style={{ marginBottom: "20px" }}>
            Choose a venue from the directory to begin your booking request.
          </p>
          <Link className="btn btn-primary" href="/venues">
            Browse Venues
          </Link>
        </section>
      </div>
    );
  }

  const packageOptions =
    packages.length > 0
      ? packages
      : [
          {
            id: undefined as string | undefined,
            hallId: null,
            name: "Standard Hall Reservation",
            priceEtb: venue.price || 0,
            description: "Full hall reservation",
            pricingModel: "flat" as const,
          },
        ];

  const chosenPackage =
    packageOptions.find((item) => item.name === packageName) || packageOptions[0];
  const chosenHall = halls.find((h) => h.id === selectedHallId) || halls[0] || null;
  const maxGuests = chosenHall?.capacity || venue.capacity || 1000;
  const guestCountNum = Math.max(0, Number(guests) || 0);
  const basePackagePrice =
    chosenPackage.priceEtb > 0
      ? chosenPackage.priceEtb
      : chosenHall
      ? timeSlot === "morning" && chosenHall.morningPriceEtb
        ? chosenHall.morningPriceEtb
        : timeSlot === "evening" && chosenHall.eveningPriceEtb
        ? chosenHall.eveningPriceEtb
        : chosenHall.pricePerDayEtb
      : venue.price;
  const estimatedTotal =
    chosenPackage.pricingModel === "per_guest"
      ? basePackagePrice * Math.max(1, guestCountNum)
      : basePackagePrice;
  const depositType = venue.depositType ?? "percentage";
  const depositValue = venue.depositValue ?? 25;
  const estimatedDeposit =
    estimatedTotal <= 0
      ? 0
      : depositType === "fixed"
      ? Math.min(estimatedTotal, Math.max(0, depositValue))
      : Math.round((estimatedTotal * Math.min(100, Math.max(0, depositValue))) / 100);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!venue || submitting.current) return;
    const next: Record<string, string> = {};
    if (!customerName.trim()) next.customer = t("enterName", locale);
    if (!eventDate) next.date = t("dateRequired", locale);
    else if (eventDate < new Date().toISOString().slice(0, 10)) next.date = t("futureDate", locale);
    else if (heldDates.includes(eventDate)) next.date = t("dateError", locale);
    const guestCount = Number(guests);
    if (!guests || !Number.isInteger(guestCount) || guestCount < 1 || guestCount > maxGuests) {
      next.guests = `Enter between 1 and ${maxGuests} guests`;
    }
    if (!chosenHall?.id) next.hall = "Select an available hall";
    setErrors(next);
    if (Object.keys(next).length) {
      setStatus("error");
      setMessage(t("fixFields", locale));
      return;
    }

    const slotLabel =
      timeSlot === "morning"
        ? "Morning (08:00 – 13:00)"
        : timeSlot === "evening"
        ? "Evening (15:00 – 22:00)"
        : "Full Day (09:00 – 22:00)";

    const summaryLines = [
      "Booking Request Details:",
      `• Venue: ${venue.name} (${venue.area})`,
      `• Full name: ${customerName.trim()}`,
      `• Event date: ${eventDate}`,
      `• Hall / Space: ${chosenHall!.name}`,
      `• Time Slot: ${slotLabel}`,
      `• Guests: ${guestCount}`,
      `• Package: ${chosenPackage.name}`,
      `• Estimated Amount: ${formatETB(estimatedTotal, locale)}`,
      `• Deposit Due: ${formatETB(estimatedDeposit, locale)}`,
    ];
    if (notes.trim()) {
      summaryLines.push(`• Notes: ${notes.trim()}`);
    }

    const request = {
      venueId: venue.id,
      subject: `Booking request — ${venue.name} (${eventDate})`,
      initialMessage: summaryLines.join("\n"),
      eventDate,
      guestCount,
    };
    const fingerprint = JSON.stringify(request);
    if (submission.current?.fingerprint !== fingerprint) {
      submission.current = { fingerprint, id: newSubmissionId() };
    }
    submitting.current = true;
    setStatus("loading");
    setMessage("");
    try {
      const res = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...request, submissionId: submission.current.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          res.status >= 500
            ? "Unable to send booking request right now. Please try again."
            : data.error || "Unable to send booking request"
        );
      }

      if (typeof data.id !== "string" || !data.id) throw new Error("The request receipt could not be loaded. Check My inquiries before submitting again.");
      setStatus("success");
      router.replace(venueInquiryReceiptHref(data.id));
    } catch (err) {
      submitting.current = false;
      setStatus("error");
      setMessage(
        err instanceof TypeError
          ? "Unable to connect. Check your internet connection and try again."
          : err instanceof Error
          ? err.message
          : "Unable to submit booking"
      );
    }
  }

  return (
    <div className="page-stack narrow-form">
      <PageHeading title={t("bookingRequest", locale)} description={venue.name} />
      <div className="booking-layout">
        <FormState status={status} locale={locale} message={message}>
          <form className="card form-card" onSubmit={onSubmit} noValidate>
            <div className="form-section">
              <h2>{t("eventDetails", locale)}</h2>
              <div className="form-grid-2col">
                {venues.length > 1 && (
                  <div className="form-grid-full">
                    <label className="label" htmlFor="booking-venue">
                      {t("venue", locale)}
                    </label>
                    <select
                      id="booking-venue"
                      className="field"
                      value={selectedVenueId}
                      onChange={(e) => setSelectedVenueId(e.target.value)}
                    >
                      {venues.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.area})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="label" htmlFor="booking-customer">
                    {t("fullName", locale)} <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="booking-customer"
                    className={`field ${errors.customer ? "field-error" : ""}`}
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      setErrors((v) => ({ ...v, customer: "" }));
                    }}
                    aria-invalid={Boolean(errors.customer)}
                  />
                  {errors.customer && <p className="field-error-text">{errors.customer}</p>}
                </div>

                <div>
                  <label className="label" htmlFor="booking-date">
                    {t("eventDateLabel", locale)} <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="booking-date"
                    className={`field ${errors.date ? "field-error" : ""}`}
                    type="date"
                    min={new Date().toISOString().slice(0, 10)}
                    value={eventDate}
                    onChange={(e) => {
                      setEventDate(e.target.value);
                      setErrors((v) => ({ ...v, date: "" }));
                    }}
                    aria-invalid={Boolean(errors.date)}
                  />
                  {errors.date && <p className="field-error-text">{errors.date}</p>}
                </div>

                {halls.length > 0 && (
                  <div>
                    <label className="label" htmlFor="booking-hall">
                      Hall / Space <span aria-hidden="true">*</span>
                    </label>
                    <select
                      id="booking-hall"
                      className={`field ${errors.hall ? "field-error" : ""}`}
                      value={chosenHall?.id || ""}
                      onChange={(e) => {
                        setSelectedHallId(e.target.value);
                        setErrors((v) => ({ ...v, hall: "" }));
                      }}
                    >
                      {halls.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name} (up to {h.capacity} guests)
                        </option>
                      ))}
                    </select>
                    {errors.hall && <p className="field-error-text">{errors.hall}</p>}
                  </div>
                )}

                <div>
                  <label className="label" htmlFor="booking-slot">
                    Time Slot
                  </label>
                  <select
                    id="booking-slot"
                    className="field"
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value as "full_day" | "morning" | "evening")}
                  >
                    <option value="full_day">Full Day (09:00 – 22:00)</option>
                    <option value="morning">Morning (08:00 – 13:00)</option>
                    <option value="evening">Evening (15:00 – 22:00)</option>
                  </select>
                </div>

                <div>
                  <label className="label" htmlFor="booking-guests">
                    {t("guestLabel", locale)} <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="booking-guests"
                    className={`field ${errors.guests ? "field-error" : ""}`}
                    type="number"
                    min="1"
                    max={maxGuests}
                    value={guests}
                    onChange={(e) => {
                      setGuests(e.target.value);
                      setErrors((v) => ({ ...v, guests: "" }));
                    }}
                    aria-invalid={Boolean(errors.guests)}
                  />
                  {errors.guests && <p className="field-error-text">{errors.guests}</p>}
                </div>

                <div>
                  <label className="label" htmlFor="booking-package">
                    {t("package", locale)} <span aria-hidden="true">*</span>
                  </label>
                  <select
                    id="booking-package"
                    className="field"
                    value={chosenPackage.name}
                    onChange={(e) => setPackageName(e.target.value)}
                  >
                    {packageOptions.map((item) => (
                      <option key={item.id || item.name} value={item.name}>
                        {item.name} —{" "}
                        {item.priceEtb > 0
                          ? `${formatETB(item.priceEtb, locale)}${item.pricingModel === "per_guest" ? " / guest" : ""}`
                          : "Custom Quote"}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-grid-full">
                  <label className="label" htmlFor="booking-notes">
                    {t("notes", locale)}
                  </label>
                  <textarea
                    id="booking-notes"
                    className="field textarea"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={t("notesPlaceholder", locale)}
                  />
                </div>
              </div>
            </div>
            <div className="form-actions">
              <Link className="btn btn-secondary" href={`/venues/${venue.id}`}>
                {t("cancel", locale)}
              </Link>
              <button
                className="btn btn-primary"
                type="submit"
                data-tg-primary
                disabled={status === "loading"}
              >
                {status === "loading" ? t("saving", locale) : t("submit", locale)}{" "}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
            <p className="muted">{t("dateRule", locale)}</p>
          </form>
        </FormState>
        <aside className="card booking-summary">
          <h2>{t("bookingSummary", locale)}</h2>
          <img className="summary-image" src={venue.photos?.[0] || venueImage(venue)} alt={`${venue.area} venue`} />
          <h3>{venue.name}</h3>
          <p>
            <MapPin size={15} aria-hidden="true" />
            {venue.area}
          </p>
          <dl>
            <div>
              <dt>{t("package", locale)}</dt>
              <dd>{chosenPackage.name}</dd>
            </div>
            {chosenHall && (
              <div>
                <dt>Hall</dt>
                <dd>{chosenHall.name}</dd>
              </div>
            )}
            <div>
              <dt>{t("date", locale)}</dt>
              <dd>{eventDate ? formatDate(eventDate, locale) : "—"}</dd>
            </div>
            <div>
              <dt>{t("guests", locale)}</dt>
              <dd>{guests || "—"}</dd>
            </div>
            <div>
              <dt>{t("amount", locale)}</dt>
              <dd>{estimatedTotal > 0 ? formatETB(estimatedTotal, locale) : "Custom Quote"}</dd>
            </div>
            <div>
              <dt>{t("depositDue", locale)}</dt>
              <dd>{estimatedDeposit > 0 ? formatETB(estimatedDeposit, locale) : "—"}</dd>
            </div>
          </dl>
          <p className="muted">{t("dateRule", locale)}</p>
        </aside>
      </div>
    </div>
  );
}

function VenueInquiryReceipt({ threadId }: { threadId: string }) {
  const { locale } = useDemo();
  const { id, kind } = parseInquiryThreadId(threadId);
  const [receipt, setReceipt] = useState<{
    venue?: { name?: string }
    subject?: string | null
    eventDate?: string | null
    guestCount?: number
  } | null>(null);
  const [unavailable, setUnavailable] = useState(kind !== "venue" || !id);

  useEffect(() => {
    if (kind !== "venue" || !id) { setUnavailable(true); return; }
    const controller = new AbortController();
    fetch(`/api/inquiries/${encodeURIComponent(id)}`, { signal: controller.signal, cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data?.conversation) setReceipt(data.conversation);
        else setUnavailable(true);
      })
      .catch(() => { if (!controller.signal.aborted) setUnavailable(true); });
    return () => controller.abort();
  }, [id, kind]);

  return <div className="page-stack narrow-form">
    {!unavailable && <div className="success-hero">
      <span className="success-mark"><Check size={25} aria-hidden="true" /></span>
      <p className="eyebrow">Booking request receipt</p>
      <h1>Booking request sent</h1>
      <p>Your request was sent to the venue. Follow the conversation for a response.</p>
    </div>}
    <section className="card booking-summary">
      {unavailable ? <h1>Receipt unavailable</h1> : <h2>Request receipt</h2>}
      {id && <p>Reference: {id}</p>}
      {receipt && <dl>
        <div><dt>{t("venue", locale)}</dt><dd>{receipt.venue?.name || receipt.subject || "Venue"}</dd></div>
        {receipt.eventDate && <div><dt>{t("date", locale)}</dt><dd>{formatDate(receipt.eventDate, locale)}</dd></div>}
        {typeof receipt.guestCount === "number" && receipt.guestCount > 0 && <div><dt>{t("guests", locale)}</dt><dd>{formatNumber(receipt.guestCount, locale)}</dd></div>}
      </dl>}
      {unavailable && <p className="muted" role="status">Receipt details could not be loaded. Check My inquiries for your request before submitting again.</p>}
      <div className="form-actions">
        {kind === "venue" && id && !unavailable && <Link className="btn btn-primary" href={inquiryHref(threadId)}>Open Chat <ArrowRight size={16} aria-hidden="true" /></Link>}
        <Link className="btn btn-secondary" href="/my-inquiries">My inquiries</Link>
      </div>
    </section>
  </div>;
}

export function BookingSubmitted() {
  const params = useSearchParams();
  const inquiry = params.get("inquiry");
  return inquiry ? <VenueInquiryReceipt key={inquiry} threadId={inquiry} /> : <BookingPaymentSubmitted />;
}

function BookingPaymentSubmitted() {
  const { locale } = useDemo();
  const params = useSearchParams();
  const router = useRouter();
  const bookingId = params.get("booking") || "";
  const [loading, setLoading] = useState(true);
  const [booking, setBooking] = useState<any>(null);

  useEffect(() => {
    if (!bookingId) {
      setLoading(false);
      return;
    }
    fetch(`/api/bookings/${encodeURIComponent(bookingId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.id) setBooking(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [bookingId]);

  if (loading) {
    return <LoadingSkeleton label="Loading booking summary…" rows={6} />;
  }

  const badgeStatus =
    booking?.status === "confirmed"
      ? "Confirmed"
      : booking?.status === "cancelled"
      ? "Canceled"
      : "Requested";

  return (
    <div className="page-stack narrow-form">
      <div className="success-hero">
        <span className="success-mark">
          <Check size={25} aria-hidden="true" />
        </span>
        <p className="eyebrow">{t("bookingSubmitted", locale)}</p>
        <h1>{t("bookingRequest", locale)}</h1>
        <p>
          {t("requested", locale)} · {booking?.id ? booking.id.slice(0, 8) : "—"}
        </p>
      </div>
      {booking && (
        <div className="card booking-summary">
          <h2>{t("bookingSummary", locale)}</h2>
          <p>{booking.venue?.name || t("venue", locale)}</p>
          <p>
            {formatDate(booking.startTime.slice(0, 10), locale)} · {formatNumber(booking.guestCount, locale)}{" "}
            {t("guests", locale)}
          </p>
          <StatusBadge status={badgeStatus} locale={locale} />
          <p>{t("dateRule", locale)}</p>
          <div className="form-actions">
            <Link className="btn btn-secondary" href="/my-bookings">
              {t("myBookings", locale)}
            </Link>
            <button
              className="btn btn-primary"
              type="button"
              data-tg-primary
              onClick={() => router.push(`/payments/deposit?booking=${booking.id}`)}
            >
              Continue to Deposit Payment <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
