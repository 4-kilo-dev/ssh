"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, CalendarDays, MapPin, SlidersHorizontal, X } from "lucide-react";
import { Link } from "@/lib/nav";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { vendorCategories as defaultVendorCategories, type Vendor, type Venue } from "@/lib/mock-data";
import {
  emptyFiltersV2,
  filtersToSearchParams,
  searchParamsToFilters,
  sortVenuesV2,
  useVenueFiltersV2,
  type SortKey,
} from "@/lib/venue-filters-v2";
import { FALLBACK_LANDING_HERO_IMAGE, LANDING_HERO_IMAGE, venueImage } from "@/lib/images";
import { VenueBrowser } from "@/components/CoreFlow";
import { AirbnbListingCard } from "@/components/landing/AirbnbListingCard";
import { ListingShelf } from "@/components/landing/ListingShelf";
import { LandingSearchBar } from "@/components/landing/LandingSearchBar";
import { LandingCategoryBar, type LandingCategory } from "@/components/landing/LandingCategoryBar";
import {
  LandingFilterModal,
  type VendorFilterState,
} from "@/components/landing/LandingFilterModal";

const EMPTY_VENDOR_FILTERS: VendorFilterState = {
  categories: [],
  area: "",
  minPrice: "",
  maxPrice: "",
  verifiedOnly: false,
  sort: "recommended",
};

