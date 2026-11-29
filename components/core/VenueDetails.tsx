"use client";

import React, { useState } from "react";
import { Link, useRouter } from "@/lib/nav";
import { ArrowRight, CalendarDays, MapPin, ShieldAlert, Users } from "lucide-react";
import { useDemo } from "@/lib/store";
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

export function VenueDetails({
  venueId,
  calendar,
}: {
  venueId: string;
  calendar?: (props: VenueCalendarSlotProps) => React.ReactNode;
}) {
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
      : [
          {
            name: "Standard Hall Reservation",
            price: venue.price || 0,
            description: "Full hall hire and event access",
            pricingModel: "flat" as const,
          },
        ];

  const heldDates = bookings
    .filter((b) => b.venueId === venue.id && (b.status === "Reserved" || b.status === "Confirmed"))
    .map((b) => b.eventDate);
  const depositPaid = bookings.some(
    (b) =>
      b.venueId === venue.id &&
      b.customer === customerName &&
      (b.status === "Reserved" || b.status === "Confirmed" || b.status === "Completed")
  );
  const canRevealContact = !contactVenueAfterDeposit || depositPaid;

  return (
    <div className="page-stack">
      <div className="breadcrumbs">
        <Link href="/venues">{t("venues", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{venue.name}</span>
      </div>
      <div className="detail-hero">
        <img src={venueImage(venue)} alt={`${venue.area} venue`} />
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
                {formatNumber(venue.capacity, locale)} {t("capacity", locale)}
              </span>
              <span>★ {venue.rating.toFixed(1)} / 5</span>
              <span>
                {venue.price > 0
                  ? `${t("startingAt", locale)} ${formatETB(venue.price, locale)}`
                  : "Price on request"}
              </span>
            </div>
          </section>
          <section className="card">
            <h2>{t("amenities", locale)}</h2>
            <div className="tag-list">
              {venue.amenities.map((value) => (
                <span className="tag" key={value}>
                  {amenityLabel(value, locale)}
                </span>
              ))}
            </div>
          </section>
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
            <h2>{t("mapPlaceholder", locale)}</h2>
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
            <p>{t("maskedContact", locale)}</p>
          </section>
          <section className="card">
            <h2>{t("gallery", locale)}</h2>
            {venue.photos?.length ? (
              <div className="vendor-gallery">
                {venue.photos.map((photo, index) => (
                  <img
                    key={`${photo}-${index}`}
                    src={photo}
                    alt={`${venue.name} gallery ${index + 1}`}
                    loading="lazy"
                  />
                ))}
              </div>
            ) : (
              <p className="muted">{t("sampleGalleryNote", locale)}</p>
            )}
            {venue.videos?.length ? (
              <ul>
                {venue.videos.map((video, index) => (
                  <li key={`${video}-${index}`}>
                    <a href={video} target="_blank" rel="noreferrer">
                      {t("videoLink", locale)} {formatNumber(index + 1, locale)}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
          <section className="card">
            <h2>{t("contactInfo", locale)}</h2>
            <p>{canRevealContact ? venue.contact || t("sampleVenueContact", locale) : t("contactHiddenVenue", locale)}</p>
          </section>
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
              <p className="muted">{formatMonthYear(monthStart, locale)}</p>
              <div className="date-grid" role="group" aria-label={t("availability", locale)}>
                {Array.from({ length: monthDays }, (_, i) => {
                  const day = i + 1;
                  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
                    day
                  ).padStart(2, "0")}`;
                  const held = heldDates.includes(date);
                  return (
                    <button
                      key={date}
                      type="button"
                      className={`date-cell ${held ? "is-held" : ""}`}
                      disabled={held || date < today.toISOString().slice(0, 10)}
                      aria-label={`${formatDate(date, locale)}${held ? ` — ${t("reserved", locale)}` : ""}`}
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
                {t("dateOpen", locale)} <span className="legend-dot held" />
                {t("reserved", locale)}
              </p>
            </>
          )}
          <p className="muted">{t("dateRule", locale)}</p>
          {selectedDate && (
            <button
              type="button"
              className="btn btn-primary full-width"
              onClick={() => router.push(`/bookings/new?venue=${venue.id}&date=${selectedDate}`)}
            >
              {t("requestBooking", locale)} · {formatDate(selectedDate, locale)}
            </button>
          )}
          <p className="small-note">
            <ShieldAlert size={14} aria-hidden="true" />
            {t("demoNotice", locale)}
          </p>
        </aside>
      </div>
    </div>
  );
}
