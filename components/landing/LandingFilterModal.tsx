"use client";

import { todayInAddis } from "@/components/manager/manager-dates";
import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { ShieldCheck, X } from "lucide-react";
import {
  AMENITY_TAGS,
  GUEST_BUCKETS,
  SETTINGS,
  type SortKey,
  type VenueFiltersV2State,
} from "@/lib/venue-filters-v2";
import { formatNumber } from "@/lib/format";
import type { Locale } from "@/lib/i18n";

const VENUE_TYPE_OPTIONS = [
  "Wedding hall",
  "Hotel ballroom",
  "Garden venue",
  "Conference space",
];

const SETTING_LABELS: Record<string, string> = {
  indoor: "Indoor",
  "covered-outdoor": "Covered outdoor",
  "uncovered-outdoor": "Uncovered outdoor",
};

const AMENITY_LABELS: Record<string, string> = {
  catering: "Catering",
  bar: "Bar & Lounge",
  cleanup: "Cleanup",
  planner: "Event Planner",
  rentals: "Tables / Stage / AV",
  "get-ready-rooms": "Changing / Bridal Room",
  "outside-vendors-allowed": "Outside Vendors Allowed",
  wifi: "Wi-Fi",
  parking: "Parking",
  "backup-generator": "Backup Generator",
};

const PRICE_PRESETS: { label: string; min: string; max: string }[] = [
  { label: "Under 100k", min: "", max: "100000" },
  { label: "100k – 250k", min: "100000", max: "250000" },
  { label: "250k+", min: "250000", max: "" },
];

export interface VendorFilterState {
  categories: string[];
  area: string;
  minPrice: string;
  maxPrice: string;
  verifiedOnly: boolean;
  sort: "recommended" | "priceLow" | "priceHigh" | "name";
}

interface LandingFilterModalProps {
  open: boolean;
  isVendorMode: boolean;
  locale: Locale;
  resultCount: number;
  venueAreas: string[];
  venueTypes: string[];
  filters: VenueFiltersV2State;
  sort: SortKey;
  vendorCategories: string[];
  vendorAreas: string[];
  vendorFilters: VendorFilterState;
  onClose: () => void;
  onUpdateVenueFilter: <K extends keyof VenueFiltersV2State>(
    key: K,
    value: VenueFiltersV2State[K]
  ) => void;
  onToggleVenueList: (
    key: "types" | "buckets" | "settings" | "amenities",
    value: string
  ) => void;
  onSortChange: (sort: SortKey) => void;
  onClearVenueFilters: () => void;
  onUpdateVendorFilters: (patch: Partial<VendorFilterState>) => void;
  onToggleVendorCategory: (cat: string) => void;
  onClearVendorFilters: () => void;
}