export function LandingPage({
  initialVenues = [],
  initialVendors = [],
}: {
  initialVenues?: any[];
  initialVendors?: any[];
}) {
  const { locale, venues, vendors, bookings, hydrateCatalogFromServer } = useDemo();
  const { account } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchParamsKey = searchParams.toString();
  const isTelegramLanding = pathname.startsWith("/tg");

  const [heroImage, setHeroImage] = useState(LANDING_HERO_IMAGE);
  const [category, setCategory] = useState<LandingCategory>("all");
  const [showAllGrid, setShowAllGrid] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [vendorFilters, setVendorFilters] = useState<VendorFilterState>(EMPTY_VENDOR_FILTERS);
  const [vendorQuery, setVendorQuery] = useState("");
  const resultsAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (account?.role === "super_admin" || account?.role === "ops_admin") {
      router.replace("/admin");
    }
  }, [account?.role, router]);

  useEffect(() => {
    const needVenues = venues.length === 0 && initialVenues.length > 0;
    const needVendors = vendors.length === 0 && initialVendors.length > 0;
    if (needVenues || needVendors) {
      hydrateCatalogFromServer({
        venues: needVenues ? initialVenues : venues,
        vendors: needVendors ? initialVendors : vendors,
      });
    }
  }, [venues, vendors, initialVenues, initialVendors, hydrateCatalogFromServer]);

  const effectiveVenues: Venue[] = venues.length > 0 ? venues : initialVenues;
  const effectiveVendors: Vendor[] = useMemo(() => {
    const source = vendors.length > 0 ? vendors : initialVendors;
    return source.filter((item: any) => !item.status || item.status === "Active" || item.status === "active");
  }, [vendors, initialVendors]);

  const venueController = useVenueFiltersV2(effectiveVenues, bookings);
  const {
    filters,
    setFilters,
    update: updateVenueFilter,
    toggle: toggleVenueList,
    clear: clearVenueFilters,
    areas: venueAreas,
    types: venueTypes,
    results: venueResults,
    activeCount: venueActiveCount,
    sort: venueSort,
    setSort: setVenueSort,
  } = venueController;

  // Sync URL query params (from /venues redirects or shelf links) into landing state
  useEffect(() => {
    if (isTelegramLanding) return;
    if (!searchParamsKey) {
      setShowAllGrid(false);
      return;
    }
    const params = new URLSearchParams(searchParamsKey);
    const tab = params.get("tab");
    const viewParam = params.get("view");
    setShowAllGrid(viewParam === "all");

    if (tab === "vendors") {
      setCategory("vendors");
      return;
    }

    const { filters: parsedFilters, sort: parsedSort } = searchParamsToFilters(params);
    const hasFilterParams = Object.keys(parsedFilters).length > 0;
    if (hasFilterParams) {
      setFilters({ ...emptyFiltersV2, ...parsedFilters });
      if (parsedFilters.types?.length === 1) {
        const only = parsedFilters.types[0];
        if (
          only === "Wedding hall" ||
          only === "Hotel ballroom" ||
          only === "Garden venue" ||
          only === "Conference space"
        ) {
          setCategory(only);
        } else {
          setCategory("all");
        }
      } else {
        setCategory("all");
      }
    }
    if (parsedSort) setVenueSort(parsedSort);
  }, [isTelegramLanding, searchParamsKey, setFilters, setVenueSort]);

  const isVendorMode = category === "vendors";

  const vendorAreas = useMemo(
    () => Array.from(new Set(effectiveVendors.map((v) => v.area).filter(Boolean))).sort(),
    [effectiveVendors]
  );

  const vendorCategoryOptions = useMemo(() => {
    const fromData = effectiveVendors.map((v) => v.category).filter(Boolean);
    return Array.from(new Set([...defaultVendorCategories, ...fromData]));
  }, [effectiveVendors]);

  const filteredVendors = useMemo(() => {
    const q = vendorQuery.trim().toLowerCase();
    const list = effectiveVendors.filter((vendor) => {
      if (
        q &&
        !`${vendor.name ?? ""} ${vendor.category ?? ""} ${vendor.area ?? ""} ${vendor.description ?? ""}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      if (vendorFilters.categories.length && !vendorFilters.categories.includes(vendor.category)) {
        return false;
      }
      if (vendorFilters.area && vendor.area !== vendorFilters.area) return false;
      const price = vendor.startingPrice ?? 0;
      if (vendorFilters.minPrice !== "" && !(price >= Number(vendorFilters.minPrice))) {
        return false;
      }
      if (vendorFilters.maxPrice !== "" && !(price <= Number(vendorFilters.maxPrice))) {
        return false;
      }
      if (vendorFilters.verifiedOnly && !vendor.verified) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      switch (vendorFilters.sort) {
        case "priceLow":
          return (a.startingPrice || Infinity) - (b.startingPrice || Infinity);
        case "priceHigh":
          return (b.startingPrice || 0) - (a.startingPrice || 0);
        case "name":
          return (a.name ?? "").localeCompare(b.name ?? "");
        case "recommended":
        default: {
          const score = (v: Vendor) => (v.boostStatus === "boosted" ? 2 : 0) + (v.verified ? 1 : 0);
          return score(b) - score(a);
        }
      }
    });
  }, [effectiveVendors, vendorQuery, vendorFilters]);

  const vendorActiveCount = useMemo(() => {
    return (
      vendorFilters.categories.length +
      [
        vendorQuery.trim(),
        vendorFilters.area,
        vendorFilters.minPrice.trim(),
        vendorFilters.maxPrice.trim(),
        vendorFilters.verifiedOnly,
      ].filter(Boolean).length
    );
  }, [vendorQuery, vendorFilters]);

  const popularVenues = useMemo(
    () => sortVenuesV2(effectiveVenues, "recommended").slice(0, 12),
    [effectiveVenues]
  );

  const areaShelves = useMemo(() => {
    const groups = new Map<string, Venue[]>();
    for (const venue of effectiveVenues) {
      if (!venue.area) continue;
      const list = groups.get(venue.area) ?? [];
      list.push(venue);
      groups.set(venue.area, list);
    }
    return Array.from(groups.entries())
      .filter(([, list]) => list.length >= 2)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 3)
      .map(([areaName, list]) => ({
        area: areaName,
        venues: sortVenuesV2(list, "recommended").slice(0, 10),
      }));
  }, [effectiveVenues]);

  const hallBallroomVenues = useMemo(
    () =>
      sortVenuesV2(
        effectiveVenues.filter(
          (v) => v.type === "Wedding hall" || v.type === "Hotel ballroom"
        ),
        "recommended"
      ).slice(0, 10),
    [effectiveVenues]
  );

  const gardenOutdoorVenues = useMemo(
    () =>
      sortVenuesV2(
        effectiveVenues.filter(
          (v) =>
            v.type === "Garden venue" ||
            v.settings?.includes("covered-outdoor") ||
            v.settings?.includes("uncovered-outdoor") ||
            v.setting === "covered-outdoor" ||
            v.setting === "uncovered-outdoor"
        ),
        "recommended"
      ).slice(0, 10),
    [effectiveVenues]
  );

  const handleSelectCategory = (next: LandingCategory) => {
    setCategory(next);
    setShowAllGrid(false);
    if (next === "vendors") {
      return;
    }
    if (next === "all") {
      setFilters((prev) => ({ ...prev, types: [] }));
    } else {
      setFilters((prev) => ({ ...prev, types: [next] }));
    }
  };

  const handleClearAll = () => {
    setShowAllGrid(false);
    if (isVendorMode) {
      setVendorFilters(EMPTY_VENDOR_FILTERS);
      setVendorQuery("");
    } else {
      clearVenueFilters();
      setCategory("all");
    }
    if (searchParamsKey) {
      router.replace("/");
    }
  };

  const handleSearchSubmit = () => {
    resultsAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const activeFilterChips = useMemo(() => {
    if (isVendorMode) {
      const chips: { key: string; label: string; onRemove: () => void }[] = [];
      if (vendorQuery.trim()) {
        chips.push({
          key: "vq",
          label: `"${vendorQuery.trim()}"`,
          onRemove: () => setVendorQuery(""),
        });
      }
      for (const cat of vendorFilters.categories) {
        chips.push({
          key: `vc-${cat}`,
          label: cat,
          onRemove: () =>
            setVendorFilters((p) => ({
              ...p,
              categories: p.categories.filter((c) => c !== cat),
            })),
        });
      }
      if (vendorFilters.area) {
        chips.push({
          key: "va",
          label: vendorFilters.area,
          onRemove: () => setVendorFilters((p) => ({ ...p, area: "" })),
        });
      }
      if (vendorFilters.minPrice || vendorFilters.maxPrice) {
        chips.push({
          key: "vp",
          label: `ETB ${vendorFilters.minPrice || "0"} – ${vendorFilters.maxPrice || "Any"}`,
          onRemove: () => setVendorFilters((p) => ({ ...p, minPrice: "", maxPrice: "" })),
        });
      }
      if (vendorFilters.verifiedOnly) {
        chips.push({
          key: "vv",
          label: "Verified only",
          onRemove: () => setVendorFilters((p) => ({ ...p, verifiedOnly: false })),
        });
      }
      return chips;
    }

    const chips: { key: string; label: string; onRemove: () => void }[] = [];
    if (filters.query.trim()) {
      chips.push({
        key: "q",
        label: `"${filters.query.trim()}"`,
        onRemove: () => updateVenueFilter("query", ""),
      });
    }
    if (filters.area) {
      chips.push({
        key: "area",
        label: filters.nearby ? `${filters.area} + nearby` : filters.area,
        onRemove: () => setFilters((p) => ({ ...p, area: "", nearby: false })),
      });
    }
    if (filters.dateFrom || filters.dateTo) {
      const range =
        filters.dateFrom && filters.dateTo
          ? `${filters.dateFrom} → ${filters.dateTo}`
          : filters.dateFrom || filters.dateTo;
      chips.push({
        key: "date",
        label: range,
        onRemove: () => setFilters((p) => ({ ...p, dateFrom: "", dateTo: "" })),
      });
    }
    if (filters.minGuests.trim()) {
      chips.push({
        key: "guests",
        label: `${filters.minGuests}+ guests`,
        onRemove: () => updateVenueFilter("minGuests", ""),
      });
    }
    for (const b of filters.buckets) {
      chips.push({
        key: `b-${b}`,
        label: `${b} guests`,
        onRemove: () => toggleVenueList("buckets", b),
      });
    }
    for (const type of filters.types) {
      chips.push({
        key: `t-${type}`,
        label: type,
        onRemove: () => {
          toggleVenueList("types", type);
          if (category === type) setCategory("all");
        },
      });
    }
    if (filters.minimum || filters.maximum) {
      chips.push({
        key: "price",
        label: `ETB ${filters.minimum || "0"} – ${filters.maximum || "Any"}`,
        onRemove: () => setFilters((p) => ({ ...p, minimum: "", maximum: "" })),
      });
    }
    for (const setting of filters.settings) {
      chips.push({
        key: `s-${setting}`,
        label: setting.replace(/-/g, " "),
        onRemove: () => toggleVenueList("settings", setting),
      });
    }
    for (const amenity of filters.amenities) {
      chips.push({
        key: `a-${amenity}`,
        label: amenity.replace(/-/g, " "),
        onRemove: () => toggleVenueList("amenities", amenity),
      });
    }
    if (filters.verifiedOnly) {
      chips.push({
        key: "verified",
        label: "Verified only",
        onRemove: () => updateVenueFilter("verifiedOnly", false),
      });
    }
    if (filters.responds) {
      chips.push({
        key: "responds",
        label: "Responds < 24h",
        onRemove: () => updateVenueFilter("responds", false),
      });
    }
    return chips;
  }, [
    isVendorMode,
    vendorQuery,
    vendorFilters,
    filters,
    category,
    updateVenueFilter,
    setFilters,
    toggleVenueList,
  ]);

  const showShelves =
    !isVendorMode && !showAllGrid && category === "all" && venueActiveCount === 0;

  // Preserve the compact Telegram Mini App landing experience.
  if (isTelegramLanding) {
    return (
      <div className="page-stack landing-page">
        <section className="home-hero" aria-labelledby="home-title">
          <div className="home-copy">
            <p className="eyebrow">{t("homeKicker", locale)}</p>
            <h1 id="home-title">{t("homeHeadline", locale)}</h1>
            <p className="home-lead">{t("homeDescription", locale)}</p>
            <div className="hero-actions">
              <Link className="btn btn-primary" href="/venues">
                {t("exploreVenues", locale)} <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <Link className="btn btn-secondary" href="/bookings/new">
                <CalendarDays size={17} aria-hidden="true" />
                {t("bookVenue", locale)}
              </Link>
            </div>
            <div className="home-location">
              <MapPin size={15} aria-hidden="true" />
              <span>{t("addisAbaba", locale)}</span>
              <span className="location-divider" />
              <span>{t("localOnly", locale)}</span>
            </div>
          </div>
          <div className="hero-image-wrap">
            <Image
              src={heroImage}
              alt={t("heroImageAlt", locale)}
              fill
              priority
              sizes="(max-width: 900px) 100vw, 50vw"
              unoptimized={heroImage.startsWith("data:")}
              onError={() => setHeroImage(FALLBACK_LANDING_HERO_IMAGE)}
            />
            <div className="hero-image-caption">
              <span className="caption-kicker">{t("addisAbaba", locale)}</span>
              <strong>{t("tagline", locale)}</strong>
            </div>
          </div>
        </section>
        <section className="featured-section" aria-labelledby="featured-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{t("featured", locale)}</p>
              <h2 id="featured-title">{t("latestVenues", locale)}</h2>
            </div>
            <Link className="text-link" href="/venues">
              {t("viewAllVenues", locale)} <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          <div className="featured-grid">
            {effectiveVenues.slice(0, 3).map((venue, index) => {
              const imgSrc = venueImage(venue);
              const facts = [
                venue.capacity > 0
                  ? `${formatNumber(venue.capacity, locale)} ${t("guests", locale)}`
                  : null,
                venue.price > 0 ? `${t("startingAt", locale)} ${formatETB(venue.price, locale)}` : null,
              ].filter((fact): fact is string => Boolean(fact));
              return (
                <article className="featured-card" key={`${venue.id}-${index}`}>
                  <Link href={`/venues/${venue.id}`} className="featured-photo">
                    <Image
                      src={imgSrc}
                      alt={`${venue.area} event venue`}
                      fill
                      sizes="(max-width: 768px) 100vw, 33vw"
                      unoptimized={imgSrc.startsWith("data:")}
                    />
                    <span className="photo-chip">
                      <MapPin size={13} aria-hidden="true" />
                      {venue.area}
                    </span>
                  </Link>
                  <div className="featured-copy">
                    <h3>
                      <Link href={`/venues/${venue.id}`}>{venue.name}</Link>
                    </h3>
                    {facts.length > 0 && <p>{facts.join(" · ")}</p>}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
        <details className="all-venues-disclosure">
          <summary>{t("searchVenues", locale)}</summary>
          <VenueBrowser />
        </details>
      </div>
    );
  }

  return (
    <div className="landing-airbnb">
      {/* Top Airbnb Search + Category/Filter Band */}
      <div className="ab-top-band">
        <LandingSearchBar
          isVendorMode={isVendorMode}
          query={isVendorMode ? vendorQuery : filters.query}
          area={isVendorMode ? vendorFilters.area : filters.area}
          dateFrom={filters.dateFrom}
          dateTo={filters.dateTo}
          minGuests={filters.minGuests}
          vendorCategory={vendorFilters.categories[0] ?? ""}
          areas={isVendorMode ? vendorAreas : venueAreas}
          vendorCategories={vendorCategoryOptions}
          onQueryChange={(val) =>
            isVendorMode ? setVendorQuery(val) : updateVenueFilter("query", val)
          }
          onAreaChange={(val) =>
            isVendorMode
              ? setVendorFilters((prev) => ({ ...prev, area: val }))
              : updateVenueFilter("area", val)
          }
          onDateFromChange={(val) => updateVenueFilter("dateFrom", val)}
          onDateToChange={(val) => updateVenueFilter("dateTo", val)}
          onMinGuestsChange={(val) => updateVenueFilter("minGuests", val)}
          onVendorCategoryChange={(val) =>
            setVendorFilters((prev) => ({ ...prev, categories: val ? [val] : [] }))
          }
          onSubmit={handleSearchSubmit}
        />

        <LandingCategoryBar
          activeCategory={category}
          activeFilterCount={isVendorMode ? vendorActiveCount : venueActiveCount}
          onSelectCategory={handleSelectCategory}
          onOpenFilters={() => setFiltersOpen(true)}
        />
      </div>

      <div ref={resultsAnchorRef} className="ab-content">
        {showShelves ? (
          <div className="ab-shelves">
            {popularVenues.length > 0 && (
              <ListingShelf title="Popular venues in Addis Ababa" href="/?view=all">
                {popularVenues.map((venue) => (
                  <AirbnbListingCard key={venue.id} mode="venue" venue={venue} />
                ))}
              </ListingShelf>
            )}

            {areaShelves.map((shelf) => {
              const qs = filtersToSearchParams({ area: shelf.area });
              return (
                <ListingShelf
                  key={shelf.area}
                  title={`Spaces in ${shelf.area}`}
                  href={`/?${qs}`}
                >
                  {shelf.venues.map((venue) => (
                    <AirbnbListingCard key={venue.id} mode="venue" venue={venue} />
                  ))}
                </ListingShelf>
              );
            })}

            {hallBallroomVenues.length > 0 && (
              <ListingShelf
                title="Wedding Halls & Ballrooms"
                href={`/?${filtersToSearchParams({
                  types: ["Wedding hall", "Hotel ballroom"],
                })}`}
              >
                {hallBallroomVenues.map((venue) => (
                  <AirbnbListingCard key={venue.id} mode="venue" venue={venue} />
                ))}
              </ListingShelf>
            )}

            {gardenOutdoorVenues.length > 0 && (
              <ListingShelf
                title="Garden & Outdoor Spaces"
                href={`/?${filtersToSearchParams({
                  types: ["Garden venue"],
                })}`}
              >
                {gardenOutdoorVenues.map((venue) => (
                  <AirbnbListingCard key={venue.id} mode="venue" venue={venue} />
                ))}
              </ListingShelf>
            )}

            {effectiveVendors.length > 0 && (
              <ListingShelf title="Trusted Event Vendors" href="/vendors">
                {effectiveVendors.slice(0, 12).map((vendor) => (
                  <AirbnbListingCard key={vendor.id} mode="vendor" vendor={vendor} />
                ))}
              </ListingShelf>
            )}
          </div>
        ) : (
          <section className="ab-results-section" aria-live="polite">
            <div className="ab-results-bar">
              <div className="ab-results-meta">
                <h2>
                  {isVendorMode ? (
                    <>
                      {formatNumber(filteredVendors.length, locale)}{" "}
                      {filteredVendors.length === 1 ? "vendor" : "vendors"}
                    </>
                  ) : (
                    <>
                      {formatNumber(venueResults.length, locale)}{" "}
                      {venueResults.length === 1 ? "venue" : "venues"}
                    </>
                  )}
                </h2>
                {isVendorMode && (
                  <Link href="/vendors" className="ab-results-directory-link">
                    Open full vendor directory <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                )}
                {!isVendorMode && showAllGrid && venueActiveCount === 0 && (
                  <button
                    type="button"
                    className="ab-clear-chips-btn"
                    onClick={() => {
                      setShowAllGrid(false);
                      if (searchParamsKey) router.replace("/");
                    }}
                  >
                    Back to curated shelves
                  </button>
                )}
              </div>

              <div className="ab-results-controls">
                <label className="ab-inline-sort">
                  <span>Sort</span>
                  {isVendorMode ? (
                    <select
                      value={vendorFilters.sort}
                      onChange={(e) =>
                        setVendorFilters((p) => ({
                          ...p,
                          sort: e.target.value as VendorFilterState["sort"],
                        }))
                      }
                    >
                      <option value="recommended">Recommended</option>
                      <option value="priceLow">Price: Low to High</option>
                      <option value="priceHigh">Price: High to Low</option>
                      <option value="name">Name (A–Z)</option>
                    </select>
                  ) : (
                    <select
                      value={venueSort}
                      onChange={(e) => setVenueSort(e.target.value as SortKey)}
                    >
                      <option value="recommended">Recommended</option>
                      <option value="priceLow">Price: Low to High</option>
                      <option value="priceHigh">Price: High to Low</option>
                      <option value="capacityHigh">Capacity: High to Low</option>
                      <option value="capacityLow">Capacity: Low to High</option>
                      <option value="name">Name (A–Z)</option>
                    </select>
                  )}
                </label>
              </div>
            </div>

            {activeFilterChips.length > 0 && (
              <div className="ab-active-chips">
                {activeFilterChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    className="ab-active-chip"
                    onClick={chip.onRemove}
                  >
                    <span>{chip.label}</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                ))}
                <button
                  type="button"
                  className="ab-clear-chips-btn"
                  onClick={handleClearAll}
                >
                  Clear all
                </button>
              </div>
            )}

            {isVendorMode ? (
              filteredVendors.length > 0 ? (
                <div className="ab-results-grid">
                  {filteredVendors.map((vendor) => (
                    <AirbnbListingCard key={vendor.id} mode="vendor" vendor={vendor} />
                  ))}
                </div>
              ) : (
                <div className="ab-empty-state">
                  <h3>No vendors match these filters</h3>
                  <p>Try widening your price range, switching area, or clearing your filters.</p>
                  <button type="button" className="ab-btn-primary" onClick={handleClearAll}>
                    Clear all filters
                  </button>
                </div>
              )
            ) : venueResults.length > 0 ? (
              <div className="ab-results-grid">
                {venueResults.map((venue) => (
                  <AirbnbListingCard key={venue.id} mode="venue" venue={venue} />
                ))}
              </div>
            ) : (
              <div className="ab-empty-state">
                <h3>No venues match these filters</h3>
                <p>Try adjusting your area, guest capacity, dates, or budget range.</p>
                <div className="ab-empty-actions">
                  <button type="button" className="ab-btn-primary" onClick={handleClearAll}>
                    Clear all filters
                  </button>
                  <button
                    type="button"
                    className="ab-btn-secondary"
                    onClick={() => setFiltersOpen(true)}
                  >
                    <SlidersHorizontal size={14} aria-hidden="true" />
                    Adjust filters
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

      </div>

      <LandingFilterModal
        open={filtersOpen}
        isVendorMode={isVendorMode}
        locale={locale}
        resultCount={isVendorMode ? filteredVendors.length : venueResults.length}
        venueAreas={venueAreas}
        venueTypes={venueTypes}
        filters={filters}
        sort={venueSort}
        vendorCategories={vendorCategoryOptions}
        vendorAreas={vendorAreas}
        vendorFilters={vendorFilters}
        onClose={() => setFiltersOpen(false)}
        onUpdateVenueFilter={updateVenueFilter}
        onToggleVenueList={toggleVenueList}
        onSortChange={setVenueSort}
        onClearVenueFilters={() => {
          setFilters(emptyFiltersV2);
          setCategory("all");
        }}
        onUpdateVendorFilters={(patch) =>
          setVendorFilters((prev) => ({ ...prev, ...patch }))
        }
        onToggleVendorCategory={(cat) =>
          setVendorFilters((prev) => ({
            ...prev,
            categories: prev.categories.includes(cat)
              ? prev.categories.filter((item) => item !== cat)
              : [...prev.categories, cat],
          }))
        }
        onClearVendorFilters={() => {
          setVendorFilters(EMPTY_VENDOR_FILTERS);
          setVendorQuery("");
        }}
      />
    </div>
  );
}
