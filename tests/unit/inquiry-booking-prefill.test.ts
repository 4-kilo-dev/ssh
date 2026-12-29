import { describe, expect, it } from "vitest";
import { parseVenueBookingPrefill } from "@/lib/inquiry-booking-prefill";

const HALLS = [
  { id: "hall-1", name: "Imperial Ballroom", capacity: 1200 },
  { id: "hall-2", name: "Bole Executive Boardroom", capacity: 60 },
];

const PACKAGES = [
  { id: "pkg-wedding", hallId: "hall-1", name: "Imperial Wedding Banquet", minGuests: 300 },
  { id: "pkg-summit", hallId: null, name: "Executive Summit", minGuests: 20, maxGuests: 200 },
];

describe("parseVenueBookingPrefill", () => {
  it("extracts hall, package, morning slot, date, and guests from a BookingRequestForm message", () => {
    const result = parseVenueBookingPrefill({
      conversation: {
        eventDate: "2027-02-15",
        eventStartTime: "08:00",
        eventEndTime: "14:00",
        guestCount: 45,
      },
      messages: [
        {
          content: [
            "Booking Request Details:",
            "• Venue: Skylight Hotel (Bole)",
            "• Full name: Abebe Kebede",
            "• Event date: 2027-02-15",
            "• Hall / Space: Bole Executive Boardroom",
            "• Time Slot: Morning (08:00 – 14:00)",
            "• Guests: 45",
            "• Package: Executive Summit",
            "• Estimated Amount: ETB 100,000",
            "• Deposit Due: ETB 25,000",
          ].join("\n"),
        },
      ],
      halls: HALLS,
      packages: PACKAGES,
      todayKey: "2026-12-29",
    });

    expect(result).toEqual({
      hallId: "hall-2",
      packageId: "pkg-summit",
      date: "2027-02-15",
      startHour: "8",
      endHour: "14",
      guests: "45",
      hallMatched: true,
      hasValidEventDate: true,
      canAutoStartDeposit: true,
    });
  });

  it("parses time slot range from message when conversation start/end times are absent", () => {
    const result = parseVenueBookingPrefill({
      conversation: {
        eventDate: "2027-03-01",
        guestCount: 400,
      },
      messages: [
        {
          content: [
            "Booking Request Details:",
            "• Hall / Space: Imperial Ballroom",
            "• Time Slot: Evening (15:00 – 22:00)",
            "• Package: Imperial Wedding Banquet",
          ].join("\n"),
        },
      ],
      halls: HALLS,
      packages: PACKAGES,
      todayKey: "2026-12-29",
    });

    expect(result.hallId).toBe("hall-1");
    expect(result.packageId).toBe("pkg-wedding");
    expect(result.startHour).toBe("15");
    expect(result.endHour).toBe("22");
    expect(result.canAutoStartDeposit).toBe(true);
  });

  it("matches the only hall when a venue has a single hall and message omits hall name", () => {
    const result = parseVenueBookingPrefill({
      conversation: {
        eventDate: "2027-04-10",
        guestCount: 120,
      },
      messages: [{ content: "Hi, can we book this date?" }],
      halls: [{ id: "only-hall", name: "Main Hall", capacity: 300 }],
      packages: [],
      todayKey: "2026-12-29",
    });

    expect(result.hallId).toBe("only-hall");
    expect(result.hallMatched).toBe(true);
    expect(result.canAutoStartDeposit).toBe(true);
  });

  it("disables auto-start when a multi-hall venue has no matched hall name", () => {
    const result = parseVenueBookingPrefill({
      conversation: {
        eventDate: "2027-04-10",
        guestCount: 120,
      },
      messages: [{ content: "General inquiry without hall details." }],
      halls: HALLS,
      packages: PACKAGES,
      todayKey: "2026-12-29",
    });

    expect(result.hallId).toBe("hall-1");
    expect(result.hallMatched).toBe(false);
    expect(result.canAutoStartDeposit).toBe(false);
  });

  it("rejects past event dates and prevents auto-start", () => {
    const result = parseVenueBookingPrefill({
      conversation: {
        eventDate: "2025-01-10",
        eventStartTime: "09:00",
        eventEndTime: "22:00",
        guestCount: 50,
      },
      messages: [
        {
          content: [
            "Booking Request Details:",
            "• Hall / Space: Bole Executive Boardroom",
          ].join("\n"),
        },
      ],
      halls: HALLS,
      packages: PACKAGES,
      todayKey: "2026-12-29",
    });

    expect(result.hasValidEventDate).toBe(false);
    expect(result.date).toBe("");
    expect(result.canAutoStartDeposit).toBe(false);
  });

  it("ignores incompatible hall-scoped packages", () => {
    const result = parseVenueBookingPrefill({
      conversation: {
        eventDate: "2027-05-05",
        guestCount: 40,
      },
      messages: [
        {
          content: [
            "Booking Request Details:",
            "• Hall / Space: Bole Executive Boardroom",
            "• Package: Imperial Wedding Banquet",
            "• Time Slot: Full Day (09:00 – 22:00)",
          ].join("\n"),
        },
      ],
      halls: HALLS,
      packages: PACKAGES,
      todayKey: "2026-12-29",
    });

    expect(result.hallId).toBe("hall-2");
    expect(result.packageId).toBe("");
    expect(result.canAutoStartDeposit).toBe(true);
  });
});
