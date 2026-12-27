"use client";

/**
 * Filter state, predicate, sorting and option lists for the venue browser
 * (web landing page, /venues sidebar, and /tg bottom sheet).
 * Every venue field added for v2 is optional, so a venue that lacks one
 * is treated as "unknown/false" and never throws.
 */
import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Booking, Venue } from "./mock-data";
import { isVenueAvailableForDateRange } from "./venues";

/** True when the URL carries ?filters=v2. */
export function useFiltersV2Flag(): boolean {
  return useSearchParams().get("filters") === "v2";
}

export type GuestBucketKey = "0-199" | "200-399" | "400-699" | "700-999" | "1000+";
export const GUEST_BUCKETS: { key: GuestBucketKey; min: number; max: number }[] = [
  { key: "0-199", min: 0, max: 199 },
  { key: "200-399", min: 200, max: 399 },
  { key: "400-699", min: 400, max: 699 },
  { key: "700-999", min: 700, max: 999 },
  { key: "1000+", min: 1000, max: Infinity },
];

export type SettingKey = "indoor" | "covered-outdoor" | "uncovered-outdoor";
export const SETTINGS: SettingKey[] = ["indoor", "covered-outdoor", "uncovered-outdoor"];

/** Normalized amenity tags, in display order. */
export const AMENITY_TAGS = [
  "catering",
  "bar",
  "cleanup",
  "planner",
  "rentals",
  "get-ready-rooms",
  "outside-vendors-allowed",
  "wifi",
  "parking",
  "backup-generator",
] as const;

const AMENITY_KEYWORDS: Record<(typeof AMENITY_TAGS)[number], string[]> = {
  parking: ["parking", "valet", "cars"],
  catering: ["catering", "buffet", "kitchen", "banquet", "food"],
  bar: ["bar", "beverage", "drinks", "lounge"],
  cleanup: ["cleanup", "clean up", "cleaning", "housekeeping"],
  planner: ["planner", "coordinator", "event manager", "dedicated staff"],
  rentals: ["rental", "stage", "table", "chair", "sound", "projector", "lighting", "av"],
  "get-ready-rooms": ["get-ready", "get ready", "changing", "bridal", "dressing"],
  "outside-vendors-allowed": ["outside vendor", "external vendor", "bring your own", "byo"],
  wifi: ["wifi", "wi-fi", "internet"],
  "backup-generator": ["generator", "backup power", "standby power"],
};

/**
 * Derive normalized amenity tags from explicit `amenityTags` plus free-text
 * `amenities` entries stored in the database.
 */
export function extractAmenityTags(
  venue: Pick<Venue, "amenities" | "amenityTags">
): string[] {
  const tags = new Set<string>(venue.amenityTags ?? []);
  const rawList = Array.isArray(venue.amenities) ? venue.amenities : [];
  for (const item of rawList) {
    if (typeof item !== "string") continue;
    const normalized = item.trim().toLowerCase();
    if (!normalized) continue;
    for (const [tag, keywords] of Object.entries(AMENITY_KEYWORDS)) {
      if (keywords.some((kw) => normalized.includes(kw))) {
        tags.add(tag);
      }
    }
  }
  return Array.from(tags);
}

export type QuickKey = "responds" | "popular" | "recommended";
export const QUICK_FILTERS: QuickKey[] = ["responds", "popular", "recommended"];

export type SortKey =
  | "recommended"
  | "priceLow"
  | "priceHigh"
  | "capacityHigh"
  | "capacityLow"
  | "name";
export const SORT_KEYS: SortKey[] = [
  "recommended",
  "priceLow",
  "priceHigh",
  "capacityHigh",
  "capacityLow",
  "name",
];

export type ViewMode = "list" | "images" | "map";
export const VIEW_MODES: ViewMode[] = ["list", "images", "map"];

/** The "Featured" badge only renders when a venue has `featured === true`. No venue does yet. */
export const isFeatured = (venue: Venue) => venue.featured === true;

/**
 * APPROXIMATE nearby-area map, hand-written for the owner to review.
 */
const NEARBY_PAIRS: [string, string][] = [
  ["Central Megenagna", "22 to Megenagna"],
  ["Central Megenagna", "22"],
  ["22 to Megenagna", "22"],
  ["Bole / Edna Mall", "Atlas"],
  ["Bole / Edna Mall", "Urael"],
  ["Bole / Edna Mall", "Berhane Adere Mall"],
  ["Atlas", "Urael"],
  ["Atlas", "Kazanchis"],
  ["Atlas", "Berhane Adere Mall"],
  ["Urael", "Kazanchis"],
  ["Kazanchis", "4 Kilo / Elizabeth Street"],
  ["Tor Hailoch", "Addisu Gebeya"],
];
const NEARBY_AREAS: Record<string, string[]> = {};
NEARBY_PAIRS.forEach(([a, b]) => {
  (NEARBY_AREAS[a] ??= []).push(b);
  (NEARBY_AREAS[b] ??= []).push(a);
});
export const nearbyAreas = (area: string): string[] => NEARBY_AREAS[area] ?? [];

