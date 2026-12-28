import { describe, expect, it } from "vitest";
import {
  filterPackagesForHall,
  formatGuestRangeHint,
  validateGuestCountForSelection,
} from "@/lib/booking-package-rules";

const boardroom = { id: "hall-board", name: "Bole Executive Boardroom", capacity: 60 };
const ballroom = { id: "hall-imperial", name: "Imperial Ballroom", capacity: 1200 };

const packages = [
  {
    id: "pkg-wedding",
    hallId: "hall-imperial",
    name: "Imperial Wedding Banquet",
    minGuests: 300,
    maxGuests: 1200,
  },
  {
    id: "pkg-summit",
    hallId: null,
    name: "International Summit & Coffee Breaks",
    minGuests: 40,
    maxGuests: 1000,
  },
];

describe("booking package rules", () => {
  it("excludes ballroom-only and oversized packages from a 60-seat boardroom", () => {
    const allowedForBoardroom = filterPackagesForHall(packages, boardroom);
    expect(allowedForBoardroom.map((p) => p.id)).toEqual(["pkg-summit"]);

    const allowedForBallroom = filterPackagesForHall(packages, ballroom);
    expect(allowedForBallroom.map((p) => p.id)).toEqual(["pkg-wedding", "pkg-summit"]);
  });

  it("enforces the 39 / 40 / 60 / 61 boardroom matrix for a 40–1,000 package", () => {
    const summit = packages[1];

    const g39 = validateGuestCountForSelection({ guests: 39, hall: boardroom, pkg: summit });
    expect(g39.valid).toBe(false);
    expect(g39.outOfPackageRange).toBe(true);
    expect(g39.error).toContain("at least 40");

    const g40 = validateGuestCountForSelection({ guests: 40, hall: boardroom, pkg: summit });
    expect(g40.valid).toBe(true);
    expect(g40.error).toBeNull();

    const g60 = validateGuestCountForSelection({ guests: 60, hall: boardroom, pkg: summit });
    expect(g60.valid).toBe(true);
    expect(g60.error).toBeNull();

    const g61 = validateGuestCountForSelection({ guests: 61, hall: boardroom, pkg: summit });
    expect(g61.valid).toBe(false);
    expect(g61.overHallCapacity).toBe(true);
    expect(g61.error).toContain("max 60");
  });

  it("formats the effective valid range hint", () => {
    expect(formatGuestRangeHint({ hall: boardroom, pkg: packages[1] })).toBe(
      "Fits 40–60 guests (Bole Executive Boardroom max 60 · package min 40)"
    );
  });
});
