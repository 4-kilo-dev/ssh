"use client";

import React, { useState } from "react";
import { Link, useRouter } from "@/lib/nav";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Check, MapPin } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatDate, formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { venueImage } from "@/lib/images";
import { PageHeading } from "./shared";

export function BookingRequestForm() {
  const { locale, venues, customers, createBooking, isDateHeld } = useDemo();
  const router = useRouter();
  const params = useSearchParams();
  const venue = venues.find((v) => v.id === params.get("venue")) || venues[0];

  const packages =
    venue?.packages && venue.packages.length > 0
      ? venue.packages
      : [
          {
            name: "Standard Hall Reservation",
            price: venue?.price || 0,
            description: "Full hall reservation",
            pricingModel: "flat" as const,
          },
        ];

  const initialPackage =
    packages.find((p) => p.id && p.id === params.get("packageId")) ||
    packages.find((p) => p.name === params.get("package")) ||
    packages[0];

  const [customerName, setCustomerName] = useState(
    customers.find((item) => item.id === "customer-1")?.name || "Hana Bekele"
  );
  const [eventDate, setEventDate] = useState(params.get("date") || "");
  const [guests, setGuests] = useState("");
  const [packageName, setPackageName] = useState(initialPackage.name);
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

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
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!customerName.trim()) next.customer = t("enterName", locale);
    if (!eventDate) next.date = t("dateRequired", locale);
    else if (eventDate < new Date().toISOString().slice(0, 10)) next.date = t("futureDate", locale);
    else if (isDateHeld(venue.id, eventDate)) next.date = t("dateError", locale);
    const guestCount = Number(guests);
    if (!guests || !Number.isInteger(guestCount) || guestCount < 1 || guestCount > venue.capacity)
      next.guests = t("guestsError", locale);
    if (!packageName) next.package = t("packageRequired", locale);
    setErrors(next);
    if (Object.keys(next).length) {
      setStatus("error");
      setMessage(t("fixFields", locale));
      return;
    }
    setStatus("loading");
    setMessage("");

    let serverSubtotal = estimatedTotal;
    let serverDeposit = estimatedDeposit;
    let serverBookingId: string | undefined;

    try {
      const vRes = await fetch(`/api/venues/${venue.id}`);
      let hallId = "";
      if (vRes.ok) {
        const vData = await vRes.json();
        const availableHalls = Array.isArray(vData.halls) ? vData.halls : [];
        if (chosenPackage.hallId && availableHalls.some((h: { id: string }) => h.id === chosenPackage.hallId)) {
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
          if (typeof serverBooking.depositRequiredEtb === "number")
            serverDeposit = serverBooking.depositRequiredEtb;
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
    setStatus("success");
    setMessage(t("bookingSubmitted", locale));
    window.setTimeout(() => router.push(`/bookings/submitted?booking=${booking.id}`), 350);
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
                    aria-describedby={errors.customer ? "customer-error" : undefined}
                  />
                  {errors.customer && (
                    <p id="customer-error" className="field-error-text">
                      {errors.customer}
                    </p>
                  )}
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
                    aria-describedby={errors.date ? "date-error" : "date-help"}
                  />
                  {errors.date && (
                    <p id="date-error" className="field-error-text">
                      {errors.date}
                    </p>
                  )}
                  <p id="date-help" className="field-help">
                    {t("dateRule", locale)}
                  </p>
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
                    max={venue.capacity}
                    value={guests}
                    onChange={(e) => {
                      setGuests(e.target.value);
                      setErrors((v) => ({ ...v, guests: "" }));
                    }}
                    aria-invalid={Boolean(errors.guests)}
                    aria-describedby={errors.guests ? "guests-error" : undefined}
                  />
                  {errors.guests && (
                    <p id="guests-error" className="field-error-text">
                      {errors.guests}
                    </p>
                  )}
                </div>

                <div>
                  <label className="label" htmlFor="booking-package">
                    {t("package", locale)} <span aria-hidden="true">*</span>
                  </label>
                  <select
                    id="booking-package"
                    className={`field ${errors.package ? "field-error" : ""}`}
                    value={packageName}
                    onChange={(e) => {
                      setPackageName(e.target.value);
                      setErrors((v) => ({ ...v, package: "" }));
                    }}
                    aria-invalid={Boolean(errors.package)}
                  >
                    {packages.map((item) => (
                      <option key={item.id || item.name} value={item.name}>
                        {item.name} —{" "}
                        {item.price > 0
                          ? `${formatETB(item.price, locale)}${item.pricingModel === "per_guest" ? " / guest" : ""}`
                          : "Custom Quote"}
                      </option>
                    ))}
                  </select>
                  {errors.package && <p className="field-error-text">{errors.package}</p>}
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
            <p className="small-note">{t("noBackend", locale)}</p>
          </form>
        </FormState>
        <aside className="card booking-summary">
          <h2>{t("bookingSummary", locale)}</h2>
          <img className="summary-image" src={venueImage(venue)} alt={`${venue.area} venue`} />
          <h3>{venue.name}</h3>
          <p>
            <MapPin size={15} aria-hidden="true" />
            {venue.area}
          </p>
          <dl>
            <div>
              <dt>{t("package", locale)}</dt>
              <dd>{packageName}</dd>
            </div>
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
          <p className="muted">{t("availabilityHint", locale)}</p>
        </aside>
      </div>
    </div>
  );
}

export function BookingSubmitted() {
  const { locale, bookings, venues } = useDemo();
  const params = useSearchParams();
  const router = useRouter();
  const booking = bookings.find((b) => b.id === params.get("booking"));
  return (
    <div className="page-stack narrow-form">
      <div className="success-hero">
        <span className="success-mark">
          <Check size={25} aria-hidden="true" />
        </span>
        <p className="eyebrow">{t("bookingSubmitted", locale)}</p>
        <h1>{t("bookingRequest", locale)}</h1>
        <p>
          {t("requested", locale)} · {booking?.id || "—"}
        </p>
      </div>
      {booking && (
        <div className="card booking-summary">
          <h2>{t("bookingSummary", locale)}</h2>
          <p>{venues.find((v) => v.id === booking.venueId)?.name}</p>
          <p>
            {formatDate(booking.eventDate, locale)} · {formatNumber(booking.guests, locale)}{" "}
            {t("guests", locale)}
          </p>
          <StatusBadge status={booking.status} locale={locale} />
          <p>{t("dateRule", locale)}</p>
          <div className="form-actions">
            <Link className="btn btn-secondary" href="/venues">
              {t("venues", locale)}
            </Link>
            <button
              className="btn btn-primary"
              type="button"
              data-tg-primary
              onClick={() => router.push(`/payments/deposit?booking=${booking.id}`)}
            >
              {t("payDeposit", locale)} <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
