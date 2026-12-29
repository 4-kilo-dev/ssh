"use client";

import "@/app/styles/checkout-flow.css";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useRouter } from "@/lib/nav";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { formatDate, formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { StatusBadge } from "@/components/StatusBadge";
import { venueImage } from "@/lib/images";
import { inquiryHref, parseInquiryThreadId, venueInquiryThreadId } from "@/lib/inquiry-links";
import { BOOKING_SLOT_HOURS, type BookingSlotOption } from "@/lib/inquiry-booking-prefill";
import {
  filterPackagesForHall,
  formatGuestRangeHint,
  validateGuestCountForSelection,
} from "@/lib/booking-package-rules";
import { fetchVenueAvailabilityDays } from "@/lib/venue-availability-client";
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
  minGuests?: number | null;
  maxGuests?: number | null;
}

const AVAILABILITY_LOOKAHEAD_DAYS = 365;

type SlotKey = BookingSlotOption;

const SLOT_OPTIONS: ReadonlyArray<{
  key: SlotKey;
  label: string;
  window: string;
  fullLabel: string;
  startTime: string;
  endTime: string;
}> = [
  {
    key: "full_day",
    label: "Full Day",
    window: "09:00 – 22:00",
    fullLabel: "Full Day (09:00 – 22:00)",
    startTime: BOOKING_SLOT_HOURS.full_day.startTime,
    endTime: BOOKING_SLOT_HOURS.full_day.endTime,
  },
  {
    key: "morning",
    label: "Morning",
    window: "08:00 – 14:00",
    fullLabel: "Morning (08:00 – 14:00)",
    startTime: BOOKING_SLOT_HOURS.morning.startTime,
    endTime: BOOKING_SLOT_HOURS.morning.endTime,
  },
  {
    key: "evening",
    label: "Evening",
    window: "15:00 – 22:00",
    fullLabel: "Evening (15:00 – 22:00)",
    startTime: BOOKING_SLOT_HOURS.evening.startTime,
    endTime: BOOKING_SLOT_HOURS.evening.endTime,
  },
];

function parseInitialSlot(raw: string | null): SlotKey {
  if (raw === "morning") return "morning";
  if (raw === "evening") return "evening";
  return "full_day";
}

