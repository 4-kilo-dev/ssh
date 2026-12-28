export interface PackageRuleLike {
  id?: string | null;
  hallId?: string | null;
  name: string;
  minGuests?: number | null;
  maxGuests?: number | null;
}

export interface HallRuleLike {
  id: string;
  name: string;
  capacity: number;
}

export function filterPackagesForHall<T extends PackageRuleLike>(
  packages: ReadonlyArray<T>,
  hall: HallRuleLike | null | undefined
): T[] {
  if (!hall) return [...packages];
  return packages.filter((pkg) => {
    if (pkg.hallId && pkg.hallId !== hall.id) return false;
    if (typeof pkg.minGuests === "number" && pkg.minGuests > 0 && pkg.minGuests > hall.capacity) {
      return false;
    }
    return true;
  });
}

export interface GuestValidationResult {
  valid: boolean;
  error: string | null;
  minAllowed: number;
  maxAllowed: number;
  outOfPackageRange: boolean;
  overHallCapacity: boolean;
}

export function validateGuestCountForSelection(params: {
  guests: number;
  hall?: HallRuleLike | null;
  pkg?: PackageRuleLike | null;
  fallbackMaxCapacity?: number;
}): GuestValidationResult {
  const { guests, hall, pkg, fallbackMaxCapacity = 1000 } = params;
  const hallMax = hall && hall.capacity > 0 ? hall.capacity : fallbackMaxCapacity;
  const pkgMin = typeof pkg?.minGuests === "number" && pkg.minGuests > 0 ? pkg.minGuests : null;
  const pkgMax = typeof pkg?.maxGuests === "number" && pkg.maxGuests > 0 ? pkg.maxGuests : null;

  const minAllowed = pkgMin ?? 1;
  const maxAllowed = pkgMax !== null ? Math.min(hallMax, pkgMax) : hallMax;

  if (!Number.isFinite(guests) || !Number.isInteger(guests) || guests < 1) {
    return {
      valid: false,
      error: "Enter a valid whole number of guests (at least 1).",
      minAllowed,
      maxAllowed,
      outOfPackageRange: false,
      overHallCapacity: false,
    };
  }

  if (guests > hallMax) {
    const hallLabel = hall?.name ? `${hall.name} capacity` : "venue capacity";
    return {
      valid: false,
      error: `Exceeds ${hallLabel} (max ${hallMax} guests).`,
      minAllowed,
      maxAllowed,
      outOfPackageRange: false,
      overHallCapacity: true,
    };
  }

  if (pkgMin !== null && guests < pkgMin) {
    const pkgName = pkg?.name || "This package";
    return {
      valid: false,
      error: `${pkgName} requires at least ${pkgMin} guests. Choose Standard Hall Reservation or increase guests.`,
      minAllowed,
      maxAllowed,
      outOfPackageRange: true,
      overHallCapacity: false,
    };
  }

  if (pkgMax !== null && guests > pkgMax) {
    const pkgName = pkg?.name || "This package";
    return {
      valid: false,
      error: `${pkgName} supports up to ${pkgMax} guests.`,
      minAllowed,
      maxAllowed,
      outOfPackageRange: true,
      overHallCapacity: false,
    };
  }

  return {
    valid: true,
    error: null,
    minAllowed,
    maxAllowed,
    outOfPackageRange: false,
    overHallCapacity: false,
  };
}

export function formatGuestRangeHint(params: {
  hall?: HallRuleLike | null;
  pkg?: PackageRuleLike | null;
  fallbackMaxCapacity?: number;
}): string {
  const { hall, pkg, fallbackMaxCapacity = 1000 } = params;
  const hallMax = hall && hall.capacity > 0 ? hall.capacity : fallbackMaxCapacity;
  const pkgMin = typeof pkg?.minGuests === "number" && pkg.minGuests > 0 ? pkg.minGuests : null;
  const pkgMax = typeof pkg?.maxGuests === "number" && pkg.maxGuests > 0 ? pkg.maxGuests : null;
  const minAllowed = pkgMin ?? 1;
  const maxAllowed = pkgMax !== null ? Math.min(hallMax, pkgMax) : hallMax;

  if (pkgMin !== null && minAllowed <= maxAllowed) {
    return `Fits ${minAllowed.toLocaleString()}–${maxAllowed.toLocaleString()} guests (${hall?.name || "Space"} max ${hallMax.toLocaleString()} · package min ${pkgMin.toLocaleString()})`;
  }
  if (pkgMax !== null && pkgMax < hallMax) {
    return `Fits up to ${maxAllowed.toLocaleString()} guests for this package (${hall?.name || "Space"} max ${hallMax.toLocaleString()})`;
  }
  return `Max ${hallMax.toLocaleString()} guests for ${hall?.name || "this venue"}`;
}
