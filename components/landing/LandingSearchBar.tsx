"use client";

import { todayInAddis } from "@/components/manager/manager-dates";
import React, { useEffect, useRef, useState } from "react";
import { MapPin, Search } from "lucide-react";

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
  onSubmit,
}: LandingSearchBarProps) {
  const [openMenu, setOpenMenu] = useState<"where" | "when" | "guests" | null>(null);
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

  return (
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
  );
}
