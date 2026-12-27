import { describe, expect, it } from "vitest";
import type { Booking, Venue } from "@/lib/mock-data";
import {
  emptyFiltersV2,
  extractAmenityTags,
  filtersToSearchParams,
  matchesFiltersV2,
  searchParamsToFilters,
} from "@/lib/venue-filters-v2";

function makeVenue(overrides: Partial<Venue> = {}): Venue {
  return {
    id: "v-1",
    name: "Skylight Ballroom",
    area: "Bole / Edna Mall",
    type: "Hotel ballroom",
    capacity: 500,
    price: 180000,
    description: "Grand ballroom in the heart of Bole",
    amenities: ["Parking for 60 cars", "Dedicated Catering Staff", "Wi-Fi", "Backup generator"],
    packages: [],
    imageLabel: "Skylight Ballroom",
    verified: true,
    settings: ["indoor", "covered-outdoor"],
    setting: "indoor",
    ...overrides,
  };
}

describe("Landing & Venue Filters v2", () => {
  it("extracts normalized amenity tags from free-text DB amenities", () => {
    const tags = extractAmenityTags({
      amenities: [
        "Parking for 60 cars",
        "Dedicated Catering Staff",
        "Wi-Fi",
        "Backup generator",
        "Bridal changing room",
        "Stage and sound system",
      ],
      amenityTags: ["bar"],
    });

    expect(tags).toContain("bar");
    expect(tags).toContain("parking");
    expect(tags).toContain("catering");
    expect(tags).toContain("wifi");
    expect(tags).toContain("backup-generator");
    expect(tags).toContain("get-ready-rooms");
    expect(tags).toContain("rentals");
  });

  it("matches multi-hall settings, minGuests, verifiedOnly, area + nearby, budget, and dates", () => {
    const venue = makeVenue();
    const bookings: Booking[] = [
      {
        id: "b-1",
        venueId: "v-1",
        customer: "Test Host",
        eventDate: "2027-01-20",
        guests: 300,
        packageName: "Full Day",
        total: 180000,
        deposit: 45000,
        status: "Confirmed",
        createdAt: "2026-12-01",
        source: "Platform",
      },
    ];

    // Multi-hall setting matches covered-outdoor even though primary setting is indoor
    expect(
      matchesFiltersV2(venue, bookings, {
        ...emptyFiltersV2,
        settings: ["covered-outdoor"],
      })
    ).toBe(true);
    expect(
      matchesFiltersV2(venue, bookings, {
        ...emptyFiltersV2,
        settings: ["uncovered-outdoor"],
      })
    ).toBe(false);

    // minGuests
    expect(
      matchesFiltersV2(venue, bookings, { ...emptyFiltersV2, minGuests: "400" })
    ).toBe(true);
    expect(
      matchesFiltersV2(venue, bookings, { ...emptyFiltersV2, minGuests: "600" })
    ).toBe(false);

    // verifiedOnly
    expect(
      matchesFiltersV2(makeVenue({ verified: false }), bookings, {
        ...emptyFiltersV2,
        verifiedOnly: true,
      })
    ).toBe(false);

    // Nearby area matching (Atlas is nearby Bole / Edna Mall)
    expect(
      matchesFiltersV2(venue, bookings, {
        ...emptyFiltersV2,
        area: "Atlas",
        nearby: false,
      })
    ).toBe(false);
    expect(
      matchesFiltersV2(venue, bookings, {
        ...emptyFiltersV2,
        area: "Atlas",
        nearby: true,
      })
    ).toBe(true);

    // Budget range
    expect(
      matchesFiltersV2(venue, bookings, {
        ...emptyFiltersV2,
        minimum: "100000",
        maximum: "250000",
      })
    ).toBe(true);
    expect(
      matchesFiltersV2(venue, bookings, {
        ...emptyFiltersV2,
        maximum: "100000",
      })
    ).toBe(false);

    // Date availability against confirmed booking
    expect(
      matchesFiltersV2(venue, bookings, {
        ...emptyFiltersV2,
        dateFrom: "2027-01-20",
      })
    ).toBe(false);
    expect(
      matchesFiltersV2(venue, bookings, {
        ...emptyFiltersV2,
        dateFrom: "2027-01-25",
      })
    ).toBe(true);

    // Derived amenity filter
    expect(
      matchesFiltersV2(venue, bookings, {
        ...emptyFiltersV2,
        amenities: ["parking", "backup-generator"],
      })
    ).toBe(true);
  });

  it("round-trips filters and sort order through URL search params", () => {
    const query = filtersToSearchParams(
      {
        query: "sky",
        area: "Bole / Edna Mall",
        nearby: true,
        dateFrom: "2027-02-14",
        dateTo: "2027-02-15",
        minGuests: "300",
        buckets: ["200-399", "400-699"],
        types: ["Hotel ballroom", "Wedding hall"],
        minimum: "100000",
        maximum: "300000",
        settings: ["indoor"],
        amenities: ["parking", "wifi"],
        verifiedOnly: true,
        responds: true,
      },
      "priceLow"
    );

    const parsed = searchParamsToFilters(new URLSearchParams(query));
    expect(parsed.sort).toBe("priceLow");
    expect(parsed.filters).toEqual({
      query: "sky",
      area: "Bole / Edna Mall",
      nearby: true,
      dateFrom: "2027-02-14",
      dateTo: "2027-02-15",
      minGuests: "300",
      buckets: ["200-399", "400-699"],
      types: ["Hotel ballroom", "Wedding hall"],
      minimum: "100000",
      maximum: "300000",
      settings: ["indoor"],
      amenities: ["parking", "wifi"],
      verifiedOnly: true,
      responds: true,
    });
  });
});
