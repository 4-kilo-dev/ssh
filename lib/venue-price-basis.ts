export type VenuePriceUnit = "day" | "slot" | "event" | "guest";

export interface HallPriceInput {
  pricePerDayEtb?: number | null;
  morningPriceEtb?: number | null;
  eveningPriceEtb?: number | null;
}

export interface PackagePriceInput {
  priceEtb?: number | null;
  pricingModel?: "flat" | "per_guest" | string | null;
  minGuests?: number | null;
  isActive?: boolean | null;
}

export interface VenuePriceBasis {
  minPriceEtb: number;
  priceUnit: VenuePriceUnit;
  minPerGuestEtb: number | null;
  minPerGuestMinGuests: number | null;
}

export function computeVenuePriceBasis(params: {
  startingPriceEtb?: number | null;
  halls: ReadonlyArray<HallPriceInput>;
  packages: ReadonlyArray<PackagePriceInput>;
}): VenuePriceBasis {
  const { startingPriceEtb, halls, packages } = params;

  let minHallDay = Infinity;
  let minHallSlot = Infinity;
  for (const h of halls) {
    const day = Number(h.pricePerDayEtb ?? 0);
    const morning = Number(h.morningPriceEtb ?? 0);
    const evening = Number(h.eveningPriceEtb ?? 0);
    if (day > 0 && day < minHallDay) minHallDay = day;
    if (morning > 0 && morning < minHallSlot) minHallSlot = morning;
    if (evening > 0 && evening < minHallSlot) minHallSlot = evening;
  }

  let minFlatPkg = Infinity;
  let minPerGuest = Infinity;
  let minPerGuestMinGuests: number | null = null;

  for (const pkg of packages) {
    if (pkg.isActive === false) continue;
    const price = Number(pkg.priceEtb ?? 0);
    if (!(price > 0)) continue;
    if (pkg.pricingModel === "per_guest") {
      if (price < minPerGuest) {
        minPerGuest = price;
        minPerGuestMinGuests =
          typeof pkg.minGuests === "number" && pkg.minGuests > 0 ? pkg.minGuests : null;
      }
    } else if (price < minFlatPkg) {
      minFlatPkg = price;
    }
  }

  const baseVenueStarting =
    typeof startingPriceEtb === "number" && startingPriceEtb > 0 ? startingPriceEtb : Infinity;

  const minHallOrFlat = Math.min(minHallDay, minHallSlot, minFlatPkg);

  if (Number.isFinite(minHallOrFlat)) {
    let priceUnit: VenuePriceUnit = "event";
    if (minHallSlot === minHallOrFlat && minHallSlot < minHallDay) {
      priceUnit = "slot";
    } else if (minHallDay === minHallOrFlat) {
      priceUnit = "day";
    }
    return {
      minPriceEtb: minHallOrFlat,
      priceUnit,
      minPerGuestEtb: Number.isFinite(minPerGuest) ? minPerGuest : null,
      minPerGuestMinGuests,
    };
  }

  if (Number.isFinite(baseVenueStarting)) {
    return {
      minPriceEtb: baseVenueStarting,
      priceUnit: "event",
      minPerGuestEtb: Number.isFinite(minPerGuest) ? minPerGuest : null,
      minPerGuestMinGuests,
    };
  }

  if (Number.isFinite(minPerGuest)) {
    return {
      minPriceEtb: minPerGuest,
      priceUnit: "guest",
      minPerGuestEtb: minPerGuest,
      minPerGuestMinGuests,
    };
  }

  return {
    minPriceEtb: 0,
    priceUnit: "event",
    minPerGuestEtb: null,
    minPerGuestMinGuests: null,
  };
}

export function formatPriceUnitSuffix(unit?: VenuePriceUnit): string {
  switch (unit) {
    case "day":
      return "/ day";
    case "slot":
      return "/ slot";
    case "guest":
      return "/ guest";
    default:
      return "/ event";
  }
}
