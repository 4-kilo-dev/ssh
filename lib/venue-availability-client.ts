import { useEffect, useState } from "react";
import { MAX_CALENDAR_DAYS } from "@/lib/calendar-limits";

const DAY_MS = 24 * 3600 * 1000;

function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Loads availability for `lookaheadDays` starting at `from`, splitting the
 * request into windows the API accepts. Returns null if any window fails.
 */
export async function fetchVenueAvailabilityDays<T = unknown>(
  venueId: string,
  from: string,
  lookaheadDays: number
): Promise<T[] | null> {
  const windows: Array<[string, string]> = [];
  for (let offset = 0; offset <= lookaheadDays; offset += MAX_CALENDAR_DAYS) {
    const end = Math.min(offset + MAX_CALENDAR_DAYS - 1, lookaheadDays);
    windows.push([shiftDate(from, offset), shiftDate(from, end)]);
  }

  const responses = await Promise.all(
    windows.map(([start, end]) =>
      fetch(`/api/venues/${encodeURIComponent(venueId)}/availability?from=${start}&to=${end}`)
    )
  );
  if (responses.some((res) => !res.ok)) return null;
  const bodies = await Promise.all(responses.map((res) => res.json()));
  return bodies.flatMap((body) => (Array.isArray(body.days) ? (body.days as T[]) : []));
}

/** Ids of venues with no free slot in the chosen date range (real server bookings). */
export function useFullyBookedVenueIds(dateFrom: string, dateTo: string): ReadonlySet<string> {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    const from = dateFrom || dateTo;
    if (!from) {
      setIds(new Set());
      return;
    }
    let cancelled = false;
    const query = new URLSearchParams({ from, to: dateTo || from });
    fetch(`/api/venues/availability?${query}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) setIds(new Set(Array.isArray(data?.fullyBookedVenueIds) ? data.fullyBookedVenueIds : []));
      })
      .catch(() => {
        if (!cancelled) setIds(new Set());
      });
    return () => {
      cancelled = true;
    };
  }, [dateFrom, dateTo]);

  return ids;
}
