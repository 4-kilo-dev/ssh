"use client";

import "@/app/styles/vendor-directory.css";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  ArrowUpDown,
  Cake,
  Camera,
  Flower2,
  Heart,
  Images,
  LayoutGrid,
  Music,
  RotateCcw,
  Search,
  ShieldCheck,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  Utensils,
  Video,
  X,
} from "lucide-react";
import { Link, useNavBase } from "@/lib/nav";
import type { Vendor } from "@/lib/mock-data";
import { useDemo } from "@/lib/store";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { vendorImage } from "@/lib/images";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { localCategory } from "./shared";

const FALLBACK_VENDOR_IMG = "/images/vendor-generic-1.svg";

export interface DirectoryVendor {
  id: string;
  name: string;
  category: string;
  description?: string | null;
  priceRange?: string | null;
  startingPrice?: number | null;
  startingPriceEtb?: number | null;
  area?: string | null;
  services?: string[];
  media?: string[];
  verified?: boolean;
  status?: string;
  boostStatus?: "standard" | "boosted" | string;
  boostScore?: number;
  createdAt?: string;
}

type SortMode = "recommended" | "price-asc" | "price-desc" | "newest";

function normalizePrice(vendor: DirectoryVendor): number {
  const raw = vendor.startingPrice ?? vendor.startingPriceEtb ?? 0;
  return Number.isFinite(Number(raw)) ? Number(raw) : 0;
}

function isVendorActive(vendor: DirectoryVendor): boolean {
  if (!vendor.status) return true;
  const low = vendor.status.toLowerCase();
  return low === "active";
}

function categoryIcon(category: string) {
  const low = category.toLowerCase();
  if (low === "all") return <LayoutGrid size={18} aria-hidden="true" />;
  if (low.includes("photo")) return <Camera size={18} aria-hidden="true" />;
  if (low.includes("video")) return <Video size={18} aria-hidden="true" />;
  if (low.includes("cater") || low.includes("food")) return <Utensils size={18} aria-hidden="true" />;
  if (low.includes("decor") || low.includes("stage")) return <Sparkles size={18} aria-hidden="true" />;
  if (low.includes("music") || low.includes("sound") || low.includes("dj")) {
    return <Music size={18} aria-hidden="true" />;
  }
  if (low.includes("attire") || low.includes("dress") || low.includes("wear")) {
    return <Shirt size={18} aria-hidden="true" />;
  }
  if (low.includes("cake") || low.includes("pastry") || low.includes("bak")) {
    return <Cake size={18} aria-hidden="true" />;
  }
  if (low.includes("beauty") || low.includes("makeup") || low.includes("hair")) {
    return <Heart size={18} aria-hidden="true" />;
  }
  if (low.includes("flower") || low.includes("floral")) {
    return <Flower2 size={18} aria-hidden="true" />;
  }
  return <Sparkles size={18} aria-hidden="true" />;
}

