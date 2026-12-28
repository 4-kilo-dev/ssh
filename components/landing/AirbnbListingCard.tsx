"use client";

import React from "react";
import { Heart, ShieldCheck, Sparkles } from "lucide-react";
import { Link } from "@/lib/nav";
import type { Vendor, Venue } from "@/lib/mock-data";
import { useDemo } from "@/lib/store";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { vendorImage, venueImage } from "@/lib/images";
import { venueTypeLabel } from "@/lib/venues";

type Props =
  | { mode: "venue"; venue: Venue }
  | { mode: "vendor"; vendor: Vendor };

export function AirbnbListingCard(props: Props) {
  const { locale, savedVenues, savedVendors, toggleSavedVenue, toggleSaved } = useDemo();

  if (props.mode === "venue") {
    const { venue } = props;
    const isSaved = (savedVenues ?? []).includes(venue.id);
    const imgSrc = venueImage(venue);
    const badgeLabel =
      venue.verified
        ? "Verified"
        : venue.featured || venue.boostStatus === "boosted"
        ? "Featured"
        : null;
    const isFeaturedOnly = !venue.verified && Boolean(badgeLabel);
    const metaParts = [
      venue.area || t("addisAbaba", locale),
      venue.capacity > 0 ? `${formatNumber(venue.capacity, locale)} ${t("guests", locale)}` : null,
    ].filter(Boolean);

    return (
      <article className="ab-card">
        <div className="ab-card-media">
          <Link
            href={`/venues/${venue.id}`}
            className="ab-card-image-link"
            aria-label={`${venue.name} — ${venue.area}`}
          >
            <img
              src={imgSrc}
              alt={`${venue.name} in ${venue.area}`}
              loading="lazy"
              className="ab-card-img"
            />
          </Link>
          {badgeLabel && (
            <span className="ab-card-badge">
              {isFeaturedOnly ? (
                <Sparkles size={11} aria-hidden="true" />
              ) : (
                <ShieldCheck size={11} aria-hidden="true" />
              )}
              <span>{badgeLabel}</span>
            </span>
          )}
          <button
            type="button"
            className={`ab-card-heart ${isSaved ? "is-saved" : ""}`}
            aria-pressed={isSaved}
            aria-label={`${isSaved ? "Remove saved venue" : "Save venue"} ${venue.name}`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleSavedVenue(venue.id);
            }}
          >
            <Heart size={18} fill={isSaved ? "currentColor" : "none"} aria-hidden="true" />
          </button>
        </div>

        <Link href={`/venues/${venue.id}`} className="ab-card-body">
          <h3 className="ab-card-title">{venue.name}</h3>
          <p className="ab-card-meta">
            {metaParts.length > 0 ? metaParts.join(" · ") : venueTypeLabel(venue.type, locale)}
          </p>
          <p className="ab-card-price">
            {venue.price > 0 ? (
              <>
                <strong>{formatETB(venue.price, locale)}</strong>{" "}
                <span>
                  {venue.priceUnit === "guest"
                    ? "/ guest"
                    : venue.priceUnit === "slot"
                      ? "/ slot"
                      : venue.priceUnit === "day"
                        ? "/ day"
                        : "/ event"}
                </span>
              </>
            ) : (
              <span>Price on request</span>
            )}
          </p>
          {venue.minPerGuestEtb && venue.priceUnit !== "guest" && (
            <p className="ab-card-meta">
              Catering from {formatETB(venue.minPerGuestEtb, locale)} / guest
              {venue.minPerGuestMinGuests ? ` · min ${venue.minPerGuestMinGuests}` : ""}
            </p>
          )}
        </Link>
      </article>
    );
  }

  const { vendor } = props;
  const isSaved = (savedVendors ?? []).includes(vendor.id);
  const imgSrc = vendor.media?.[0] || vendorImage(vendor.category);
  const badgeLabel = vendor.verified
    ? "Verified"
    : vendor.boostStatus === "boosted"
    ? "Featured"
    : null;
  const isFeaturedOnly = !vendor.verified && Boolean(badgeLabel);

  return (
    <article className="ab-card">
      <div className="ab-card-media">
        <Link
          href={`/vendors/${vendor.id}`}
          className="ab-card-image-link"
          aria-label={`${vendor.name} — ${vendor.category}`}
        >
          <img
            src={imgSrc}
            alt={`${vendor.name} — ${vendor.category}`}
            loading="lazy"
            className="ab-card-img"
            onError={(event) => {
              event.currentTarget.src = "/images/vendor-generic-1.svg";
            }}
          />
        </Link>
        {badgeLabel && (
          <span className="ab-card-badge">
            {isFeaturedOnly ? (
              <Sparkles size={11} aria-hidden="true" />
            ) : (
              <ShieldCheck size={11} aria-hidden="true" />
            )}
            <span>{badgeLabel}</span>
          </span>
        )}
        <button
          type="button"
          className={`ab-card-heart ${isSaved ? "is-saved" : ""}`}
          aria-pressed={isSaved}
          aria-label={`${isSaved ? "Remove saved vendor" : "Save vendor"} ${vendor.name}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleSaved(vendor.id);
          }}
        >
          <Heart size={18} fill={isSaved ? "currentColor" : "none"} aria-hidden="true" />
        </button>
      </div>

      <Link href={`/vendors/${vendor.id}`} className="ab-card-body">
        <h3 className="ab-card-title">{vendor.name}</h3>
        <p className="ab-card-meta">
          {vendor.category} · {vendor.area || t("addisAbaba", locale)}
        </p>
        <p className="ab-card-price">
          {vendor.startingPrice > 0 ? (
            <>
              <strong>{formatETB(vendor.startingPrice, locale)}</strong>{" "}
              <span>{t("startingAt", locale).toLowerCase()}</span>
            </>
          ) : (
            <span>Price on request</span>
          )}
        </p>
      </Link>
    </article>
  );
}