function slotRateForHall(hall: ServerHall | null, slot: SlotKey): number {
  if (!hall) return 0;
  if (slot === "morning" && hall.morningPriceEtb) return hall.morningPriceEtb;
  if (slot === "evening" && hall.eveningPriceEtb) return hall.eveningPriceEtb;
  return hall.pricePerDayEtb || 0;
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
  const [timeSlot, setTimeSlot] = useState<SlotKey>(() => parseInitialSlot(params.get("slot")));
  const [availabilityDays, setAvailabilityDays] = useState<PublicAvailabilityDay[]>([]);
  const [heldDates, setHeldDates] = useState<string[]>([]);
  const [venueLoading, setVenueLoading] = useState(true);

  const [customerName, setCustomerName] = useState(account?.name || "");
  const [eventDate, setEventDate] = useState(params.get("date") || "");
  const [guests, setGuests] = useState(params.get("guests") || "");
  const [packageName, setPackageName] = useState(params.get("package") || "");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submission = useRef<{ fingerprint: string; id: string } | null>(null);
  const submitting = useRef(false);
  const didInitCustomerName = useRef(false);
  const todayKey = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    if (account?.name && !didInitCustomerName.current) {
      didInitCustomerName.current = true;
      setCustomerName((prev) => prev || account.name);
    }
  }, [account?.name]);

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

    Promise.all([
      fetch(`/api/venues/${encodeURIComponent(selectedVenueId)}`),
      fetchVenueAvailabilityDays<PublicAvailabilityDay>(
        selectedVenueId,
        fromDate,
        AVAILABILITY_LOOKAHEAD_DAYS
      ).catch(() => null),
    ])
      .then(async ([vRes, availability]) => {
        if (cancelled) return;
        if (vRes.ok) {
          const data = await vRes.json();
          setServerVenue(data.venue || null);
          const nextHalls: ServerHall[] = Array.isArray(data.halls) ? data.halls : [];
          setHalls(nextHalls);
          const nextPkgs: ServerPackage[] = Array.isArray(data.packages) ? data.packages : [];
          setPackages(nextPkgs);

          const requestedHallId = params.get("hallId") || params.get("hall");
          const requestedPkg =
            nextPkgs.find((p) => p.id === params.get("packageId")) ||
            nextPkgs.find((p) => p.name === params.get("package")) ||
            null;
          let initialHall: ServerHall | null = null;
          if (requestedHallId && nextHalls.some((h) => h.id === requestedHallId)) {
            initialHall = nextHalls.find((h) => h.id === requestedHallId) || null;
          } else if (requestedPkg?.hallId && nextHalls.some((h) => h.id === requestedPkg.hallId)) {
            initialHall = nextHalls.find((h) => h.id === requestedPkg.hallId) || null;
          } else if (nextHalls[0]) {
            initialHall = nextHalls[0];
          }
          setSelectedHallId(initialHall ? initialHall.id : "");
          const compatiblePkgs = filterPackagesForHall(nextPkgs, initialHall);
          const initialPkg =
            (requestedPkg && compatiblePkgs.some((p) => p.id === requestedPkg.id)
              ? requestedPkg
              : null) || compatiblePkgs[0] || null;
          setPackageName(initialPkg ? initialPkg.name : "Standard Hall Reservation");
        }
        if (availability) {
          const days = availability;
          setAvailabilityDays(days);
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

  const chosenHall = halls.find((h) => h.id === selectedHallId) || halls[0] || null;

  const selectedDayHallFree = useMemo(() => {
    if (!eventDate || !chosenHall) return null;
    const day = availabilityDays.find((d) => d.date === eventDate);
    const hallEntry = day?.halls?.find((h) => h.hallId === chosenHall.id);
    if (!hallEntry) return null;
    return readHallFree(hallEntry);
  }, [availabilityDays, eventDate, chosenHall]);

  if (venueLoading && !venue) {
    return <LoadingSkeleton label="Loading booking form…" rows={7} />;
  }

  if (!venue) {
    return (
      <div className="chk-page">
        <section className="chk-receipt-card">
          <div className="chk-receipt-icon is-warning" aria-hidden="true">
            <AlertTriangle size={26} />
          </div>
          <h1>Select a venue first</h1>
          <p>Choose a venue from the directory to begin your booking request.</p>
          <div className="chk-receipt-actions">
            <Link className="btn btn-primary" href="/venues">
              Browse Venues
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const hallSlotRate = slotRateForHall(chosenHall, timeSlot);
  const compatiblePackages = filterPackagesForHall(packages, chosenHall);
  const standardHallOption: Omit<ServerPackage, "id"> & { id?: string } = {
    id: undefined,
    hallId: chosenHall?.id ?? null,
    name: "Standard Hall Reservation",
    priceEtb: hallSlotRate > 0 ? hallSlotRate : venue.price || 0,
    description: chosenHall
      ? `Hall hire only for ${chosenHall.name}`
      : "Full hall reservation",
    pricingModel: "flat",
    minGuests: 1,
    maxGuests: chosenHall?.capacity ?? null,
  };
  const packageOptions =
    compatiblePackages.length > 0
      ? [
          ...compatiblePackages,
          ...(compatiblePackages.some((p) => p.name === "Standard Hall Reservation")
            ? []
            : [standardHallOption]),
        ]
      : [standardHallOption];

  const chosenPackage =
    packageOptions.find((item) => item.name === packageName) || packageOptions[0];
  const guestCountRaw = guests.trim();
  const guestCountNum = guestCountRaw ? Number(guestCountRaw) : 0;
  const guestValidation = guestCountRaw
    ? validateGuestCountForSelection({
        guests: guestCountNum,
        hall: chosenHall,
        pkg: chosenPackage,
        fallbackMaxCapacity: venue.capacity || 1000,
      })
    : null;
  const guestRangeHint = formatGuestRangeHint({
    hall: chosenHall,
    pkg: chosenPackage,
    fallbackMaxCapacity: venue.capacity || 1000,
  });
  const hallCap = chosenHall?.capacity ?? venue.capacity ?? 1000;
  const effectiveMaxGuests =
    typeof chosenPackage.maxGuests === "number" && chosenPackage.maxGuests > 0
      ? Math.min(hallCap, chosenPackage.maxGuests)
      : hallCap;
  const hasInvalidGuestCount = Boolean(guestValidation && !guestValidation.valid);
  const basePackagePrice =
    chosenPackage.priceEtb > 0
      ? chosenPackage.priceEtb
      : hallSlotRate || venue.price;
  const estimatedTotal = hasInvalidGuestCount
    ? 0
    : chosenPackage.pricingModel === "per_guest"
      ? basePackagePrice * guestCountNum
      : basePackagePrice;
  const depositType = venue.depositType ?? "percentage";
  const depositValue = venue.depositValue ?? 25;
  const estimatedDeposit =
    estimatedTotal <= 0
      ? 0
      : depositType === "fixed"
        ? Math.min(estimatedTotal, Math.max(0, depositValue))
        : Math.round((estimatedTotal * Math.min(100, Math.max(0, depositValue))) / 100);
  const estimatedBalance = Math.max(0, estimatedTotal - estimatedDeposit);
  const showSeparateHallRateNote =
    chosenPackage.pricingModel === "per_guest" && hallSlotRate > 0 && !hasInvalidGuestCount;

  const selectedSlotIsFree = selectedDayHallFree
    ? timeSlot === "morning"
      ? selectedDayHallFree.morning
      : timeSlot === "evening"
        ? selectedDayHallFree.evening
        : selectedDayHallFree.fullDay
    : null;

  const chosenSlotOption = SLOT_OPTIONS.find((s) => s.key === timeSlot) || SLOT_OPTIONS[0];

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!venue || submitting.current) return;
    const next: Record<string, string> = {};
    if (!customerName.trim()) next.customer = t("enterName", locale);
    if (!eventDate) next.date = t("dateRequired", locale);
    else if (eventDate < new Date().toISOString().slice(0, 10)) next.date = t("futureDate", locale);
    else if (selectedDayHallFree) {
      if (selectedSlotIsFree === false) {
        next.date = `${chosenHall?.name || "This hall"} is booked for ${chosenSlotOption.label} on this date.`;
      }
    } else if (heldDates.includes(eventDate)) {
      next.date = t("dateError", locale);
    }
    const guestCount = Number(guests);
    const submitGuestCheck = validateGuestCountForSelection({
      guests: guestCount,
      hall: chosenHall,
      pkg: chosenPackage,
      fallbackMaxCapacity: venue.capacity || 1000,
    });
    if (!guests || !submitGuestCheck.valid) {
      next.guests = submitGuestCheck.error || "Enter a valid guest count";
    }
    if (halls.length > 0 && !chosenHall?.id) next.hall = "Select an available hall";
    setErrors(next);
    if (Object.keys(next).length) {
      setStatus("error");
      setMessage(t("fixFields", locale));
      const fieldOrder: Array<[string, string]> = [
        ["date", "#booking-date"],
        ["hall", "#booking-hall"],
        ["guests", "#booking-guests"],
        ["customer", "#booking-customer"],
      ];
      for (const [key, selector] of fieldOrder) {
        if (next[key]) {
          const el = document.querySelector<HTMLElement>(selector);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            el.focus({ preventScroll: true });
          }
          break;
        }
      }
      return;
    }

    const summaryLines = [
      "Booking Request Details:",
      `• Venue: ${venue.name} (${venue.area})`,
      `• Full name: ${customerName.trim()}`,
      `• Event date: ${eventDate}`,
      `• Hall / Space: ${chosenHall?.name || venue.name}`,
      `• Time Slot: ${chosenSlotOption.fullLabel}`,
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
      eventStartTime: chosenSlotOption.startTime,
      eventEndTime: chosenSlotOption.endTime,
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

      if (typeof data.id !== "string" || !data.id) {
        throw new Error(
          "The request receipt could not be loaded. Check My inquiries before submitting again."
        );
      }
      setStatus("success");
      router.replace(inquiryHref(venueInquiryThreadId(data.id)));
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
    <div className="chk-page">
      <div className="chk-breadcrumbs">
        <Link href="/venues">{t("venues", locale)}</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/venues/${venue.id}`}>{venue.name}</Link>
        <span aria-hidden="true">/</span>
        <span>{t("bookingRequest", locale)}</span>
      </div>

      <header className="chk-head">
        <div className="chk-head-copy">
          <h1>{t("bookingRequest", locale)}</h1>
          <p>{venue.name} · {venue.area}, Addis Ababa</p>
        </div>
      </header>

      <div className="chk-steps" aria-label="Booking progress">
        <span className="chk-step is-active">
          <span className="chk-step-num">1</span>
          <span>Event &amp; Space</span>
        </span>
        <span className="chk-step-sep" aria-hidden="true" />
        <span className="chk-step">
          <span className="chk-step-num">2</span>
          <span>Venue Confirms in Chat</span>
        </span>
        <span className="chk-step-sep" aria-hidden="true" />
        <span className="chk-step">
          <span className="chk-step-num">3</span>
          <span>Deposit Locks Date</span>
        </span>
      </div>

      <div className="chk-layout">
        <FormState status={status} locale={locale} message={message}>
          <form className="chk-card" onSubmit={onSubmit} noValidate>
            <section className="chk-section">
              <div className="chk-section-head">
                <h2>1. Space &amp; schedule</h2>
                <p>Pick your preferred hall, date, and event time window.</p>
              </div>

              <div className="chk-field-grid">
                {venues.length > 1 && (
                  <div className="chk-field-full">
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
                  <label className="label" htmlFor="booking-date">
                    {t("eventDateLabel", locale)} <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="booking-date"
                    className={`field ${errors.date ? "field-error" : ""}`}
                    type="date"
                    min={todayKey}
                    value={eventDate}
                    onChange={(e) => {
                      setEventDate(e.target.value);
                      setErrors((v) => ({ ...v, date: "" }));
                    }}
                    aria-invalid={Boolean(errors.date)}
                  />
                  {eventDate && selectedDayHallFree && (
                    <span
                      className={`chk-avail-pill ${selectedSlotIsFree ? "is-open" : "is-booked"}`}
                    >
                      {selectedSlotIsFree
                        ? `${chosenHall?.name || "Hall"} · ${chosenSlotOption.label} available`
                        : `${chosenHall?.name || "Hall"} · ${chosenSlotOption.label} booked`}
                    </span>
                  )}
                  {eventDate && !selectedDayHallFree && heldDates.includes(eventDate) && (
                    <span className="chk-avail-pill is-booked">Date fully booked</span>
                  )}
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
                        const nextHallId = e.target.value;
                        setSelectedHallId(nextHallId);
                        const nextHall = halls.find((h) => h.id === nextHallId) || null;
                        const nextCompatible = filterPackagesForHall(packages, nextHall);
                        if (
                          packageName !== "Standard Hall Reservation" &&
                          !nextCompatible.some((p) => p.name === packageName)
                        ) {
                          setPackageName(nextCompatible[0]?.name || "Standard Hall Reservation");
                        }
                        setErrors((v) => ({ ...v, hall: "", guests: "" }));
                      }}
                    >
                      {halls.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name} (up to {formatNumber(h.capacity, locale)} guests)
                        </option>
                      ))}
                    </select>
                    {errors.hall && <p className="field-error-text">{errors.hall}</p>}
                  </div>
                )}
              </div>

              <div>
                <span className="label">Time Slot</span>
                <div className="chk-slot-grid" role="radiogroup" aria-label="Time slot">
                  {SLOT_OPTIONS.map((slot) => {
                    const isActive = timeSlot === slot.key;
                    const slotRate = slotRateForHall(chosenHall, slot.key);
                    const slotFree = selectedDayHallFree
                      ? slot.key === "morning"
                        ? selectedDayHallFree.morning
                        : slot.key === "evening"
                          ? selectedDayHallFree.evening
                          : selectedDayHallFree.fullDay
                      : true;
                    return (
                      <button
                        key={slot.key}
                        type="button"
                        role="radio"
                        aria-checked={isActive}
                        className={`chk-slot-card ${isActive ? "is-active" : ""} ${!slotFree ? "is-unavailable" : ""}`}
                        onClick={() => {
                          setTimeSlot(slot.key);
                          setErrors((v) => ({ ...v, date: "" }));
                        }}
                      >
                        <div className="chk-slot-top">
                          <span className="chk-slot-title">{slot.label}</span>
                          {!slotFree && <span className="chk-slot-status">Booked</span>}
                        </div>
                        <span className="chk-slot-time">{slot.window}</span>
                        {slotRate > 0 && (
                          <span className="chk-slot-price">{formatETB(slotRate, locale)}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            <section className="chk-section">
              <div className="chk-section-head">
                <h2>2. Package &amp; guests</h2>
                <p>Select a package to preview the estimated total and deposit.</p>
              </div>

              <div className="chk-field-grid">
                <div>
                  <label className="label" htmlFor="booking-guests">
                    {t("guestLabel", locale)} <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="booking-guests"
                    className={`field ${errors.guests || hasInvalidGuestCount ? "field-error" : ""}`}
                    type="number"
                    min={
                      chosenPackage.minGuests && chosenPackage.minGuests > 0
                        ? chosenPackage.minGuests
                        : 1
                    }
                    max={effectiveMaxGuests}
                    placeholder={`Up to ${chosenHall?.capacity || venue.capacity || 1000}`}
                    value={guests}
                    onChange={(e) => {
                      setGuests(e.target.value);
                      setErrors((v) => ({ ...v, guests: "" }));
                    }}
                    aria-invalid={Boolean(errors.guests || hasInvalidGuestCount)}
                  />
                  <p className="chk-field-hint">{guestRangeHint}</p>
                  {(errors.guests || guestValidation?.error) && (
                    <p className="field-error-text">{errors.guests || guestValidation?.error}</p>
                  )}
                </div>
              </div>

              <div className="chk-pkg-grid" role="radiogroup" aria-label={t("package", locale)}>
                {packageOptions.map((item) => {
                  const isActive = chosenPackage.name === item.name;
                  const scopedHall = item.hallId ? halls.find((h) => h.id === item.hallId) : null;
                  return (
                    <button
                      key={item.id || item.name}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      className={`chk-pkg-card ${isActive ? "is-active" : ""}`}
                      onClick={() => {
                        setPackageName(item.name);
                        if (item.hallId && halls.some((h) => h.id === item.hallId)) {
                          setSelectedHallId(item.hallId);
                        }
                      }}
                    >
                      <div className="chk-pkg-head">
                        <div>
                          <div className="chk-pkg-name">{item.name}</div>
                          {scopedHall && <span className="chk-pkg-scope">{scopedHall.name}</span>}
                          {(item.minGuests || item.maxGuests) && (
                            <span className="chk-pkg-meta">
                              {item.minGuests && item.maxGuests
                                ? `${formatNumber(item.minGuests, locale)}–${formatNumber(item.maxGuests, locale)} guests`
                                : item.minGuests
                                  ? `Min ${formatNumber(item.minGuests, locale)} guests`
                                  : `Up to ${formatNumber(item.maxGuests!, locale)} guests`}
                            </span>
                          )}
                        </div>
                        <span className="chk-pkg-check" aria-hidden="true">
                          {isActive && <Check size={12} />}
                        </span>
                      </div>
                      {item.description && <p className="chk-pkg-desc">{item.description}</p>}
                      <div className="chk-pkg-price">
                        {item.priceEtb > 0
                          ? `${formatETB(item.priceEtb, locale)}${item.pricingModel === "per_guest" ? " / guest" : ""}`
                          : "Custom Quote"}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="chk-section">
              <div className="chk-section-head">
                <h2>3. Contact &amp; event notes</h2>
                <p>Share any seating, catering, or timing preferences for the venue team.</p>
              </div>

              <div className="chk-field-grid">
                <div className="chk-field-full">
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

                <div className="chk-field-full">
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

              <p className="chk-hold-rule">
                Sending a request does not hold the date. Your date is held once the venue accepts
                and your deposit is verified.
              </p>

              {status === "error" && message && (
                <p className="field-error-text" role="alert">
                  {message}
                </p>
              )}

              <div className="chk-actions">
                <Link className="btn btn-secondary" href={`/venues/${venue.id}`}>
                  {t("cancel", locale)}
                </Link>
                <button
                  className="btn btn-primary"
                  type="submit"
                  data-tg-primary
                  disabled={status === "loading"}
                >
                  {status === "loading" ? t("saving", locale) : t("sendBookingRequest", locale)}{" "}
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </section>
          </form>
        </FormState>

        <aside className="chk-summary" aria-label={t("bookingSummary", locale)}>
          <img
            className="chk-summary-image"
            src={venue.photos?.[0] || venueImage(venue)}
            alt={`${venue.name} in ${venue.area}`}
          />
          <div className="chk-summary-head">
            <span className="chk-summary-pill">
              <ShieldCheck size={12} aria-hidden="true" />
              Direct venue request
            </span>
            <h2>{venue.name}</h2>
            <p className="chk-summary-loc">
              <MapPin size={14} aria-hidden="true" />
              {venue.area}, Addis Ababa
            </p>
          </div>

          <dl className="chk-ledger">
            {chosenHall && (
              <div className="chk-ledger-row is-text">
                <dt>Hall</dt>
                <dd>{chosenHall.name}</dd>
              </div>
            )}
            <div className="chk-ledger-row is-text">
              <dt>Time slot</dt>
              <dd>{chosenSlotOption.label}</dd>
            </div>
            <div className="chk-ledger-row is-text">
              <dt>{t("date", locale)}</dt>
              <dd>{eventDate ? formatDate(eventDate, locale) : "—"}</dd>
            </div>
            <div className="chk-ledger-row">
              <dt>{t("guests", locale)}</dt>
              <dd>{guests ? formatNumber(guestCountNum, locale) : "—"}</dd>
            </div>
            {chosenHall && hallSlotRate > 0 && (
              <div className="chk-ledger-row">
                <dt>Hall rate ({chosenSlotOption.label})</dt>
                <dd>{formatETB(hallSlotRate, locale)}</dd>
              </div>
            )}
            <div className="chk-ledger-row is-text">
              <dt>{t("package", locale)}</dt>
              <dd>{chosenPackage.name}</dd>
            </div>
            {chosenPackage.pricingModel === "per_guest" && !hasInvalidGuestCount && guestCountNum > 0 && (
              <div className="chk-ledger-row">
                <dt>
                  Catering ({formatNumber(guestCountNum, locale)} × {formatETB(basePackagePrice, locale)})
                </dt>
                <dd>{formatETB(estimatedTotal, locale)}</dd>
              </div>
            )}
            <div className="chk-ledger-row">
              <dt>Estimated total</dt>
              <dd>
                {hasInvalidGuestCount
                  ? "Adjust guest count"
                  : estimatedTotal > 0
                    ? formatETB(estimatedTotal, locale)
                    : "Custom Quote"}
              </dd>
            </div>
            <div className="chk-ledger-row is-total">
              <dt>{t("depositDue", locale)}</dt>
              <dd>
                {hasInvalidGuestCount
                  ? "—"
                  : estimatedDeposit > 0
                    ? formatETB(estimatedDeposit, locale)
                    : "—"}
              </dd>
            </div>
            {!hasInvalidGuestCount && estimatedBalance > 0 && (
              <div className="chk-ledger-row">
                <dt>Balance due later</dt>
                <dd>{formatETB(estimatedBalance, locale)}</dd>
              </div>
            )}
          </dl>

          {showSeparateHallRateNote && (
            <p className="chk-ledger-warn">
              Estimate covers selected package; hall hire ({formatETB(hallSlotRate, locale)} for{" "}
              {chosenSlotOption.label}) is confirmed separately by the venue in chat unless
              included.
            </p>
          )}
          {hasInvalidGuestCount && guestValidation?.error && (
            <p className="chk-ledger-warn">{guestValidation.error}</p>
          )}

          <p className="chk-summary-note">
            No payment charged today — the venue reviews and confirms availability in chat first.
            Dates are held once accepted and the deposit is verified.
          </p>
        </aside>
      </div>
    </div>
  );
}

function VenueInquiryReceipt({ threadId }: { threadId: string }) {
  const { locale } = useDemo();
  const { id, kind } = parseInquiryThreadId(threadId);
  const [receipt, setReceipt] = useState<{
    venue?: { name?: string };
    subject?: string | null;
    eventDate?: string | null;
    guestCount?: number;
  } | null>(null);
  const [unavailable, setUnavailable] = useState(kind !== "venue" || !id);
  const [copiedRef, setCopiedRef] = useState(false);

  useEffect(() => {
    if (kind !== "venue" || !id) {
      setUnavailable(true);
      return;
    }
    const controller = new AbortController();
    fetch(`/api/inquiries/${encodeURIComponent(id)}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data?.conversation) setReceipt(data.conversation);
        else setUnavailable(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setUnavailable(true);
      });
    return () => controller.abort();
  }, [id, kind]);

  const handleCopyRef = async () => {
    if (!id) return;
    try {
      await navigator.clipboard.writeText(id);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      setCopiedRef(false);
    }
  };

  return (
    <div className="chk-page">
      <section className="chk-receipt-card">
        <div
          className={`chk-receipt-icon ${unavailable ? "is-danger" : "is-success"}`}
          aria-hidden="true"
        >
          {unavailable ? <AlertTriangle size={26} /> : <Check size={28} />}
        </div>

        {unavailable ? (
          <h1>Receipt unavailable</h1>
        ) : (
          <>
            <p className="eyebrow">Booking request receipt</p>
            <h1>Booking request sent</h1>
            <p>Your request was sent to the venue. Follow the conversation for a response.</p>
          </>
        )}

        {id && (
          <div className="chk-ref-pill">
            <span>Reference: {id}</span>
            <button
              type="button"
              className="chk-copy-btn"
              onClick={handleCopyRef}
              aria-label="Copy reference"
            >
              {copiedRef ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
              {copiedRef ? "Copied" : "Copy"}
            </button>
          </div>
        )}

        {receipt && (
          <dl className="chk-ledger chk-receipt-ledger">
            <div className="chk-ledger-row is-text">
              <dt>{t("venue", locale)}</dt>
              <dd>{receipt.venue?.name || receipt.subject || "Venue"}</dd>
            </div>
            {receipt.eventDate && (
              <div className="chk-ledger-row is-text">
                <dt>{t("date", locale)}</dt>
                <dd>{formatDate(receipt.eventDate, locale)}</dd>
              </div>
            )}
            {typeof receipt.guestCount === "number" && receipt.guestCount > 0 && (
              <div className="chk-ledger-row">
                <dt>{t("guests", locale)}</dt>
                <dd>{formatNumber(receipt.guestCount, locale)}</dd>
              </div>
            )}
          </dl>
        )}

        {unavailable && (
          <p role="status">
            Receipt details could not be loaded. Check My inquiries for your request before submitting again.
          </p>
        )}

        <div className="chk-receipt-actions">
          {kind === "venue" && id && !unavailable && (
            <Link className="btn btn-primary" href={inquiryHref(threadId)}>
              Open Chat <ArrowRight size={16} aria-hidden="true" />
            </Link>
          )}
          <Link className="btn btn-secondary" href="/my-inquiries">
            My inquiries
          </Link>
        </div>
      </section>
    </div>
  );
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
  const [copiedRef, setCopiedRef] = useState(false);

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

  const handleCopyRef = async () => {
    if (!booking?.id) return;
    try {
      await navigator.clipboard.writeText(booking.id);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      setCopiedRef(false);
    }
  };

  return (
    <div className="chk-page">
      <section className="chk-receipt-card">
        <div className="chk-receipt-icon is-success" aria-hidden="true">
          <Check size={28} />
        </div>
        <p className="eyebrow">{t("bookingSubmitted", locale)}</p>
        <h1>{t("bookingRequest", locale)}</h1>
        {booking?.id && (
          <div className="chk-ref-pill">
            <span>ID: {booking.id.slice(0, 8)}</span>
            <button
              type="button"
              className="chk-copy-btn"
              onClick={handleCopyRef}
              aria-label="Copy booking ID"
            >
              {copiedRef ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
              {copiedRef ? "Copied" : "Copy"}
            </button>
          </div>
        )}

        {booking && (
          <>
            <StatusBadge status={badgeStatus} locale={locale} />
            <dl className="chk-ledger chk-receipt-ledger">
              <div className="chk-ledger-row is-text">
                <dt>{t("venue", locale)}</dt>
                <dd>{booking.venue?.name || t("venue", locale)}</dd>
              </div>
              <div className="chk-ledger-row is-text">
                <dt>{t("date", locale)}</dt>
                <dd>{formatDate(booking.startTime.slice(0, 10), locale)}</dd>
              </div>
              <div className="chk-ledger-row">
                <dt>{t("guests", locale)}</dt>
                <dd>{formatNumber(booking.guestCount, locale)}</dd>
              </div>
            </dl>
            <p>{t("dateRule", locale)}</p>
            <div className="chk-receipt-actions">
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
          </>
        )}
      </section>
    </div>
  );
}