/** Guest buckets a venue can host: its own list, else the bucket its capacity falls in. */
export function guestBucketsOf(venue: Venue): string[] {
  if (venue.guestBuckets?.length) return venue.guestBuckets;
  const capacity = Number(venue.capacity);
  if (!Number.isFinite(capacity) || capacity < 0) return [];
  const bucket = GUEST_BUCKETS.find((item) => capacity >= item.min && capacity <= item.max);
  return bucket ? [bucket.key] : [];
}

export const photoCountOf = (venue: Venue): number => venue.photoCount ?? venue.photos?.length ?? 0;

export type VenueFiltersV2State = {
  query: string;
  types: string[];
  area: string;
  nearby: boolean;
  dateFrom: string;
  dateTo: string;
  minGuests: string;
  buckets: string[];
  minimum: string;
  maximum: string;
  settings: string[];
  amenities: string[];
  verifiedOnly: boolean;
  responds: boolean;
  popular: boolean;
  recommended: boolean;
};

export const emptyFiltersV2: VenueFiltersV2State = {
  query: "",
  types: [],
  area: "",
  nearby: false,
  dateFrom: "",
  dateTo: "",
  minGuests: "",
  buckets: [],
  minimum: "",
  maximum: "",
  settings: [],
  amenities: [],
  verifiedOnly: false,
  responds: false,
  popular: false,
  recommended: false,
};

type ListKey = "types" | "buckets" | "settings" | "amenities";

export function matchesFiltersV2(
  venue: Venue,
  bookings: Booking[],
  f: VenueFiltersV2State
): boolean {
  if (!isVenueAvailableForDateRange(venue, bookings, f.dateFrom, f.dateTo)) return false;

  const query = f.query.trim().toLowerCase();
  if (
    query &&
    !`${venue.name ?? ""} ${venue.area ?? ""} ${venue.type ?? ""} ${venue.description ?? ""}`
      .toLowerCase()
      .includes(query)
  ) {
    return false;
  }

  if (f.types.length && !f.types.includes(venue.type)) return false;

  if (
    f.area &&
    venue.area !== f.area &&
    !(f.nearby && nearbyAreas(f.area).includes(venue.area))
  ) {
    return false;
  }

  if (f.minGuests !== "") {
    const needed = Number(f.minGuests);
    if (Number.isFinite(needed) && needed > 0 && !(venue.capacity >= needed)) {
      return false;
    }
  }

  if (f.buckets.length && !guestBucketsOf(venue).some((bucket) => f.buckets.includes(bucket))) {
    return false;
  }

  if (f.minimum !== "" && !(venue.price >= Number(f.minimum))) return false;
  if (f.maximum !== "" && !(venue.price <= Number(f.maximum))) return false;

  if (f.settings.length) {
    const venueSettings = venue.settings?.length
      ? venue.settings
      : venue.setting
      ? [venue.setting]
      : [];
    if (!f.settings.some((selected) => venueSettings.includes(selected as SettingKey))) {
      return false;
    }
  }

  if (f.amenities.length) {
    const venueAmenityTags = extractAmenityTags(venue);
    if (!f.amenities.every((tag) => venueAmenityTags.includes(tag))) {
      return false;
    }
  }

  if (f.verifiedOnly && venue.verified !== true) return false;
  if (f.responds && venue.respondsWithin24h !== true) return false;
  if (f.popular && venue.popular !== true) return false;
  if (f.recommended && venue.recommended !== true) return false;

  return true;
}

export function sortVenuesV2(venues: Venue[], sort: SortKey): Venue[] {
  const rank = (venue: Venue) =>
    (venue.boostStatus === "boosted" ? 4 : 0) +
    (venue.verified ? 2 : 0) +
    (venue.recommended ? 2 : 0) +
    (venue.popular ? 1 : 0);
  const compare: Record<SortKey, (a: Venue, b: Venue) => number> = {
    recommended: (a, b) => rank(b) - rank(a),
    priceLow: (a, b) => (a.price || Infinity) - (b.price || Infinity),
    priceHigh: (a, b) => b.price - a.price,
    capacityHigh: (a, b) => b.capacity - a.capacity,
    capacityLow: (a, b) => (a.capacity || Infinity) - (b.capacity || Infinity),
    name: (a, b) => (a.name ?? "").localeCompare(b.name ?? ""),
  };
  return venues
    .map((venue, index) => ({ venue, index }))
    .sort((a, b) => compare[sort](a.venue, b.venue) || a.index - b.index)
    .map((item) => item.venue);
}

