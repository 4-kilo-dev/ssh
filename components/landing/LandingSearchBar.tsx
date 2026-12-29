"use client";

import { todayInAddis } from "@/components/manager/manager-dates";
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MapPin, Search, SlidersHorizontal, X } from "lucide-react";

const GUEST_QUICK_OPTIONS = [100, 250, 500, 1000];

function formatShortDate(iso: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

interface LandingSearchBarProps {
  isVendorMode: boolean;
  query: string;
  area: string;
  dateFrom: string;
  dateTo: string;
  minGuests: string;
  vendorCategory: string;
  areas: string[];
  vendorCategories: string[];
  onQueryChange: (value: string) => void;
  onAreaChange: (value: string) => void;
  onDateFromChange: (value: string) => void;
  onDateToChange: (value: string) => void;
  onMinGuestsChange: (value: string) => void;
  onVendorCategoryChange: (value: string) => void;
  activeFilterCount?: number;
  onOpenFilters?: () => void;
  onClearAll?: () => void;
  onSubmit: () => void;
}

export function LandingSearchBar({
  isVendorMode,
  query,
  area,
  dateFrom,
  dateTo,
  minGuests,
  vendorCategory,
  areas,
  vendorCategories,
  onQueryChange,
  onAreaChange,
  onDateFromChange,
  onDateToChange,
  onMinGuestsChange,
  onVendorCategoryChange,
  activeFilterCount = 0,
  onOpenFilters,
  onClearAll,
  onSubmit,
}: LandingSearchBarProps) {
  const [openMenu, setOpenMenu] = useState<"where" | "when" | "guests" | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [activeAccordion, setActiveAccordion] = useState<"where" | "when" | "guests">("where");
  const rootRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!mobileSheetOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileSheetOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileSheetOpen]);

  const filteredAreas = areas.filter((item) =>
    !query.trim() ? true : item.toLowerCase().includes(query.trim().toLowerCase())
  );

  const whenLabel =
    dateFrom && dateTo
      ? `${formatShortDate(dateFrom)} – ${formatShortDate(dateTo)}`
      : dateFrom
      ? `From ${formatShortDate(dateFrom)}`
      : dateTo
      ? `Until ${formatShortDate(dateTo)}`
      : "Add dates";

  const mobilePrimaryLabel =
    query.trim() || area || (isVendorMode ? "Search vendors" : "Start your search");
  const mobileMetaParts = [
    !isVendorMode && whenLabel !== "Add dates" ? whenLabel : null,
    isVendorMode
      ? vendorCategory || null
      : minGuests
      ? `${Number(minGuests).toLocaleString()}+ guests`
      : null,
  ].filter(Boolean);

  const handleMobileClear = () => {
    onQueryChange("");
    onAreaChange("");
    onDateFromChange("");
    onDateToChange("");
    if (isVendorMode) {
      onVendorCategoryChange("");
    } else {
      onMinGuestsChange("");
    }
    onClearAll?.();
  };

  const handleMobileSubmit = () => {
    setMobileSheetOpen(false);
    onSubmit();
  };

  return (
    <>
      <div className="ab-mobile-search-row">
        <button
          type="button"
          className="ab-mobile-search-pill"
          aria-haspopup="dialog"
          onClick={() => {
            setActiveAccordion("where");
            setMobileSheetOpen(true);
          }}
        >
          <Search size={17} strokeWidth={2.2} aria-hidden="true" />
          <span className="ab-mobile-search-copy">
            <strong>{mobilePrimaryLabel}</strong>
            {mobileMetaParts.length > 0 && (
              <small>{mobileMetaParts.join(" · ")}</small>
            )}
          </span>
        </button>

        {onOpenFilters && (
          <button
            type="button"
            className={`ab-mobile-filter-icon-btn ${activeFilterCount > 0 ? "has-active" : ""}`}
            aria-label="Filters"
            aria-haspopup="dialog"
            onClick={onOpenFilters}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            {activeFilterCount > 0 && (
              <span
                className="ab-filters-count"
                aria-label={`${activeFilterCount} active filters`}
              >
                {activeFilterCount}
              </span>
            )}
          </button>
        )}
      </div>

      <form
      ref={rootRef}
      className="ab-search-pill"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        setOpenMenu(null);
        onSubmit();
      }}
    >
      {/* Where */}
      <div className={`ab-search-segment is-where ${openMenu === "where" ? "is-focused" : ""}`}>
        <label htmlFor="ab-search-where">Where</label>
        <input
          id="ab-search-where"
          type="text"
          value={query || area}
          placeholder="Search area or venue name"
          autoComplete="off"
          onFocus={() => setOpenMenu("where")}
          onChange={(e) => {
            onQueryChange(e.target.value);
            if (area) onAreaChange("");
          }}
        />
        {openMenu === "where" && (
          <div className="ab-search-popover" role="listbox" aria-label="Popular areas">
            <button
              type="button"
              className={`ab-popover-option ${!area && !query ? "is-selected" : ""}`}
              onClick={() => {
                onAreaChange("");
                onQueryChange("");
                setOpenMenu(null);
              }}
            >
              <span className="ab-popover-icon">
                <MapPin size={14} aria-hidden="true" />
              </span>
              <span>All Addis Ababa</span>
            </button>
            {filteredAreas.slice(0, 8).map((item) => (
              <button
                key={item}
                type="button"
                className={`ab-popover-option ${area === item ? "is-selected" : ""}`}
                onClick={() => {
                  onAreaChange(item);
                  onQueryChange("");
                  setOpenMenu(null);
                }}
              >
                <span className="ab-popover-icon">
                  <MapPin size={14} aria-hidden="true" />
                </span>
                <span>{item}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <span className="ab-search-divider" aria-hidden="true" />

      {/* When (date interval) */}
      <div className={`ab-search-segment is-when ${openMenu === "when" ? "is-focused" : ""}`}>
        <span className="ab-segment-label" id="ab-search-when-label">
          When
        </span>
        <button
          type="button"
          className={`ab-when-trigger ${!dateFrom && !dateTo ? "is-empty" : ""}`}
          aria-labelledby="ab-search-when-label"
          aria-expanded={openMenu === "when"}
          aria-haspopup="dialog"
          onClick={() => setOpenMenu((cur) => (cur === "when" ? null : "when"))}
        >
          {whenLabel}
        </button>

        {openMenu === "when" && (
          <div
            className="ab-search-popover ab-search-popover-when"
            role="dialog"
            aria-label="Choose event date interval"
          >
            <span className="ab-popover-heading">Event dates</span>
            <div className="ab-date-range-grid">
              <label className="ab-date-field">
                <span>Start date</span>
                <input
                  type="date"
                  min={todayInAddis()}
                  value={dateFrom}
                  onChange={(e) => {
                    const nextFrom = e.target.value;
                    onDateFromChange(nextFrom);
                    if (nextFrom && dateTo && dateTo < nextFrom) {
                      onDateToChange(nextFrom);
                    }
                  }}
                />
              </label>
              <label className="ab-date-field">
                <span>End date</span>
                <input
                  type="date"
                  min={dateFrom || undefined}
                  value={dateTo}
                  onChange={(e) => onDateToChange(e.target.value)}
                />
              </label>
            </div>
            <div className="ab-popover-footer">
              <button
                type="button"
                className="ab-clear-chips-btn"
                onClick={() => {
                  onDateFromChange("");
                  onDateToChange("");
                }}
              >
                Clear dates
              </button>
              <button
                type="button"
                className="ab-btn-primary ab-popover-done"
                onClick={() => setOpenMenu(null)}
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>

      <span className="ab-search-divider" aria-hidden="true" />

      {/* Guests (or Category in Vendor mode) */}
      {isVendorMode ? (
        <div className="ab-search-segment is-guests">
          <label htmlFor="ab-search-vendor-cat">Service</label>
          <select
            id="ab-search-vendor-cat"
            value={vendorCategory}
            onChange={(e) => onVendorCategoryChange(e.target.value)}
          >
            <option value="">All categories</option>
            {vendorCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className={`ab-search-segment is-guests ${openMenu === "guests" ? "is-focused" : ""}`}>
          <label htmlFor="ab-search-guests">Guests</label>
          <input
            id="ab-search-guests"
            type="number"
            min={0}
            step={50}
            placeholder="Add guests"
            value={minGuests}
            onFocus={() => setOpenMenu("guests")}
            onChange={(e) => onMinGuestsChange(e.target.value)}
          />
          {openMenu === "guests" && (
            <div className="ab-search-popover ab-search-popover-guests" aria-label="Quick guest counts">
              <span className="ab-popover-heading">Quick capacity</span>
              <div className="ab-popover-chips">
                <button
                  type="button"
                  className={`ab-chip ${!minGuests ? "is-selected" : ""}`}
                  onClick={() => {
                    onMinGuestsChange("");
                    setOpenMenu(null);
                  }}
                >
                  Any
                </button>
                {GUEST_QUICK_OPTIONS.map((count) => (
                  <button
                    key={count}
                    type="button"
                    className={`ab-chip ${minGuests === String(count) ? "is-selected" : ""}`}
                    onClick={() => {
                      onMinGuestsChange(String(count));
                      setOpenMenu(null);
                    }}
                  >
                    {count.toLocaleString()}+
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <button type="submit" className="ab-search-submit" aria-label="Search">
        <Search size={18} strokeWidth={2.4} aria-hidden="true" />
      </button>
    </form>

      {mobileSheetOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="ab-search-modal-root ab-portal-surface"
            role="dialog"
            aria-modal="true"
            aria-label="Search"
          >
            <header className="ab-search-modal-header">
              <h2>{isVendorMode ? "Search vendors" : "Search venues"}</h2>
              <button
                type="button"
                className="ab-search-modal-close"
                aria-label="Close search"
                onClick={() => setMobileSheetOpen(false)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </header>

            <div className="ab-search-modal-body">
              {/* Where */}
              <section
                className={`ab-search-card ${activeAccordion === "where" ? "is-expanded" : ""}`}
              >
                {activeAccordion === "where" ? (
                  <>
                    <h3>Where?</h3>
                    <div className="ab-search-card-field">
                      <Search size={16} aria-hidden="true" />
                      <label className="sr-only" htmlFor="ab-mobile-search-where">
                        Where
                      </label>
                      <input
                        id="ab-mobile-search-where"
                        type="text"
                        value={query || area}
                        placeholder="Search area or venue name"
                        autoComplete="off"
                        onChange={(e) => {
                          onQueryChange(e.target.value);
                          if (area) onAreaChange("");
                        }}
                      />
                    </div>
                    <div className="ab-search-suggestions" role="listbox" aria-label="Suggested areas">
                      <button
                        type="button"
                        className={`ab-popover-option ${!area && !query ? "is-selected" : ""}`}
                        onClick={() => {
                          onAreaChange("");
                          onQueryChange("");
                          setActiveAccordion(isVendorMode ? "guests" : "when");
                        }}
                      >
                        <span className="ab-popover-icon">
                          <MapPin size={14} aria-hidden="true" />
                        </span>
                        <span>All Addis Ababa</span>
                      </button>
                      {filteredAreas.slice(0, 8).map((item) => (
                        <button
                          key={item}
                          type="button"
                          className={`ab-popover-option ${area === item ? "is-selected" : ""}`}
                          onClick={() => {
                            onAreaChange(item);
                            onQueryChange("");
                            setActiveAccordion(isVendorMode ? "guests" : "when");
                          }}
                        >
                          <span className="ab-popover-icon">
                            <MapPin size={14} aria-hidden="true" />
                          </span>
                          <span>{item}</span>
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    className="ab-search-card-summary"
                    onClick={() => setActiveAccordion("where")}
                  >
                    <span>Where</span>
                    <strong>{query || area || "Anywhere in Addis"}</strong>
                  </button>
                )}
              </section>

              {/* When */}
              {!isVendorMode && (
                <section
                  className={`ab-search-card ${activeAccordion === "when" ? "is-expanded" : ""}`}
                >
                  {activeAccordion === "when" ? (
                    <>
                      <h3>When?</h3>
                      <div className="ab-date-range-grid">
                        <label className="ab-date-field" htmlFor="ab-mobile-search-date-from">
                          <span>Start date</span>
                          <input
                            id="ab-mobile-search-date-from"
                            type="date"
                            min={todayInAddis()}
                            value={dateFrom}
                            onChange={(e) => {
                              const nextFrom = e.target.value;
                              onDateFromChange(nextFrom);
                              if (nextFrom && dateTo && dateTo < nextFrom) {
                                onDateToChange(nextFrom);
                              }
                            }}
                          />
                        </label>
                        <label className="ab-date-field" htmlFor="ab-mobile-search-date-to">
                          <span>End date</span>
                          <input
                            id="ab-mobile-search-date-to"
                            type="date"
                            min={dateFrom || todayInAddis()}
                            value={dateTo}
                            onChange={(e) => onDateToChange(e.target.value)}
                          />
                        </label>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="ab-search-card-summary"
                      onClick={() => setActiveAccordion("when")}
                    >
                      <span>When</span>
                      <strong>{whenLabel}</strong>
                    </button>
                  )}
                </section>
              )}

              {/* Guests / Service */}
              <section
                className={`ab-search-card ${activeAccordion === "guests" ? "is-expanded" : ""}`}
              >
                {activeAccordion === "guests" ? (
                  isVendorMode ? (
                    <>
                      <h3>Service?</h3>
                      <label className="sr-only" htmlFor="ab-mobile-search-vendor-cat">
                        Service category
                      </label>
                      <select
                        id="ab-mobile-search-vendor-cat"
                        className="ab-search-modal-select"
                        value={vendorCategory}
                        onChange={(e) => onVendorCategoryChange(e.target.value)}
                      >
                        <option value="">All categories</option>
                        {vendorCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <div className="ab-popover-chips">
                        <button
                          type="button"
                          className={`ab-chip ${!vendorCategory ? "is-selected" : ""}`}
                          onClick={() => onVendorCategoryChange("")}
                        >
                          All
                        </button>
                        {vendorCategories.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            className={`ab-chip ${vendorCategory === cat ? "is-selected" : ""}`}
                            onClick={() => onVendorCategoryChange(cat)}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <>
                      <h3>Guests?</h3>
                      <div className="ab-search-card-field">
                        <label className="sr-only" htmlFor="ab-mobile-search-guests">
                          Guests
                        </label>
                        <input
                          id="ab-mobile-search-guests"
                          type="number"
                          min={0}
                          step={50}
                          placeholder="Add guests"
                          value={minGuests}
                          onChange={(e) => onMinGuestsChange(e.target.value)}
                        />
                      </div>
                      <div className="ab-popover-chips">
                        <button
                          type="button"
                          className={`ab-chip ${!minGuests ? "is-selected" : ""}`}
                          onClick={() => onMinGuestsChange("")}
                        >
                          Any
                        </button>
                        {GUEST_QUICK_OPTIONS.map((count) => (
                          <button
                            key={count}
                            type="button"
                            className={`ab-chip ${minGuests === String(count) ? "is-selected" : ""}`}
                            onClick={() => onMinGuestsChange(String(count))}
                          >
                            {count.toLocaleString()}+
                          </button>
                        ))}
                      </div>
                    </>
                  )
                ) : (
                  <button
                    type="button"
                    className="ab-search-card-summary"
                    onClick={() => setActiveAccordion("guests")}
                  >
                    <span>{isVendorMode ? "Service" : "Guests"}</span>
                    <strong>
                      {isVendorMode
                        ? vendorCategory || "All categories"
                        : minGuests
                        ? `${Number(minGuests).toLocaleString()}+ guests`
                        : "Add guests"}
                    </strong>
                  </button>
                )}
              </section>
            </div>

            <footer className="ab-search-modal-footer">
              <button
                type="button"
                className="ab-btn-ghost"
                onClick={handleMobileClear}
              >
                Clear all
              </button>
              <button
                type="button"
                className="ab-btn-primary"
                onClick={handleMobileSubmit}
              >
                <Search size={16} strokeWidth={2.3} aria-hidden="true" />
                <span>Search</span>
              </button>
            </footer>
          </div>,
          document.body
        )}
    </>
  );
}
