"use client";

import React from "react";
import {
  Building2,
  Compass,
  Crown,
  Presentation,
  SlidersHorizontal,
  Sparkles,
  Trees,
} from "lucide-react";

export type LandingCategory =
  | "all"
  | "Wedding hall"
  | "Hotel ballroom"
  | "Garden venue"
  | "Conference space"
  | "vendors";

const CATEGORIES: {
  id: LandingCategory;
  label: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; "aria-hidden"?: boolean }>;
}[] = [
  { id: "all", label: "All", icon: Compass },
  { id: "Wedding hall", label: "Wedding Halls", icon: Building2 },
  { id: "Hotel ballroom", label: "Ballrooms", icon: Crown },
  { id: "Garden venue", label: "Gardens", icon: Trees },
  { id: "Conference space", label: "Conferences", icon: Presentation },
  { id: "vendors", label: "Vendors", icon: Sparkles },
];

interface LandingCategoryBarProps {
  activeCategory: LandingCategory;
  activeFilterCount: number;
  onSelectCategory: (cat: LandingCategory) => void;
  onOpenFilters: () => void;
}

export function LandingCategoryBar({
  activeCategory,
  activeFilterCount,
  onSelectCategory,
  onOpenFilters,
}: LandingCategoryBarProps) {
  return (
    <div className="ab-category-bar">
      <div className="ab-category-tabs" role="tablist" aria-label="Browse categories">
        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const isActive = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`ab-category-tab ${isActive ? "is-active" : ""}`}
              onClick={() => onSelectCategory(cat.id)}
            >
              <Icon size={20} strokeWidth={1.75} aria-hidden={true} />
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        className={`ab-filters-btn ${activeFilterCount > 0 ? "has-active" : ""}`}
        onClick={onOpenFilters}
        aria-haspopup="dialog"
      >
        <SlidersHorizontal size={15} aria-hidden="true" />
        <span>Filters</span>
        {activeFilterCount > 0 && (
          <span className="ab-filters-count" aria-label={`${activeFilterCount} active filters`}>
            {activeFilterCount}
          </span>
        )}
      </button>
    </div>
  );
}
