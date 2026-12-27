"use client";

import React, { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Link } from "@/lib/nav";
import {
  ArrowRight,
  Grid2X2,
  Heart,
  List,
  MapPin,
  Search,
  SlidersHorizontal,
  Star,
  Users,
  X,
} from "lucide-react";
import type { Venue } from "@/lib/mock-data";
import { useDemo } from "@/lib/store";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { ListState } from "@/components/StatePatterns";
import { VenueListSkeleton } from "@/components/LoadingSkeleton";
import { amenityLabel, venueTypeLabel } from "@/lib/venues";
import { searchParamsToFilters, useVenueFiltersV2, type SortKey } from "@/lib/venue-filters-v2";
import { tv2, type V2CopyKey } from "@/lib/venue-filters-v2-copy";
import { VenueFiltersV2 } from "@/components/venues-v2/VenueFiltersV2";
import { venueImage } from "@/lib/images";
import "../venues-v2/venues-v2.css";
import { PageHeading, useDemoLoading } from "./shared";

export function VenueCard({ venue }: { venue: Venue }) {
  const { locale, savedVenues, toggleSavedVenue } = useDemo();
  const isSaved = (savedVenues ?? []).includes(venue.id);
  const rating = typeof venue.rating === "number" && Number.isFinite(venue.rating) ? venue.rating : null;

  return (
    <article className="venue-card card">
      <div className="venue-image-wrap-rel">
        <Link
          href={`/venues/${venue.id}`}
          className="venue-image-link"
          aria-label={`${t("viewDetails", locale)}: ${venue.name}`}
        >
          <img
            className="venue-image"
            src={venueImage(venue)}
            alt={`${venue.area} event venue`}
            loading="lazy"
          />
          <span className="photo-chip">
            <MapPin size={13} aria-hidden="true" />
            {venue.area}
          </span>
          {venue.verified && (
            <span className="card-toprated">
              <Star size={12} fill="currentColor" aria-hidden="true" />
              Verified
            </span>
          )}
        </Link>
        <button
          type="button"
          className="card-save-btn"
          aria-pressed={isSaved}
          aria-label={`${isSaved ? "Remove saved venue" : "Save venue"} ${venue.name}`}
          onClick={() => toggleSavedVenue(venue.id)}
        >
          <Heart size={17} fill={isSaved ? "currentColor" : "none"} aria-hidden="true" />
        </button>
      </div>
      <div className="venue-card-body">
        <div className="card-title-row">
          <div>
            <p className="eyebrow">{venueTypeLabel(venue.type, locale)}</p>
            <h2>
              <Link href={`/venues/${venue.id}`}>{venue.name}</Link>
            </h2>
          </div>
        </div>
        {rating !== null && (
          <div className="venue-card-rating">
            <Star size={16} fill="currentColor" aria-hidden="true" />
            <strong>{rating.toFixed(1)}</strong>
            <span>· {venue.area}</span>
          </div>
        )}
        <p className="muted line-clamp-3">{venue.description}</p>
        {(Number.isFinite(venue.capacity) && venue.capacity > 0) || (Number.isFinite(venue.price) && venue.price > 0) ? (
          <div className="venue-facts">
            {Number.isFinite(venue.capacity) && venue.capacity > 0 && (
              <span>
                <Users size={15} aria-hidden="true" />
                {formatNumber(venue.capacity, locale)} {t("guests", locale)}
              </span>
            )}
            {Number.isFinite(venue.price) && venue.price > 0 && (
              <span>
                {t("startingAt", locale)} <strong>{formatETB(venue.price, locale)}</strong>
              </span>
            )}
          </div>
        ) : null}
        {venue.amenities.filter((amenity) => amenity.trim()).length > 0 && (
          <div className="tag-list">
            {venue.amenities
              .filter((amenity) => amenity.trim())
              .slice(0, 3)
              .map((amenity) => (
                <span className="tag" key={amenity}>
                  {amenityLabel(amenity, locale)}
                </span>
              ))}
          </div>
        )}
        <Link className="btn btn-primary full-width venue-card-cta" href={`/venues/${venue.id}`}>
          {t("viewDetails", locale)} <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

export function VenueBrowser() {
  const { locale, venues, bookings } = useDemo();
  const searchParams = useSearchParams();
  const loading = useDemoLoading();
  const [view, setView] = useState<"grid" | "list">("grid");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const initialFromUrl = useMemo(
    () => searchParamsToFilters(searchParams),
    // Initialize from URL query parameters once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const controller = useVenueFiltersV2(
    venues,
    bookings,
    initialFromUrl.filters,
    initialFromUrl.sort
  );
  const { results, activeCount, clear, sort, setSort } = controller;

  const filterContent = (idPrefix: string, withClear = true) => (
    <>
      <h2>
        <Search size={18} aria-hidden="true" />
        {t("filters", locale)}
      </h2>
      <VenueFiltersV2 locale={locale} controller={controller} idPrefix={idPrefix} />
      {withClear && (
        <button className="btn btn-secondary full-width" type="button" onClick={clear}>
          <X size={15} aria-hidden="true" />
          {t("clearFilters", locale)}
        </button>
      )}
    </>
  );

  return (
    <div className="page-stack">
      <div className="venue-discovery-intro">
        <div className="breadcrumbs">
          <Link href="/">{t("home", locale)}</Link>
          <span aria-hidden="true">/</span>
          <span>{t("venues", locale)}</span>
        </div>
        <form className="venue-discovery-search" role="search" onSubmit={(event) => event.preventDefault()}>
          <Search size={20} aria-hidden="true" />
          <label className="sr-only" htmlFor="venue-discovery-search">
            {t("search", locale)}
          </label>
          <input
            id="venue-discovery-search"
            className="field"
            value={controller.filters.query}
            onChange={(event) => controller.update("query", event.target.value)}
            placeholder={t("searchPlaceholder", locale)}
          />
        </form>
        <PageHeading title={t("latestVenues", locale)} description={t("homeDescription", locale)} />
      </div>
      <div className="discovery-layout">
        <aside className="filter-panel card" aria-label={t("ariaFilters", locale)}>
          {filterContent("venue")}
        </aside>
        <div className="mobile-filter-bar">
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={mobileFiltersOpen}
          >
            <SlidersHorizontal size={17} aria-hidden="true" />
            {t("filters", locale)}
            {activeCount > 0 ? ` (${formatNumber(activeCount, locale)})` : ""}
          </button>
          <span className="small-note">
            {loading ? t("listLoading", locale) : <>{formatNumber(results.length, locale)} {t("venues", locale)}</>}
          </span>
        </div>
        <section className="results-section" aria-labelledby="venue-results-title">
          <div className="results-toolbar">
            <div>
              <p className="eyebrow">{t("results", locale)}</p>
              <h2 id="venue-results-title">
                {loading ? t("listLoading", locale) : <>{formatNumber(results.length, locale)} <span className="muted">{t("venues", locale)}</span></>}
              </h2>
            </div>
            <div className="v2-toolbar-controls">
              <div className="v2-sort">
                <label htmlFor="venue-sort">{tv2("fSort", locale)}</label>
                <select
                  id="venue-sort"
                  className="field"
                  value={sort}
                  onChange={(event) => setSort(event.target.value as SortKey)}
                >
                  {(["recommended", "priceLow", "priceHigh", "capacityHigh", "capacityLow"] as SortKey[]).map(
                    (key) => (
                      <option key={key} value={key}>
                        {tv2(`sort.${key}` as V2CopyKey, locale)}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div className="view-toggle" role="group" aria-label={t("listView", locale)}>
                <button
                  type="button"
                  aria-pressed={view === "grid"}
                  aria-label={t("gridView", locale)}
                  onClick={() => setView("grid")}
                >
                  <Grid2X2 size={17} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-pressed={view === "list"}
                  aria-label={t("listView", locale)}
                  onClick={() => setView("list")}
                >
                  <List size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
          <ListState
            locale={locale}
            items={results.length}
            loading={loading}
            noResults={activeCount > 0}
            emptyKey="emptyVenues"
            loadingContent={<VenueListSkeleton label={t("listLoading", locale)} />}
          >
            <div className={view === "grid" ? "venue-grid" : "venue-list"}>
              {results.map((venue, index) => (
                <VenueCard key={`${venue.id}-${index}`} venue={venue} />
              ))}
            </div>
          </ListState>
        </section>
      </div>
      {mobileFiltersOpen && (
        <div className="mobile-filter-drawer" role="dialog" aria-modal="true" aria-label={t("filters", locale)}>
          <button
            className="mobile-filter-backdrop"
            type="button"
            aria-label={t("cancel", locale)}
            onClick={() => setMobileFiltersOpen(false)}
          />
          <section className="mobile-filter-sheet">
            <span className="mobile-filter-sheet-handle" aria-hidden="true" />
            <header className="mobile-filter-sheet-head">
              <h2>{t("filters", locale)}</h2>
              <button
                className="icon-link"
                type="button"
                aria-label={t("cancel", locale)}
                onClick={() => setMobileFiltersOpen(false)}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </header>
            <div className="mobile-filter-sheet-body">{filterContent("venue-mobile", false)}</div>
            <footer className="mobile-filter-sheet-foot">
              <button className="btn btn-secondary" type="button" onClick={clear}>
                <X size={15} aria-hidden="true" />
                {t("clearFilters", locale)}
              </button>
              <button className="btn btn-primary" type="button" onClick={() => setMobileFiltersOpen(false)}>
                {t("applyFilters", locale)} · {formatNumber(results.length, locale)}
              </button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}