export function VendorCard({ vendor }: { vendor: DirectoryVendor }) {
  const { locale, savedVendors, toggleSaved } = useDemo();
  const isSaved = savedVendors.includes(vendor.id);
  const isBoosted = vendor.boostStatus === "boosted";
  const media = Array.isArray(vendor.media) ? vendor.media.filter(Boolean) : [];
  const imageSrc = media[0] || vendorImage(vendor.category);
  const area = vendor.area?.trim() || "Addis Ababa";
  const startingPrice = normalizePrice(vendor);
  const services = Array.isArray(vendor.services) ? vendor.services.filter(Boolean) : [];
  const serviceSummary = services.length > 0 ? services.slice(0, 3).join(" · ") : vendor.description?.trim() || "";

  const badgeLabel = isBoosted ? "Featured" : vendor.verified ? "Verified" : null;

  return (
    <article className="vdir-card">
      <div className="vdir-card-media">
        <Link
          href={`/vendors/${vendor.id}`}
          className="vdir-card-image-link"
          aria-label={`${t("viewDetails", locale)}: ${vendor.name}`}
        >
          <img
            className="vdir-card-img"
            src={imageSrc}
            alt={`${vendor.name} — ${localCategory(vendor.category, locale)}`}
            loading="lazy"
            onError={(event) => {
              if (!event.currentTarget.src.endsWith(FALLBACK_VENDOR_IMG)) {
                event.currentTarget.src = FALLBACK_VENDOR_IMG;
              }
            }}
          />
        </Link>

        {badgeLabel && (
          <span className={`vdir-badge ${isBoosted ? "is-featured" : "is-verified"}`}>
            {isBoosted ? (
              <Sparkles size={11} aria-hidden="true" />
            ) : (
              <ShieldCheck size={11} aria-hidden="true" />
            )}
            <span>{badgeLabel}</span>
          </span>
        )}

        <button
          type="button"
          className="vdir-heart-btn"
          aria-pressed={isSaved}
          aria-label={`${isSaved ? "Remove saved vendor" : "Save vendor"} ${vendor.name}`}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            toggleSaved(vendor.id);
          }}
        >
          <Heart size={17} fill={isSaved ? "currentColor" : "none"} aria-hidden="true" />
        </button>

        {media.length > 1 && (
          <span className="vdir-photo-count">
            <Images size={11} aria-hidden="true" />
            <span>{formatNumber(media.length, locale)}</span>
          </span>
        )}
      </div>

      <Link href={`/vendors/${vendor.id}`} className="vdir-card-body">
        <div className="vdir-card-title-row">
          <h2 className="vdir-card-title">{vendor.name}</h2>
          {vendor.verified && (
            <ShieldCheck
              size={15}
              className="vdir-card-verified-icon"
              aria-label="Verified partner"
            />
          )}
        </div>
        <p className="vdir-card-meta">
          {localCategory(vendor.category, locale)} · {area}
        </p>
        {serviceSummary && <p className="vdir-card-services">{serviceSummary}</p>}
        <p className="vdir-card-price">
          {startingPrice > 0 ? (
            <>
              <strong>{formatETB(startingPrice, locale)}</strong>{" "}
              <span>{t("startingAt", locale).toLowerCase()}</span>
            </>
          ) : vendor.priceRange ? (
            <strong>{vendor.priceRange}</strong>
          ) : (
            <span>Price on request</span>
          )}
        </p>
      </Link>
    </article>
  );
}

const DEFAULT_CATEGORY_TABS = [
  "all",
  "Photography",
  "Catering",
  "Decor & Stage",
  "Sound & DJ",
  "Traditional Attire",
  "Cake & Pastry",
  "Beauty",
];

