"use client";

import React, { useEffect, useState } from "react";
import {
  Car,
  Check,
  Music,
  ShieldCheck,
  Trees,
  Utensils,
  Wifi,
  Wind,
  X,
  Zap,
} from "lucide-react";
import type { Locale } from "@/lib/i18n";
import { amenityLabel } from "@/lib/venues";

export function amenityIcon(name: string) {
  const low = name.toLowerCase();
  if (low.includes("wifi") || low.includes("wi-fi") || low.includes("internet")) {
    return <Wifi size={18} aria-hidden="true" />;
  }
  if (low.includes("park")) return <Car size={18} aria-hidden="true" />;
  if (
    low.includes("cater") ||
    low.includes("kitchen") ||
    low.includes("food") ||
    low.includes("buffet")
  ) {
    return <Utensils size={18} aria-hidden="true" />;
  }
  if (
    low.includes("sound") ||
    low.includes("music") ||
    low.includes("audio") ||
    low.includes("dj") ||
    low.includes("stage")
  ) {
    return <Music size={18} aria-hidden="true" />;
  }
  if (low.includes("ac") || low.includes("air") || low.includes("cool")) {
    return <Wind size={18} aria-hidden="true" />;
  }
  if (low.includes("generator") || low.includes("power") || low.includes("backup")) {
    return <Zap size={18} aria-hidden="true" />;
  }
  if (low.includes("garden") || low.includes("outdoor") || low.includes("lawn")) {
    return <Trees size={18} aria-hidden="true" />;
  }
  if (low.includes("security") || low.includes("guard") || low.includes("cctv")) {
    return <ShieldCheck size={18} aria-hidden="true" />;
  }
  return <Check size={18} aria-hidden="true" />;
}

interface ListingAmenitiesSectionProps {
  id?: string;
  heading: string;
  amenities: string[];
  locale: Locale;
}

export function ListingAmenitiesSection({
  id = "amenities",
  heading,
  amenities,
  locale,
}: ListingAmenitiesSectionProps) {
  const [amenitiesOpen, setAmenitiesOpen] = useState(false);

  useEffect(() => {
    if (!amenitiesOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAmenitiesOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [amenitiesOpen]);

  if (amenities.length === 0) return null;

  const visibleAmenities = amenities.slice(0, 10);

  return (
    <>
      <section id={id} className="vd-section">
        <h2>{heading}</h2>
        <div className="vd-amenities-grid">
          {visibleAmenities.map((item) => (
            <div className="vd-amenity-item" key={item}>
              {amenityIcon(item)}
              <span>{amenityLabel(item, locale)}</span>
            </div>
          ))}
        </div>
        {amenities.length > 10 && (
          <button
            type="button"
            className="btn btn-secondary"
            style={{ width: "fit-content", fontSize: "13px" }}
            onClick={() => setAmenitiesOpen(true)}
          >
            Show all {amenities.length} amenities
          </button>
        )}
      </section>

      {amenitiesOpen && (
        <div
          className="vd-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="All amenities"
          onClick={() => setAmenitiesOpen(false)}
        >
          <div className="vd-modal-sheet is-narrow" onClick={(e) => e.stopPropagation()}>
            <div className="vd-modal-head">
              <div>
                <h2>{heading}</h2>
                <p>{amenities.length} amenities</p>
              </div>
              <button
                type="button"
                className="vd-modal-close"
                onClick={() => setAmenitiesOpen(false)}
                aria-label="Close amenities"
              >
                <X size={18} />
              </button>
            </div>
            <div className="vd-modal-body">
              <div style={{ display: "grid", gap: "14px" }}>
                {amenities.map((item) => (
                  <div
                    className="vd-amenity-item"
                    key={item}
                    style={{ paddingBottom: "12px", borderBottom: "1px solid var(--line)" }}
                  >
                    {amenityIcon(item)}
                    <span>{amenityLabel(item, locale)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
