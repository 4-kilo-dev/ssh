export type HoldPreset = "morning" | "evening" | "fullDay" | "custom";
export type BookingFilter = "pending" | "upcoming" | "past" | "cancelled" | "all";
export type SheetRange = "14d" | "month" | "busy";

export const HOLD_PRESETS: ReadonlyArray<{
  key: Exclude<HoldPreset, "custom">;
  label: string;
  hours: string;
  start: string;
  end: string;
}> = [
  { key: "morning", label: "Morning", hours: "08:00 – 14:00", start: "08:00", end: "14:00" },
  { key: "evening", label: "Evening", hours: "15:00 – 22:00", start: "15:00", end: "22:00" },
  { key: "fullDay", label: "Full Day", hours: "08:00 – 22:00", start: "08:00", end: "22:00" },
];

export function formatEthiopianShort(dateStr: string): string {
  const date = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("am-ET-u-ca-ethiopic", {
    day: "numeric",
    month: "short",
  }).format(date);
}

export function formatMonthHeading(monthCursor: string): { gregorian: string; ethiopian: string } {
  const date = new Date(`${monthCursor}T12:00:00Z`);
  return {
    gregorian: date.toLocaleDateString([], { month: "long", year: "numeric", timeZone: "UTC" }),
    ethiopian: new Intl.DateTimeFormat("am-ET-u-ca-ethiopic", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(date),
  };
}

export function formatSheetDateHeading(dateStr: string): string {
  const date = new Date(`${dateStr}T12:00:00Z`);
  return date.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function shiftMonth(monthCursor: string, offset: number): string {
  const [y, m] = monthCursor.slice(0, 7).split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1 + offset, 1));
  return next.toISOString().slice(0, 10);
}

export function cellStatusInfo(free?: { morning: boolean; evening: boolean; fullDay: boolean }) {
  if (!free) return { cls: "is-unknown", label: "—" };
  if (free.fullDay) return { cls: "is-open", label: "Open" };
  if (free.morning && !free.evening) return { cls: "is-partial", label: "AM free" };
  if (!free.morning && free.evening) return { cls: "is-partial", label: "PM free" };
  if (!free.morning && !free.evening) return { cls: "is-booked", label: "Booked" };
  return { cls: "is-partial", label: "Partial" };
}
