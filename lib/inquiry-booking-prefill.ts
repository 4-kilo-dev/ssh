import { filterPackagesForHall } from "@/lib/booking-package-rules";

export type BookingSlotOption = "full_day" | "morning" | "evening";

export const BOOKING_SLOT_HOURS: Record<
  BookingSlotOption,
  { startTime: string; endTime: string; startHour: string; endHour: string }
> = {
  full_day: { startTime: "09:00", endTime: "22:00", startHour: "9", endHour: "22" },
  morning: { startTime: "08:00", endTime: "14:00", startHour: "8", endHour: "14" },
  evening: { startTime: "15:00", endTime: "22:00", startHour: "15", endHour: "22" },
};

export interface PrefillHall {
  id: string;
  name: string;
  capacity?: number;
}

export interface PrefillPackage {
  id: string;
  hallId?: string | null;
  name: string;
  minGuests?: number | null;
  maxGuests?: number | null;
}

export interface VenueBookingPrefillResult {
  hallId: string;
  packageId: string;
  date: string;
  startHour: string;
  endHour: string;
  guests: string;
  hallMatched: boolean;
  hasValidEventDate: boolean;
  canAutoStartDeposit: boolean;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseBullet(text: string, label: string): string | null {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?:^|\\n)\\s*[•\\-*]?\\s*${escaped}:\\s*(.+)`, "i");
  const match = text.match(re);
  return match?.[1]?.trim() || null;
}

function parseHourString(raw?: string | null): string | null {
  if (!raw) return null;
  const match = raw.trim().match(/^(\d{1,2})/);
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isInteger(num) || num < 0 || num > 23) return null;
  return String(num);
}

function parseTimeSlotRange(raw: string | null): { startHour: string; endHour: string } | null {
  if (!raw) return null;
  const rangeMatch = raw.match(/(\d{1,2}):\d{2}\s*[–\-to]+\s*(\d{1,2}):\d{2}/i);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    if (
      Number.isInteger(start) &&
      Number.isInteger(end) &&
      start >= 0 &&
      end <= 23 &&
      end > start
    ) {
      return { startHour: String(start), endHour: String(end) };
    }
  }
  const low = raw.toLowerCase();
  if (low.includes("morning")) {
    return {
      startHour: BOOKING_SLOT_HOURS.morning.startHour,
      endHour: BOOKING_SLOT_HOURS.morning.endHour,
    };
  }
  if (low.includes("evening")) {
    return {
      startHour: BOOKING_SLOT_HOURS.evening.startHour,
      endHour: BOOKING_SLOT_HOURS.evening.endHour,
    };
  }
  if (low.includes("full day") || low.includes("full_day")) {
    return {
      startHour: BOOKING_SLOT_HOURS.full_day.startHour,
      endHour: BOOKING_SLOT_HOURS.full_day.endHour,
    };
  }
  return null;
}

export function parseVenueBookingPrefill(input: {
  conversation: {
    eventDate?: string | null;
    eventStartTime?: string | null;
    eventEndTime?: string | null;
    guestCount?: number | null;
  };
  messages: ReadonlyArray<{ content?: string | null }>;
  halls: ReadonlyArray<PrefillHall>;
  packages: ReadonlyArray<PrefillPackage>;
  todayKey: string;
}): VenueBookingPrefillResult {
  const detailsMsg =
    input.messages.find(
      (m) => typeof m.content === "string" && m.content.includes("Booking Request Details:")
    )?.content ?? null;

  const bulletHall = detailsMsg ? parseBullet(detailsMsg, "Hall / Space") : null;
  const bulletSlot = detailsMsg ? parseBullet(detailsMsg, "Time Slot") : null;
  const bulletPkg = detailsMsg ? parseBullet(detailsMsg, "Package") : null;
  const bulletDate = detailsMsg ? parseBullet(detailsMsg, "Event date") : null;
  const bulletGuests = detailsMsg ? parseBullet(detailsMsg, "Guests") : null;

  const rawDate = (input.conversation.eventDate || bulletDate || "").trim();
  const hasValidEventDate = DATE_RE.test(rawDate) && rawDate >= input.todayKey;
  const date = hasValidEventDate ? rawDate : "";

  let guests = "";
  if (
    typeof input.conversation.guestCount === "number" &&
    Number.isFinite(input.conversation.guestCount) &&
    input.conversation.guestCount > 0
  ) {
    guests = String(Math.floor(input.conversation.guestCount));
  } else if (bulletGuests) {
    const parsed = parseInt(bulletGuests.replace(/[^\d]/g, ""), 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      guests = String(parsed);
    }
  }

  const convStart = parseHourString(input.conversation.eventStartTime);
  const convEnd = parseHourString(input.conversation.eventEndTime);
  const slotRange = parseTimeSlotRange(bulletSlot);

  let startHour = "10";
  let endHour = "18";
  if (convStart && convEnd && Number(convEnd) > Number(convStart)) {
    startHour = convStart;
    endHour = convEnd;
  } else if (slotRange) {
    startHour = slotRange.startHour;
    endHour = slotRange.endHour;
  }

  let matchedHall: PrefillHall | null = null;
  let hallMatched = false;
  if (bulletHall) {
    const target = bulletHall.toLowerCase();
    matchedHall = input.halls.find((h) => h.name.trim().toLowerCase() === target) ?? null;
    if (matchedHall) hallMatched = true;
  }
  if (!matchedHall && input.halls.length === 1) {
    matchedHall = input.halls[0];
    hallMatched = true;
  }
  const hallId = matchedHall?.id ?? input.halls[0]?.id ?? "";

  let packageId = "";
  if (
    bulletPkg &&
    bulletPkg.toLowerCase() !== "standard hall reservation" &&
    matchedHall
  ) {
    const compatible = filterPackagesForHall(
      input.packages,
      {
        id: matchedHall.id,
        name: matchedHall.name,
        capacity: matchedHall.capacity ?? Number.MAX_SAFE_INTEGER,
      }
    );
    const targetPkg = bulletPkg.toLowerCase();
    const matchedPkg = compatible.find((p) => p.name.trim().toLowerCase() === targetPkg);
    if (matchedPkg) packageId = matchedPkg.id;
  }

  const canAutoStartDeposit = Boolean(
    hasValidEventDate &&
      hallMatched &&
      hallId &&
      Number(guests) > 0 &&
      Number(endHour) > Number(startHour)
  );

  return {
    hallId,
    packageId,
    date,
    startHour,
    endHour,
    guests,
    hallMatched,
    hasValidEventDate,
    canAutoStartDeposit,
  };
}
