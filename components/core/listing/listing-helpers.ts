import type React from "react";

export type VenueCalendarSlotProps = {
  selectedDate: string;
  onSelectDate: (date: string) => void;
  heldDates: string[];
  venueId: string;
};

export interface VenueHallDetailItem {
  id: string;
  name: string;
  capacity: number;
  setting?: "indoor" | "covered-outdoor" | "uncovered-outdoor";
  notes?: string | null;
  pricePerDayEtb: number;
  morningPriceEtb?: number | null;
  eveningPriceEtb?: number | null;
  photos?: string[] | null;
}

export interface PublicAvailabilityHall {
  hallId: string;
  free?: { fullDay: boolean; morning: boolean; evening: boolean };
  fullDay?: boolean;
  morning?: boolean;
  evening?: boolean;
}

export interface PublicAvailabilityDay {
  date: string;
  halls: PublicAvailabilityHall[];
}

export interface ListingPackageItem {
  id?: string;
  hallId?: string | null;
  name: string;
  price: number;
  description: string;
  pricingModel?: "flat" | "per_guest";
}

export interface ListingFaqItem {
  id: string;
  question: string;
  answer: string;
}

export function readHallFree(entry: PublicAvailabilityHall | undefined) {
  const source = entry?.free ?? entry;
  return {
    fullDay: Boolean(source?.fullDay),
    morning: Boolean(source?.morning),
    evening: Boolean(source?.evening),
  };
}

export function hallSettingLabel(setting?: VenueHallDetailItem["setting"]) {
  if (setting === "covered-outdoor") return "Covered outdoor";
  if (setting === "uncovered-outdoor") return "Uncovered outdoor";
  return "Indoor";
}

export function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
}

export function computeDepositAmount(
  total: number,
  depositType: "percentage" | "fixed",
  depositValue: number
): number {
  if (total <= 0) return 0;
  return depositType === "fixed"
    ? Math.min(total, depositValue)
    : Math.round((total * depositValue) / 100);
}