export function CustomerVendorBrowser() {
  const { locale, vendors: demoVendors, categories: demoCategories } = useDemo();
  const isWeb = useNavBase() === "";
  const searchParams = useSearchParams();

  const [apiVendors, setApiVendors] = useState<DirectoryVendor[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [category, setCategory] = useState(() => searchParams.get("category") ?? "all");
  const [area, setArea] = useState(() => searchParams.get("area") ?? "");
  const [service, setService] = useState(() => searchParams.get("service") ?? "");
  const [verifiedOnly, setVerifiedOnly] = useState(() => searchParams.get("verified") === "true");
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("recommended");
  const [moreOpen, setMoreOpen] = useState(false);

  const fetchVendors = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/vendors?limit=100");
      if (!res.ok) {
        throw new Error("Unable to load vendors right now.");
      }
      const data = await res.json();
      setApiVendors(Array.isArray(data.vendors) ? (data.vendors as DirectoryVendor[]) : []);
    } catch {
      setErrorMsg("Unable to refresh the vendor directory right now.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchVendors();
  }, [fetchVendors]);

  const fallbackVendors: DirectoryVendor[] = useMemo(
    () => (demoVendors as Vendor[]).filter(isVendorActive),
    [demoVendors]
  );

  const sourceVendors: DirectoryVendor[] = useMemo(() => {
    if (apiVendors !== null) return apiVendors.filter(isVendorActive);
    return fallbackVendors;
  }, [apiVendors, fallbackVendors]);

  const categoryTabs = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const add = (value: string) => {
      const trimmed = value.trim();
      if (!trimmed || seen.has(trimmed)) return;
      seen.add(trimmed);
      list.push(trimmed);
    };
    add("all");
    DEFAULT_CATEGORY_TABS.forEach(add);
    demoCategories.forEach(add);
    sourceVendors.forEach((v) => add(v.category));
    return list;
  }, [demoCategories, sourceVendors]);

  const areas = useMemo(
    () =>
      Array.from(
        new Set(sourceVendors.map((v) => v.area?.trim() || "").filter(Boolean))
      ).sort(),
    [sourceVendors]
  );

  const services = useMemo(
    () =>
      Array.from(
        new Set(
          sourceVendors.flatMap((v) => (Array.isArray(v.services) ? v.services.filter(Boolean) : []))
        )
      ).sort(),
    [sourceVendors]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const minVal = minimum.trim() !== "" ? Number(minimum) : null;
    const maxVal = maximum.trim() !== "" ? Number(maximum) : null;

    const list = sourceVendors.filter((vendor) => {
      if (category !== "all" && vendor.category !== category) return false;
      if (area && (vendor.area?.trim() || "Addis Ababa") !== area) return false;
      if (verifiedOnly && !vendor.verified) return false;
      const vendorServices = Array.isArray(vendor.services) ? vendor.services : [];
      if (service && !vendorServices.includes(service)) return false;
      const price = normalizePrice(vendor);
      if (minVal !== null && Number.isFinite(minVal) && price < minVal) return false;
      if (maxVal !== null && Number.isFinite(maxVal) && price > maxVal) return false;
      if (q) {
        const haystack = [
          vendor.name,
          vendor.category,
          vendor.area || "",
          vendor.description || "",
          vendorServices.join(" "),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    if (sortMode === "price-asc") {
      return [...list].sort((a, b) => {
        const pa = normalizePrice(a) || Number.MAX_SAFE_INTEGER;
        const pb = normalizePrice(b) || Number.MAX_SAFE_INTEGER;
        return pa - pb;
      });
    }
    if (sortMode === "price-desc") {
      return [...list].sort((a, b) => normalizePrice(b) - normalizePrice(a));
    }
    if (sortMode === "newest") {
      return [...list].sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return tb - ta;
      });
    }
    return list;
  }, [sourceVendors, query, category, area, verifiedOnly, service, minimum, maximum, sortMode]);

  const secondaryCount = [service, minimum.trim(), maximum.trim()].filter(Boolean).length;

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (query.trim()) {
    activeChips.push({
      key: "q",
      label: `"${query.trim()}"`,
      onRemove: () => setQuery(""),
    });
  }
  if (category !== "all") {
    activeChips.push({
      key: "cat",
      label: localCategory(category, locale),
      onRemove: () => setCategory("all"),
    });
  }
  if (area) {
    activeChips.push({
      key: "area",
      label: area,
      onRemove: () => setArea(""),
    });
  }
  if (verifiedOnly) {
    activeChips.push({
      key: "verified",
      label: "Verified only",
      onRemove: () => setVerifiedOnly(false),
    });
  }
  if (service) {
    activeChips.push({
      key: "service",
      label: service,
      onRemove: () => setService(""),
    });
  }
  if (minimum.trim() || maximum.trim()) {
    activeChips.push({
      key: "price",
      label: `ETB ${minimum.trim() || "0"} – ${maximum.trim() || "Any"}`,
      onRemove: () => {
        setMinimum("");
        setMaximum("");
      },
    });
  }

  function clearFilters() {
    setQuery("");
    setCategory("all");
    setArea("");
    setService("");
    setVerifiedOnly(false);
    setMinimum("");
    setMaximum("");
    setSortMode("recommended");
  }

  const sortHint =
    sortMode === "price-asc"
      ? "Sorted by lowest price"
      : sortMode === "price-desc"
        ? "Sorted by highest price"
        : sortMode === "newest"
          ? "Sorted by newest"
          : "Featured → Verified → Recent";

  const showInitialSkeleton = loading && sourceVendors.length === 0;

  return (
    <div className="vdir-page">
      <div className="vd-breadcrumbs">
        <Link href="/">{t("home", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{t("vendors", locale)}</span>
      </div>

      <header className="vdir-head">
        <div className="vdir-head-copy">
          <h1>{t("vendors", locale)}</h1>
          <p>{t("vendorDirectory", locale)}</p>
        </div>
        {isWeb && (
          <Link className="btn btn-secondary vdir-head-cta" href="/vendor/apply">
            List your business
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        )}
      </header>

      <div className="vdir-controls-wrap">
        <div className="vdir-controls-bar" role="search" aria-label={t("ariaFilters", locale)}>
          <div className="vdir-search-box">
            <Search size={16} className="vdir-search-icon" aria-hidden="true" />
            <label className="sr-only" htmlFor="vdir-search">
              {t("search", locale)}
            </label>
            <input
              id="vdir-search"
              type="text"
              className="vdir-search-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("vendorSearchPlaceholder", locale)}
            />
            {query && (
              <button
                type="button"
                className="vdir-search-clear"
                aria-label="Clear search"
                onClick={() => setQuery("")}
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="vdir-control-group">
            <label className="sr-only" htmlFor="vdir-area">
              {t("allAreas", locale)}
            </label>
            <select
              id="vdir-area"
              className="vdir-select"
              value={area}
              onChange={(event) => setArea(event.target.value)}
            >
              <option value="">{t("allAreas", locale)}</option>
              {areas.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>

            <label className="sr-only" htmlFor="vdir-sort">
              Sort vendors
            </label>
            <select
              id="vdir-sort"
              className="vdir-select"
              value={sortMode}
              onChange={(event) => setSortMode(event.target.value as SortMode)}
            >
              <option value="recommended">Recommended</option>
              <option value="price-asc">Price: Low to high</option>
              <option value="price-desc">Price: High to low</option>
              <option value="newest">Newest</option>
            </select>

            <button
              type="button"
              className="vdir-toggle-pill"
              aria-pressed={verifiedOnly}
              onClick={() => setVerifiedOnly((v) => !v)}
            >
              <ShieldCheck size={15} aria-hidden="true" />
              <span>Verified</span>
            </button>

            <button
              type="button"
              className="vdir-toggle-pill"
              aria-expanded={moreOpen}
              aria-pressed={moreOpen || secondaryCount > 0}
              onClick={() => setMoreOpen((v) => !v)}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span>More filters</span>
              {secondaryCount > 0 && <span className="vdir-filter-count">{secondaryCount}</span>}
            </button>
          </div>
        </div>

        {moreOpen && (
          <div className="vdir-more-filters">
            <div className="vdir-more-field">
              <label htmlFor="vdir-service">{t("services", locale)}</label>
              <select
                id="vdir-service"
                className="field"
                value={service}
                onChange={(event) => setService(event.target.value)}
              >
                <option value="">All services</option>
                {services.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>

            <div className="vdir-more-field">
              <label htmlFor="vdir-min-price">{t("minPrice", locale)} (ETB)</label>
              <input
                id="vdir-min-price"
                className="field"
                type="number"
                min="0"
                value={minimum}
                onChange={(event) => setMinimum(event.target.value)}
                placeholder="0"
              />
            </div>

            <div className="vdir-more-field">
              <label htmlFor="vdir-max-price">{t("maxPrice", locale)} (ETB)</label>
              <input
                id="vdir-max-price"
                className="field"
                type="number"
                min="0"
                value={maximum}
                onChange={(event) => setMaximum(event.target.value)}
                placeholder="Any"
              />
            </div>

            <div className="vdir-more-actions">
              <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                {t("clearFilters", locale)}
              </button>
            </div>
          </div>
        )}

        <nav className="vdir-cat-bar" aria-label={t("filterByCategory", locale)}>
          {categoryTabs.map((cat) => {
            const isActive = category === cat;
            return (
              <button
                key={cat}
                type="button"
                className={`vdir-cat-tab ${isActive ? "is-active" : ""}`}
                aria-pressed={isActive}
                onClick={() => setCategory(cat)}
              >
                {categoryIcon(cat)}
                <span>{cat === "all" ? t("allCategories", locale) : localCategory(cat, locale)}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {errorMsg && sourceVendors.length === 0 && (
        <div className="vdir-error-banner" role="alert">
          <span className="vdir-error-banner-text">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{errorMsg}</span>
          </span>
          <button type="button" className="btn btn-secondary" onClick={fetchVendors}>
            <RotateCcw size={14} aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {activeChips.length > 0 && (
        <div className="vdir-chips-row">
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className="vdir-chip"
              onClick={chip.onRemove}
              aria-label={`Remove filter ${chip.label}`}
            >
              <span>{chip.label}</span>
              <X size={12} aria-hidden="true" />
            </button>
          ))}
          <button type="button" className="vdir-clear-link" onClick={clearFilters}>
            Clear all
          </button>
        </div>
      )}

      <section aria-label={t("vendors", locale)}>
        <div className="vdir-results-bar">
          <p className="vdir-results-count" role="status">
            {showInitialSkeleton
              ? "Loading vendors…"
              : `${formatNumber(filtered.length, locale)} ${t("vendors", locale)}`}
          </p>
          <span className="vdir-results-hint">
            <ArrowUpDown size={13} aria-hidden="true" />
            {sortHint}
          </span>
        </div>

        {showInitialSkeleton ? (
          <LoadingSkeleton label="Loading vendor directory…" rows={6} />
        ) : filtered.length === 0 ? (
          <div className="vdir-empty">
            <h2>No vendors match your filters</h2>
            <p>
              Try clearing one of your active filters or broadening your search to explore more event partners in Addis Ababa.
            </p>
            <button type="button" className="btn btn-secondary" onClick={clearFilters}>
              {t("clearFilters", locale)}
            </button>
          </div>
        ) : (
          <div className="vdir-grid" style={{ marginTop: "14px" }}>
            {filtered.map((vendor) => (
              <VendorCard key={vendor.id} vendor={vendor} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
