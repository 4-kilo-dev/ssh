export const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;
const ADDIS_TIME_ZONE = "Africa/Addis_Ababa";

/**
 * Returns today's date in Addis Ababa (UTC+3, no DST) as `YYYY-MM-DD`.
 */
export function todayInAddis(now: Date = new Date()): string {
  return new Date(now.getTime() + EAT_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Converts an ISO timestamp or Date to its Addis Ababa (`YYYY-MM-DD`) calendar date key.
 * Returns an empty string for invalid inputs.
 */
export function toAddisDateKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() + EAT_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Adds whole days to a `YYYY-MM-DD` date string without local-timezone drift.
 */
export function shiftAddisDate(dateStr: string, offsetDays: number): string {
  const base = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return dateStr;
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return base.toISOString().slice(0, 10);
}

/**
 * Returns the first day of the month (`YYYY-MM-01`) for a `YYYY-MM-DD` date string.
 */
export function monthStartOf(dateStr: string): string {
  return `${dateStr.slice(0, 7)}-01`;
}

/**
 * Returns inclusive `{ from, to }` `YYYY-MM-DD` bounds for the month of `monthCursor`.
 */
export function monthRangeOf(monthCursor: string): { from: string; to: string } {
  const prefix = monthCursor.slice(0, 7);
  const [year, monthNumber] = prefix.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return {
    from: `${prefix}-01`,
    to: `${prefix}-${String(lastDay).padStart(2, "0")}`,
  };
}

/**
 * Builds a UTC ISO string from an Addis Ababa wall-clock date (`YYYY-MM-DD`) and time (`HH:MM`).
 */
export function buildAddisIso(dateStr: string, hhmm: string): string {
  return new Date(`${dateStr.slice(0, 10)}T${hhmm}:00+03:00`).toISOString();
}

/**
 * Formats a date/timestamp for display in `Africa/Addis_Ababa` (e.g. `Dec 27, 2026`).
 */
export function formatAddisDateShort(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString([], {
    timeZone: ADDIS_TIME_ZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Formats a time for display in `Africa/Addis_Ababa` (e.g. `02:00 PM`).
 */
export function formatAddisTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], {
    timeZone: ADDIS_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  });
}
