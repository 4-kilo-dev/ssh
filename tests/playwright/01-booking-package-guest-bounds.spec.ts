import { expect, test } from "@playwright/test";
import { attachRuntimeGuards, createRoleContext } from "./helpers/auth";
import {
  createCleanupTracker,
  getFirstOpenDateForHall,
  getPublishedVenuesWithDetails,
  getSkylightFixture,
  type VenueFixture,
} from "./helpers/db";

function formatDaysAhead(days: number): string {
  const d = new Date();
  d.setUTCHours(12, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

test.describe("Booking package guest bounds, availability & handoff edge cases", () => {
  let skylight: VenueFixture;
  const tracker = createCleanupTracker();

  test.beforeAll(async () => {
    skylight = await getSkylightFixture();
  });

  test.afterEach(async () => {
    await tracker.cleanup();
  });

  test("VenueDetails preserves date, hallId, slot, and guests when navigating to /bookings/new", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60);
    expect(boardroom, "Skylight Bole Executive Boardroom fixture required").toBeTruthy();
    const openDate = await getFirstOpenDateForHall(boardroom!.id, 40);

    const { context, page } = await createRoleContext(browser, "customer");
    try {
      const guards = attachRuntimeGuards(page);
      await page.goto(`/venues/${skylight.id}`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#vd-hall-select option", { state: "attached", timeout: 20_000 });

      await page.fill("#vd-date-input", openDate);
      await page.selectOption("#vd-slot-select", "morning");
      await page.selectOption("#vd-hall-select", boardroom!.id);
      await page.fill("#vd-guests-input", "50");

      await page.getByRole("button", { name: "Request Booking" }).first().click();
      await page.waitForURL(/\/bookings\/new/, { timeout: 20_000 });

      const navUrl = new URL(page.url());
      expect(navUrl.searchParams.get("date"), "date param preserved").toBe(openDate);
      expect(navUrl.searchParams.get("hallId"), "hallId param preserved").toBe(boardroom!.id);
      expect(navUrl.searchParams.get("slot"), "slot=morning param must be preserved").toBe(
        "morning"
      );
      expect(navUrl.searchParams.get("guests"), "guests=50 param must be preserved").toBe("50");

      await page.waitForSelector("#booking-guests", { timeout: 20_000 });
      await expect(page.locator("#booking-guests")).toHaveValue("50");
      await expect(page.getByRole("radio", { name: /Morning/i })).toHaveAttribute(
        "aria-checked",
        "true"
      );
      guards.assertClean("VenueDetails -> BookingFlow handoff");
    } finally {
      await context.close();
    }
  });

  test("VenueDetails validates guest bounds and clears incompatible packages on hall switch", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const weddingPkg = skylight.packages.find((p) => p.hallId !== null && (p.minGuests ?? 0) >= 300)!;
    expect(weddingPkg, "Skylight Imperial Wedding Banquet fixture required").toBeTruthy();

    const { context, page } = await createRoleContext(browser, "customer");
    try {
      await page.goto(`/venues/${skylight.id}`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#vd-hall-select", { timeout: 20_000 });

      // Select hall-scoped wedding package (min 300, Imperial Ballroom only)
      const pkgCard = page.locator(".vd-pkg-card", { hasText: weddingPkg.name });
      await pkgCard.getByRole("button", { name: "Select" }).click();
      await expect(page.locator(".vd-pkg-selected")).toContainText(weddingPkg.name);

      // Switch to tiny Boardroom (cap 60): incompatible package must NOT stay selected
      await page.selectOption("#vd-hall-select", boardroom.id);
      await expect(
        page.locator(".vd-pkg-selected"),
        "Incompatible package should clear when switching to smaller hall"
      ).toHaveCount(0);

      // Enter absurd over-capacity guest count
      await page.fill("#vd-guests-input", "9999");
      await expect(
        page.locator(".vd-booking-card"),
        "Over-capacity guest input must display an error or warning"
      ).toContainText(/exceeds|max|capacity|invalid/i);

      // Enter negative guest count
      await page.fill("#vd-guests-input", "-50");
      await expect(
        page.locator(".vd-booking-card"),
        "Negative guest count must display validation error"
      ).toContainText(/valid|at least|positive|invalid/i);
    } finally {
      await context.close();
    }
  });

  test("BookingFlow per-guest empty state must not price 1 guest & max attribute must honor pkg.maxGuests", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const summitPkg = skylight.packages.find((p) => p.pricingModel === "per_guest")!;
    expect(summitPkg, "Skylight per-guest package fixture required").toBeTruthy();

    // Find a venue where a package has maxGuests strictly less than a hall's capacity
    const allVenues = await getPublishedVenuesWithDetails();
    const tighterPkgVenue = allVenues.find((v) =>
      v.packages.some((p) => {
        if (!p.maxGuests || p.maxGuests <= 0) return false;
        const targetHalls = p.hallId
          ? v.halls.filter((h) => h.id === p.hallId)
          : v.halls;
        return targetHalls.some((h) => p.maxGuests! < h.capacity);
      })
    );

    const { context, page } = await createRoleContext(browser, "customer");
    try {
      await page.goto(
        `/bookings/new?venue=${encodeURIComponent(skylight.id)}&hallId=${encodeURIComponent(boardroom.id)}`,
        { waitUntil: "domcontentloaded" }
      );
      await page.waitForSelector("#booking-hall option", { state: "attached", timeout: 20_000 });
      await page.getByRole("radio", { name: new RegExp(summitPkg.name, "i") }).click();
      await page.fill("#booking-guests", "");

      // Empty guests with min 40 must NOT display 1-guest total ("ETB 2,400")
      const estimatedTotalText = await page
        .locator(".chk-ledger-row", { hasText: "Estimated total" })
        .locator("dd")
        .innerText();
      expect(
        estimatedTotalText,
        `Per-guest package with minGuests=${summitPkg.minGuests} must not display 1-guest total when guests input is empty`
      ).not.toMatch(/2,400/);

      // Check HTML max attribute reflects package maxGuests even before user types into input
      if (tighterPkgVenue) {
        const pkg = tighterPkgVenue.packages.find((p) => {
          if (!p.maxGuests || p.maxGuests <= 0) return false;
          const targetHalls = p.hallId
            ? tighterPkgVenue.halls.filter((h) => h.id === p.hallId)
            : tighterPkgVenue.halls;
          return targetHalls.some((h) => p.maxGuests! < h.capacity);
        })!;
        const hall = (pkg.hallId
          ? tighterPkgVenue.halls.filter((h) => h.id === pkg.hallId)
          : tighterPkgVenue.halls
        ).find((h) => pkg.maxGuests! < h.capacity)!;

        await page.goto(
          `/bookings/new?venue=${encodeURIComponent(tighterPkgVenue.id)}&hallId=${encodeURIComponent(hall.id)}`,
          { waitUntil: "domcontentloaded" }
        );
        await page.waitForSelector("#booking-hall option", { state: "attached", timeout: 20_000 });
        await page.getByRole("radio", { name: new RegExp(pkg.name, "i") }).click();
        await page.fill("#booking-guests", "");

        const maxAttr = await page.locator("#booking-guests").getAttribute("max");
        expect(
          Number(maxAttr),
          `#booking-guests max attribute must honor pkg.maxGuests=${pkg.maxGuests} (hall cap=${hall.capacity}) even when empty`
        ).toBe(pkg.maxGuests);
      }
    } finally {
      await context.close();
    }
  });

  test("BookingFlow enforces exact guest boundary matrix and hall-scoped package filtering", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const ballroom = skylight.halls.find((h) => h.capacity >= 1000)!;
    const summitPkg = skylight.packages.find((p) => p.pricingModel === "per_guest")!;
    const weddingPkg = skylight.packages.find((p) => p.hallId === ballroom.id)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 45);

    const { context, page } = await createRoleContext(browser, "customer");
    try {
      await page.goto(
        `/bookings/new?venue=${encodeURIComponent(skylight.id)}&hallId=${encodeURIComponent(boardroom.id)}`,
        { waitUntil: "domcontentloaded" }
      );
      await page.waitForSelector("#booking-hall option", { state: "attached", timeout: 20_000 });
      await page.fill("#booking-date", openDate);

      // Wedding package (min 300, scoped to Imperial Ballroom) must NOT appear for Boardroom (cap 60)
      await expect(
        page.getByRole("radio", { name: new RegExp(weddingPkg.name, "i") })
      ).toHaveCount(0);

      // Switch to Ballroom: wedding package MUST appear
      await page.selectOption("#booking-hall", ballroom.id);
      await expect(
        page.getByRole("radio", { name: new RegExp(weddingPkg.name, "i") })
      ).toBeVisible();

      // Switch back to Boardroom and pick Summit per-guest package (min 40, max 1000, hall cap 60)
      await page.selectOption("#booking-hall", boardroom.id);
      await expect(
        page.getByRole("radio", { name: new RegExp(weddingPkg.name, "i") })
      ).toHaveCount(0);
      await page.getByRole("radio", { name: new RegExp(summitPkg.name, "i") }).click();

      const invalidValues = ["0", "-5", "39", "45.5", "61", "1000"];
      for (const val of invalidValues) {
        await page.fill("#booking-guests", val);
        await expect(
          page.locator("#booking-guests"),
          `guest=${val} should be marked aria-invalid`
        ).toHaveAttribute("aria-invalid", "true");
        const estText = await page
          .locator(".chk-ledger-row", { hasText: "Estimated total" })
          .locator("dd")
          .innerText();
        expect(estText, `guest=${val} should show Adjust guest count`).toContain(
          "Adjust guest count"
        );
      }

      // Valid boundaries: 40 and 60
      await page.fill("#booking-guests", "40");
      await expect(page.locator("#booking-guests")).toHaveAttribute("aria-invalid", "false");
      await expect(
        page.locator(".chk-ledger-row", { hasText: "Estimated total" }).locator("dd")
      ).toContainText("96,000");

      await page.fill("#booking-guests", "60");
      await expect(page.locator("#booking-guests")).toHaveAttribute("aria-invalid", "false");
      await expect(
        page.locator(".chk-ledger-row", { hasText: "Estimated total" }).locator("dd")
      ).toContainText("144,000");
    } finally {
      await context.close();
    }
  });

  test("BookingFlow checks availability beyond 90 days in the future", async ({ browser }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const farDate = await getFirstOpenDateForHall(boardroom.id, 105);

    const { context, page } = await createRoleContext(browser, "customer");
    try {
      // Book the boardroom on farDate (> 90 days ahead) via real backend API
      const createRes = await context.request.post("/api/bookings", {
        data: {
          venueId: skylight.id,
          hallIds: [boardroom.id],
          startTime: `${farDate}T06:00:00.000Z`,
          endTime: `${farDate}T19:00:00.000Z`,
          guestCount: 30,
          notes: "[PW-TEST] far-date availability check",
        },
      });
      expect(createRes.status(), "Setup booking beyond 90d should succeed").toBe(201);
      const created = await createRes.json();
      tracker.trackBooking(created.id);

      await page.goto(
        `/bookings/new?venue=${encodeURIComponent(skylight.id)}&hallId=${encodeURIComponent(boardroom.id)}&date=${farDate}`,
        { waitUntil: "domcontentloaded" }
      );
      await page.waitForSelector("#booking-hall option", { state: "attached", timeout: 20_000 });
      await page.waitForTimeout(500);

      // Must show booked status pill and block submission
      await expect(
        page.locator(".chk-avail-pill"),
        `BookingFlow must detect booked slot at +105d (${farDate}), not only within 90 days`
      ).toContainText(/booked/i);
    } finally {
      await context.close();
    }
  });

  test("Time slot hours match between VenueDetails and BookingFlow", async ({ browser }) => {
    const { context, page } = await createRoleContext(browser, "customer");
    try {
      await page.goto(`/venues/${skylight.id}`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".vd-highlights", { timeout: 20_000 });
      const detailsText = await page.locator(".vd-highlights").innerText();

      await page.goto(`/bookings/new?venue=${encodeURIComponent(skylight.id)}`, {
        waitUntil: "domcontentloaded",
      });
      await page.waitForSelector(".chk-slot-grid", { timeout: 20_000 });
      const bookingSlotsText = await page.locator(".chk-slot-grid").innerText();

      const detailsMorning = detailsText.match(/Morning\s*\(([^)]+)\)/i)?.[1]?.replace(/\s+/g, "");
      const bookingMorning = bookingSlotsText
        .match(/Morning\s*([\d:]+\s*[–-]\s*[\d:]+)/i)?.[1]
        ?.replace(/\s+/g, "");

      expect(detailsMorning, "VenueDetails should display Morning hours").toBeTruthy();
      expect(bookingMorning, "BookingFlow should display Morning hours").toBeTruthy();
      expect(
        bookingMorning,
        `Morning hours mismatch: VenueDetails shows (${detailsMorning}) vs BookingFlow shows (${bookingMorning})`
      ).toBe(detailsMorning);
    } finally {
      await context.close();
    }
  });

  test("Backend API enforces hall capacity and rejects zero/negative guestCount", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const baseDate = await getFirstOpenDateForHall(boardroom.id, 130);
    const { context } = await createRoleContext(browser, "customer");
    try {
      const cases = [
        { label: "over capacity (9999 on 60-cap hall)", guestCount: 9999, offsetDays: 0 },
        { label: "zero guests", guestCount: 0, offsetDays: 1 },
        { label: "negative guests", guestCount: -10, offsetDays: 2 },
      ];

      for (const c of cases) {
        const d = new Date(`${baseDate}T12:00:00Z`);
        d.setUTCDate(d.getUTCDate() + c.offsetDays);
        const day = d.toISOString().slice(0, 10);
        const res = await context.request.post("/api/bookings", {
          data: {
            venueId: skylight.id,
            hallIds: [boardroom.id],
            startTime: `${day}T06:00:00.000Z`,
            endTime: `${day}T15:00:00.000Z`,
            guestCount: c.guestCount,
            notes: `[PW-TEST] ${c.label}`,
          },
        });
        const body = await res.json().catch(() => ({}));
        if (res.ok() && body?.id) {
          tracker.trackBooking(body.id);
        }
        expect(
          res.status(),
          `POST /api/bookings with ${c.label} must be rejected (400), got ${res.status()}`
        ).toBe(400);
      }
    } finally {
      await context.close();
    }
  });

  test("VenueCheckoutSlotPicker enforces package compatibility, past-date prevention, hour order & EAT pricing", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const weddingPkg = skylight.packages.find((p) => p.hallId !== null && (p.minGuests ?? 0) >= 300)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 60);

    const customer = await createRoleContext(browser, "customer");
    const manager = await createRoleContext(browser, "manager");
    try {
      // Create & accept an inquiry at Skylight
      const inqRes = await customer.context.request.post("/api/inquiries", {
        data: {
          venueId: skylight.id,
          subject: "[PW-TEST] SlotPicker adversarial test",
          initialMessage: "Testing slot picker validation and EAT timezone pricing.",
          eventDate: openDate,
          guestCount: 40,
        },
      });
      expect(inqRes.status()).toBe(201);
      const inq = await inqRes.json();
      tracker.trackInquiry(inq.id);

      const decideRes = await manager.context.request.patch(`/api/inquiries/${inq.id}`, {
        data: { decision: "accepted" },
      });
      expect(decideRes.status()).toBe(200);

      await customer.page.goto(`/my-inquiries/venue-${inq.id}`, { waitUntil: "domcontentloaded" });
      await customer.page.getByRole("button", { name: /Proceed to Payment/i }).click();
      await customer.page.waitForSelector(".msg-slot-picker", { timeout: 15_000 });

      const picker = customer.page.locator(".msg-slot-picker");
      const hallSelect = picker.locator("select").nth(0);
      const pkgSelect = picker.locator("select").nth(1);
      const dateInput = picker.locator('input[type="date"]');
      const numberInputs = picker.locator('input[type="number"]');

      // Select Boardroom (cap 60): Imperial Wedding Banquet (min 300, Imperial Ballroom) must NOT be selectable
      await hallSelect.selectOption(boardroom.id);
      const pkgOptionsText = await pkgSelect.innerText();
      expect(
        pkgOptionsText,
        "VenueCheckoutSlotPicker must filter out incompatible hall-scoped/high-minGuest packages"
      ).not.toContain(weddingPkg.name);

      // Date input must enforce min=today
      const minAttr = await dateInput.getAttribute("min");
      const today = formatDaysAhead(0);
      expect(minAttr, "SlotPicker date input must have a min attribute").toBeTruthy();
      expect(minAttr! >= today, `SlotPicker min=${minAttr} must be >= today (${today})`).toBe(true);

      // Morning 08:00 - 13:00 EAT should charge morningPriceEtb (45,000), NOT Full Day (75,000)
      await dateInput.fill(openDate);
      await numberInputs.nth(0).fill("40"); // guests
      await numberInputs.nth(1).fill("8"); // start hour
      await numberInputs.nth(2).fill("13"); // end hour

      const checkoutPromise = customer.page.waitForResponse(
        (res) => res.url().includes("/api/payments/checkout-hold") && res.request().method() === "POST"
      );
      await picker.getByRole("button", { name: /Lock 30-Min Hold/i }).click();
      const checkoutRes = await checkoutPromise;
      const checkoutBody = await checkoutRes.json().catch(() => ({}));
      if (checkoutBody?.booking?.id) {
        tracker.trackBooking(checkoutBody.booking.id);
      }

      expect(checkoutRes.status(), "Checkout hold should succeed").toBe(201);
      expect(
        checkoutBody.booking.subtotalEtb,
        `Morning 08:00-13:00 EAT on ${boardroom.name} must charge morningPriceEtb (${boardroom.morningPriceEtb}), not full-day (${boardroom.pricePerDayEtb}). Likely appending 'Z' instead of '+03:00'.`
      ).toBe(boardroom.morningPriceEtb);
    } finally {
      await customer.context.close();
      await manager.context.close();
    }
  });
});