export function LandingFilterModal({
  open,
  isVendorMode,
  locale,
  resultCount,
  venueAreas,
  venueTypes,
  filters,
  sort,
  vendorCategories,
  vendorAreas,
  vendorFilters,
  onClose,
  onUpdateVenueFilter,
  onToggleVenueList,
  onSortChange,
  onClearVenueFilters,
  onUpdateVendorFilters,
  onToggleVendorCategory,
  onClearVendorFilters,
}: LandingFilterModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const allTypes = Array.from(new Set([...VENUE_TYPE_OPTIONS, ...venueTypes]));

  return createPortal(
    <div
      className="ab-modal-root ab-portal-surface"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ab-filter-modal-title"
    >
      <button
        type="button"
        className="ab-modal-backdrop"
        aria-hidden="true"
        tabIndex={-1}
        onClick={onClose}
      />

      <div className="ab-modal-sheet">
        <header className="ab-modal-header">
          <button
            type="button"
            className="ab-modal-close"
            aria-label="Close filters"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
          <h2 id="ab-filter-modal-title">
            {isVendorMode ? "Vendor Filters" : "Filters"}
          </h2>
          <span className="ab-modal-spacer" aria-hidden="true" />
        </header>

        <div className="ab-modal-body">
          {isVendorMode ? (
            <>
              <section className="ab-filter-section">
                <h3>Service Category</h3>
                <div className="ab-chip-group">
                  {vendorCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`ab-chip ${
                        vendorFilters.categories.includes(cat) ? "is-selected" : ""
                      }`}
                      onClick={() => onToggleVendorCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </section>

              <section className="ab-filter-section">
                <h3>Area in Addis Ababa</h3>
                <div className="ab-chip-group">
                  <button
                    type="button"
                    className={`ab-chip ${!vendorFilters.area ? "is-selected" : ""}`}
                    onClick={() => onUpdateVendorFilters({ area: "" })}
                  >
                    All areas
                  </button>
                  {vendorAreas.map((a) => (
                    <button
                      key={a}
                      type="button"
                      className={`ab-chip ${vendorFilters.area === a ? "is-selected" : ""}`}
                      onClick={() =>
                        onUpdateVendorFilters({ area: vendorFilters.area === a ? "" : a })
                      }
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </section>

              <section className="ab-filter-section">
                <h3>Starting Price (ETB)</h3>
                <div className="ab-range-inputs">
                  <label>
                    <span>Minimum</span>
                    <input
                      type="number"
                      min={0}
                      placeholder="0"
                      value={vendorFilters.minPrice}
                      onChange={(e) => onUpdateVendorFilters({ minPrice: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>Maximum</span>
                    <input
                      type="number"
                      min={0}
                      placeholder="Any"
                      value={vendorFilters.maxPrice}
                      onChange={(e) => onUpdateVendorFilters({ maxPrice: e.target.value })}
                    />
                  </label>
                </div>
              </section>

              <section className="ab-filter-section">
                <h3>Trust &amp; Sorting</h3>
                <label className="ab-toggle-row">
                  <span>
                    <ShieldCheck size={16} aria-hidden="true" />
                    Verified vendors only
                  </span>
                  <input
                    type="checkbox"
                    checked={vendorFilters.verifiedOnly}
                    onChange={(e) =>
                      onUpdateVendorFilters({ verifiedOnly: e.target.checked })
                    }
                  />
                </label>
                <div className="ab-sort-row">
                  <label htmlFor="ab-vendor-modal-sort">Sort by</label>
                  <select
                    id="ab-vendor-modal-sort"
                    value={vendorFilters.sort}
                    onChange={(e) =>
                      onUpdateVendorFilters({
                        sort: e.target.value as VendorFilterState["sort"],
                      })
                    }
                  >
                    <option value="recommended">Recommended</option>
                    <option value="priceLow">Price: Low to High</option>
                    <option value="priceHigh">Price: High to Low</option>
                    <option value="name">Name (A–Z)</option>
                  </select>
                </div>
              </section>
            </>
          ) : (
            <>
              <section className="ab-filter-section">
                <h3>Area / Neighborhood</h3>
                <div className="ab-chip-group">
                  <button
                    type="button"
                    className={`ab-chip ${!filters.area ? "is-selected" : ""}`}
                    onClick={() => onUpdateVenueFilter("area", "")}
                  >
                    All Addis Ababa
                  </button>
                  {venueAreas.map((a) => (
                    <button
                      key={a}
                      type="button"
                      className={`ab-chip ${filters.area === a ? "is-selected" : ""}`}
                      onClick={() =>
                        onUpdateVenueFilter("area", filters.area === a ? "" : a)
                      }
                    >
                      {a}
                    </button>
                  ))}
                </div>
                {filters.area && (
                  <label className="ab-toggle-row is-compact">
                    <span>Include nearby areas</span>
                    <input
                      type="checkbox"
                      checked={filters.nearby}
                      onChange={(e) => onUpdateVenueFilter("nearby", e.target.checked)}
                    />
                  </label>
                )}
              </section>

              <section className="ab-filter-section">
                <h3>Event Dates</h3>
                <div className="ab-range-inputs">
                  <label>
                    <span>From</span>
                    <input
                      type="date"
                      min={todayInAddis()}
                      value={filters.dateFrom}
                      onChange={(e) => onUpdateVenueFilter("dateFrom", e.target.value)}
                    />
                  </label>
                  <label>
                    <span>To (optional)</span>
                    <input
                      type="date"
                      min={filters.dateFrom || todayInAddis()}
                      value={filters.dateTo}
                      onChange={(e) => onUpdateVenueFilter("dateTo", e.target.value)}
                    />
                  </label>
                </div>
              </section>

              <section className="ab-filter-section">
                <h3>Venue Type</h3>
                <div className="ab-chip-group">
                  {allTypes.map((type) => (
                    <button
                      key={type}
                      type="button"
                      className={`ab-chip ${filters.types.includes(type) ? "is-selected" : ""}`}
                      onClick={() => onToggleVenueList("types", type)}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </section>

              <section className="ab-filter-section">
                <h3>Hall / event budget (ETB)</h3>
                <p style={{ margin: "-4px 0 8px", fontSize: "12.5px", color: "var(--muted)" }}>
                  Filters by hall hire or flat event starting rate (not per-guest catering).
                </p>
                <div className="ab-chip-group">
                  {PRICE_PRESETS.map((preset) => {
                    const active =
                      filters.minimum === preset.min && filters.maximum === preset.max;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        className={`ab-chip ${active ? "is-selected" : ""}`}
                        onClick={() => {
                          if (active) {
                            onUpdateVenueFilter("minimum", "");
                            onUpdateVenueFilter("maximum", "");
                          } else {
                            onUpdateVenueFilter("minimum", preset.min);
                            onUpdateVenueFilter("maximum", preset.max);
                          }
                        }}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <div className="ab-range-inputs">
                  <label>
                    <span>Minimum (ETB)</span>
                    <input
                      type="number"
                      min={0}
                      placeholder="0"
                      value={filters.minimum}
                      onChange={(e) => onUpdateVenueFilter("minimum", e.target.value)}
                    />
                  </label>
                  <label>
                    <span>Maximum (ETB)</span>
                    <input
                      type="number"
                      min={0}
                      placeholder="Any"
                      value={filters.maximum}
                      onChange={(e) => onUpdateVenueFilter("maximum", e.target.value)}
                    />
                  </label>
                </div>
                {filters.minimum.trim() !== "" &&
                  filters.maximum.trim() !== "" &&
                  Number(filters.minimum) > Number(filters.maximum) && (
                    <p className="field-error-text" role="alert">
                      Minimum budget cannot be greater than maximum budget — adjust the range.
                    </p>
                  )}
              </section>

              <section className="ab-filter-section">
                <h3>Guest Capacity</h3>
                <div className="ab-chip-group">
                  {GUEST_BUCKETS.map((bucket) => (
                    <button
                      key={bucket.key}
                      type="button"
                      className={`ab-chip ${
                        filters.buckets.includes(bucket.key) ? "is-selected" : ""
                      }`}
                      onClick={() => onToggleVenueList("buckets", bucket.key)}
                    >
                      {bucket.key}
                    </button>
                  ))}
                </div>
                <div className="ab-range-inputs is-single">
                  <label>
                    <span>Minimum exact guests</span>
                    <input
                      type="number"
                      min={0}
                      step={50}
                      placeholder="e.g. 350"
                      value={filters.minGuests}
                      onChange={(e) => onUpdateVenueFilter("minGuests", e.target.value)}
                    />
                  </label>
                </div>
              </section>

              <section className="ab-filter-section">
                <h3>Setting</h3>
                <div className="ab-chip-group">
                  {SETTINGS.map((setting) => (
                    <button
                      key={setting}
                      type="button"
                      className={`ab-chip ${
                        filters.settings.includes(setting) ? "is-selected" : ""
                      }`}
                      onClick={() => onToggleVenueList("settings", setting)}
                    >
                      {SETTING_LABELS[setting] ?? setting}
                    </button>
                  ))}
                </div>
              </section>

              <section className="ab-filter-section">
                <h3>Amenities</h3>
                <div className="ab-chip-group">
                  {AMENITY_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`ab-chip ${
                        filters.amenities.includes(tag) ? "is-selected" : ""
                      }`}
                      onClick={() => onToggleVenueList("amenities", tag)}
                    >
                      {AMENITY_LABELS[tag] ?? tag}
                    </button>
                  ))}
                </div>
              </section>

              <section className="ab-filter-section">
                <h3>Trust &amp; Sorting</h3>
                <label className="ab-toggle-row">
                  <span>
                    <ShieldCheck size={16} aria-hidden="true" />
                    Verified venues only
                  </span>
                  <input
                    type="checkbox"
                    checked={filters.verifiedOnly}
                    onChange={(e) => onUpdateVenueFilter("verifiedOnly", e.target.checked)}
                  />
                </label>
                <label className="ab-toggle-row">
                  <span>Responds within 24 hours</span>
                  <input
                    type="checkbox"
                    checked={filters.responds}
                    onChange={(e) => onUpdateVenueFilter("responds", e.target.checked)}
                  />
                </label>
                <div className="ab-sort-row">
                  <label htmlFor="ab-venue-modal-sort">Sort by</label>
                  <select
                    id="ab-venue-modal-sort"
                    value={sort}
                    onChange={(e) => onSortChange(e.target.value as SortKey)}
                  >
                    <option value="recommended">Recommended</option>
                    <option value="priceLow">Price: Low to High</option>
                    <option value="priceHigh">Price: High to Low</option>
                    <option value="capacityHigh">Capacity: High to Low</option>
                    <option value="capacityLow">Capacity: Low to High</option>
                    <option value="name">Name (A–Z)</option>
                  </select>
                </div>
              </section>
            </>
          )}
        </div>

        <footer className="ab-modal-footer">
          <button
            type="button"
            className="ab-btn-ghost"
            onClick={isVendorMode ? onClearVendorFilters : onClearVenueFilters}
          >
            Clear all
          </button>
          <button type="button" className="ab-btn-primary" onClick={onClose}>
            Show {formatNumber(resultCount, locale)}{" "}
            {isVendorMode ? (resultCount === 1 ? "vendor" : "vendors") : resultCount === 1 ? "venue" : "venues"}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}