/** Serialize venue filter state and sort order into a URL query string (without leading `?`). */
export function filtersToSearchParams(
  filters: Partial<VenueFiltersV2State>,
  sort?: SortKey
): string {
  const params = new URLSearchParams();
  if (filters.query?.trim()) params.set("q", filters.query.trim());
  if (filters.area?.trim()) params.set("area", filters.area.trim());
  if (filters.nearby) params.set("nearby", "1");
  if (filters.dateFrom) params.set("date", filters.dateFrom);
  if (filters.dateTo) params.set("dateTo", filters.dateTo);
  if (filters.minGuests?.trim()) params.set("guests", filters.minGuests.trim());
  if (filters.buckets?.length) params.set("buckets", filters.buckets.join(","));
  if (filters.types?.length) params.set("types", filters.types.join(","));
  if (filters.minimum?.trim()) params.set("min", filters.minimum.trim());
  if (filters.maximum?.trim()) params.set("max", filters.maximum.trim());
  if (filters.settings?.length) params.set("settings", filters.settings.join(","));
  if (filters.amenities?.length) params.set("amenities", filters.amenities.join(","));
  if (filters.verifiedOnly) params.set("verified", "1");
  if (filters.responds) params.set("responds", "1");
  if (filters.popular) params.set("popular", "1");
  if (filters.recommended) params.set("recommended", "1");
  if (sort && sort !== "recommended") params.set("sort", sort);
  return params.toString();
}

/** Parse URL search params back into partial venue filter state and optional sort order. */
export function searchParamsToFilters(
  params: Pick<URLSearchParams, "get">
): { filters: Partial<VenueFiltersV2State>; sort?: SortKey } {
  const filters: Partial<VenueFiltersV2State> = {};
  const splitList = (raw: string | null) =>
    raw
      ? raw
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      : [];

  const q = params.get("q");
  if (q) filters.query = q;
  const area = params.get("area");
  if (area) filters.area = area;
  if (params.get("nearby") === "1" || params.get("nearby") === "true") filters.nearby = true;
  const date = params.get("date");
  if (date) filters.dateFrom = date;
  const dateTo = params.get("dateTo");
  if (dateTo) filters.dateTo = dateTo;
  const guests = params.get("guests");
  if (guests) filters.minGuests = guests;
  const buckets = splitList(params.get("buckets"));
  if (buckets.length) filters.buckets = buckets;
  const types = splitList(params.get("types"));
  if (types.length) filters.types = types;
  const min = params.get("min");
  if (min) filters.minimum = min;
  const max = params.get("max");
  if (max) filters.maximum = max;
  const settings = splitList(params.get("settings"));
  if (settings.length) filters.settings = settings;
  const amenities = splitList(params.get("amenities"));
  if (amenities.length) filters.amenities = amenities;
  if (params.get("verified") === "1" || params.get("verified") === "true") {
    filters.verifiedOnly = true;
  }
  if (params.get("responds") === "1" || params.get("responds") === "true") {
    filters.responds = true;
  }
  if (params.get("popular") === "1" || params.get("popular") === "true") {
    filters.popular = true;
  }
  if (params.get("recommended") === "1" || params.get("recommended") === "true") {
    filters.recommended = true;
  }

  const rawSort = params.get("sort");
  const sort =
    rawSort && (SORT_KEYS as string[]).includes(rawSort) ? (rawSort as SortKey) : undefined;

  return { filters, sort };
}

export function countActiveFilters(f: VenueFiltersV2State): number {
  return (
    [
      f.query.trim(),
      f.area,
      f.dateFrom || f.dateTo,
      f.minGuests.trim(),
      f.minimum.trim(),
      f.maximum.trim(),
      f.verifiedOnly,
      f.responds,
      f.popular,
      f.recommended,
    ].filter(Boolean).length +
    f.types.length +
    f.buckets.length +
    f.settings.length +
    f.amenities.length
  );
}

export function useVenueFiltersV2(
  venues: Venue[],
  bookings: Booking[],
  initial?: Partial<VenueFiltersV2State>,
  initialSort: SortKey = "recommended"
) {
  const [filters, setFilters] = useState<VenueFiltersV2State>({
    ...emptyFiltersV2,
    ...initial,
  });
  const [sort, setSort] = useState<SortKey>(initialSort);
  const [view, setView] = useState<ViewMode>("images");

  const update = useCallback(
    <K extends keyof VenueFiltersV2State>(key: K, value: VenueFiltersV2State[K]) =>
      setFilters((current) => ({ ...current, [key]: value })),
    []
  );

  const toggle = useCallback((key: ListKey, value: string) => {
    setFilters((current) => {
      const list = current[key];
      return {
        ...current,
        [key]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value],
      };
    });
  }, []);

  const clear = useCallback(() => setFilters(emptyFiltersV2), []);

  const areas = useMemo(
    () => Array.from(new Set(venues.map((venue) => venue.area).filter(Boolean))).sort(),
    [venues]
  );
  const types = useMemo(
    () => Array.from(new Set(venues.map((venue) => venue.type).filter(Boolean))),
    [venues]
  );
  const results = useMemo(
    () => sortVenuesV2(venues.filter((venue) => matchesFiltersV2(venue, bookings, filters)), sort),
    [venues, bookings, filters, sort]
  );
  const activeCount = useMemo(() => countActiveFilters(filters), [filters]);

  return {
    filters,
    setFilters,
    update,
    toggle,
    clear,
    areas,
    types,
    results,
    activeCount,
    sort,
    setSort,
    view,
    setView,
  };
}

export type VenueFiltersV2Controller = ReturnType<typeof useVenueFiltersV2>;
