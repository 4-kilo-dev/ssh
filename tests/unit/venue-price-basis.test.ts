import { describe, expect, it } from "vitest";
import { computeVenuePriceBasis, formatPriceUnitSuffix } from "@/lib/venue-price-basis";
import { matchesFiltersV2, emptyFiltersV2 } from "@/lib/venue-filters-v2";
import type { Venue } from "@/lib/mock-data";

describe("venue price basis and budget filtering", () => {
  it("keeps hall slot rates separate from per-guest catering packages", () => {
    const basis = computeVenuePriceBasis({
      startingPriceEtb: 280000,
      halls: [
        { pricePerDayEtb: 75000, morningPriceEtb: 45000, eveningPriceEtb: 55000 },
      ],
      packages: [
        { priceEtb: 2400, pricingModel: "per_guest", minGuests: 40, isActive: true },
      ],
    });

    expect(basis.minPriceEtb).toBe(45000);
    expect(basis.priceUnit).toBe("slot");
    expect(basis.minPerGuestEtb).toBe(2400);
    expect(basis.minPerGuestMinGuests).toBe(40);
    expect(formatPriceUnitSuffix(basis.priceUnit)).toBe("/ slot");

    const venue: Venue = {
      id: "v1",
      name: "Skylight Grand Hotel",
      area: "Bole",
      type: "Hotel ballroom",
      capacity: 1200,
      price: basis.minPriceEtb,
      priceUnit: basis.priceUnit,
      minPerGuestEtb: basis.minPerGuestEtb,
      minPerGuestMinGuests: basis.minPerGuestMinGuests,
      description: "",
      amenities: [],
      packages: [],
      imageLabel: "Skylight",
    };

    expect(
      matchesFiltersV2(venue, [], { ...emptyFiltersV2, maximum: "2500" })
    ).toBe(false);
    expect(
      matchesFiltersV2(venue, [], { ...emptyFiltersV2, maximum: "50000" })
    ).toBe(true);
  });

  it("uses daily unit when daily rate is the lowest hall rate", () => {
    const basis = computeVenuePriceBasis({
      startingPriceEtb: 280000,
      halls: [{ pricePerDayEtb: 75000, morningPriceEtb: null, eveningPriceEtb: null }],
      packages: [],
    });
    expect(basis.minPriceEtb).toBe(75000);
    expect(basis.priceUnit).toBe("day");
  });

  it("falls back to guest unit only when no hall or flat starting rate exists", () => {
    const basis = computeVenuePriceBasis({
      startingPriceEtb: 0,
      halls: [],
      packages: [{ priceEtb: 2400, pricingModel: "per_guest", minGuests: 40, isActive: true }],
    });
    expect(basis.minPriceEtb).toBe(2400);
    expect(basis.priceUnit).toBe("guest");
  });
});
