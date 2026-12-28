import { expect, test } from "@playwright/test";
import { attachRuntimeGuards, createRoleContext } from "./helpers/auth";
import {
  createCleanupTracker,
  getFirstOpenDateForHall,
  getPublishedVenuesWithDetails,
  getSkylightFixture,
} from "./helpers/db";
import { assertInsideViewport, assertNoHorizontalOverflow } from "./helpers/layout";

test.describe("Venue pricing basis alignment, discovery filters, modal bounds & /tg", () => {
  const tracker = createCleanupTracker();

  test.afterEach(async () => {
    await tracker.cleanup();
  });

  test("venue pricing basis stays aligned across /, /venues/[id], and /bookings/new", async ({
    browser,
  }) => {
    const venues = await getPublishedVenuesWithDetails();
    // Pick a venue where startingPriceEtb differs from cheapest hall morning/day rate (e.g. Golden Tulip)
    const mismatched = venues.find((v) => {
      const slotPrices = v.halls.flatMap((h) => [
        h.pricePerDayEtb,
        h.morningPriceEtb ?? 0,
        h.eveningPriceEtb ?? 0,
      ]).filter((p) => p > 0);
      const minHall = slotPrices.length ? Math.min(...slotPrices) : 0;
      return minHall > 0 && v.startingPriceEtb > 0 && minHall !== v.startingPriceEtb;
    });
    expect(mismatched, "Expected at least one venue with startingPriceEtb != min hall rate").toBeTruthy();

    const { context, page } = await createRoleContext(browser, "customer", {
      viewport: { width: 1440, height: 900 },
    });
    try {
      const apiRes = await context.request.get("/api/venues");
      expect(apiRes.status()).toBe(200);
      const apiJson = (await apiRes.json()) as
        | Array<{ id: string; minPriceEtb: number; priceUnit: string }>
        | { venues: Array<{ id: string; minPriceEtb: number; priceUnit: string }> };
      const apiVenues = Array.isArray(apiJson) ? apiJson : apiJson.venues;
      const apiTarget = apiVenues.find((v) => v.id === mismatched!.id)!;
      expect(apiTarget).toBeTruthy();

      const formattedMin = apiTarget.minPriceEtb.toLocaleString("en-US");

      // Check landing page card shows minPriceEtb + unit
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".ab-card", { timeout: 20_000 });
      const card = page.locator(".ab-card", { hasText: mismatched!.name }).first();
      await expect(card).toContainText(formattedMin);
      await expect(card).toContainText(`/ ${apiTarget.priceUnit}`);

      // Check VenueDetails shows aligned minPriceEtb + unit
      await page.goto(`/venues/${mismatched!.id}`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".vd-booking-price", { timeout: 20_000 });
      await expect(page.locator(".vd-booking-price")).toContainText(formattedMin);
      await expect(page.locator(".vd-booking-price")).toContainText(`/ ${apiTarget.priceUnit}`);

      // Check BookingFlow uses the real per-hall slot rate (aligned basis), not a
      // stale venue.startingPriceEtb. minPriceEtb is the venue-wide cheapest slot,
      // which may belong to a non-default hall, so navigate directly to the hall and
      // slot that own that minimum before asserting the estimate matches it.
      const minSlot = (() => {
        let best:
          | { hallId: string; slot: "morning" | "evening" | "full_day"; price: number }
          | null = null;
        for (const h of mismatched!.halls) {
          const candidates: Array<{ slot: "morning" | "evening" | "full_day"; price: number }> = [
            { slot: "morning", price: h.morningPriceEtb ?? 0 },
            { slot: "evening", price: h.eveningPriceEtb ?? 0 },
            { slot: "full_day", price: h.pricePerDayEtb ?? 0 },
          ];
          for (const c of candidates) {
            if (c.price > 0 && (!best || c.price < best.price)) {
              best = { hallId: h.id, slot: c.slot, price: c.price };
            }
          }
        }
        return best;
      })();
      expect(minSlot, "Expected a positive cheapest slot rate for the mismatched venue").toBeTruthy();

      await page.goto(
        `/bookings/new?venue=${encodeURIComponent(mismatched!.id)}&hallId=${encodeURIComponent(
          minSlot!.hallId
        )}`,
        { waitUntil: "domcontentloaded" }
      );
      await page.waitForSelector(".chk-ledger-row", { timeout: 20_000 });
      const standardCard = page.getByRole("radio", { name: /Standard Hall Reservation/i });
      if ((await standardCard.count()) > 0) {
        const text = await standardCard.innerText();
        expect(text).not.toContain("NaN");
      }
      const hallRateText = await page
        .locator(".chk-ledger-row", { hasText: "Hall rate" })
        .locator("dd")
        .innerText();
      expect(hallRateText).toMatch(/ETB\s*[\d,]+/);
      // On the hall that owns the venue-wide minimum, selecting its cheapest slot must
      // produce an estimate equal to minPriceEtb — proving BookingFlow prices from the
      // real hall/slot rate rather than a stale venue.startingPriceEtb.
      if (apiTarget.priceUnit === "slot") {
        const stdRadio = page.getByRole("radio", { name: /Standard Hall Reservation/i });
        if ((await stdRadio.count()) > 0) {
          await stdRadio.click();
        }
        const slotLabel =
          minSlot!.slot === "morning"
            ? /Morning/i
            : minSlot!.slot === "evening"
              ? /Evening/i
              : /Full Day/i;
        await page.getByRole("radio", { name: slotLabel }).click();
        const estRow = page
          .locator(".chk-ledger-row", { hasText: "Estimated total" })
          .locator("dd");
        await expect(
          estRow,
          `BookingFlow must match API minPriceEtb (${formattedMin}) for the cheapest slot`
        ).toContainText(formattedMin);
      }
    } finally {
      await context.close();
    }
  });

  test("filter modal stays strictly inside viewport across 4 sizes and locks body scroll", async ({
    browser,
  }) => {
    const viewports = [
      { width: 1440, height: 900 },
      { width: 1280, height: 620 },
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ];

    for (const vp of viewports) {
      const context = await browser.newContext({ viewport: vp });
      const page = await context.newPage();
      try {
        await page.goto("/", { waitUntil: "domcontentloaded" });
        await page.waitForSelector(".ab-top-band", { timeout: 20_000 });
        await page.getByRole("button", { name: /filters/i }).first().click();

        const sheet = page.locator(".ab-modal-sheet");
        await expect(sheet).toBeVisible();

        const label = `Filter modal @ ${vp.width}x${vp.height}`;
        await assertInsideViewport(sheet, page, `${label} sheet`);
        await assertInsideViewport(page.locator(".ab-modal-header"), page, `${label} header`);
        await assertInsideViewport(page.locator(".ab-modal-footer"), page, `${label} footer`);
        await assertInsideViewport(
          page.getByRole("button", { name: "Clear all" }),
          page,
          `${label} Clear all`
        );
        await assertInsideViewport(
          page.getByRole("button", { name: /Show \d+ venue/i }),
          page,
          `${label} Show button`
        );

        const bodyOverflowOpen = await page.evaluate(() => document.body.style.overflow);
        expect(bodyOverflowOpen, `${label}: body overflow should be hidden`).toBe("hidden");

        await page.keyboard.press("Escape");
        await expect(sheet).toHaveCount(0);

        const bodyOverflowClosed = await page.evaluate(() => document.body.style.overflow);
        expect(bodyOverflowClosed, `${label}: body overflow restored after Escape`).not.toBe(
          "hidden"
        );
      } finally {
        await context.close();
      }
    }
  });

  test("filter modal prevents past dates, flags inverted budget, and syncs Clear all with URL", async ({
    browser,
  }) => {
    const { context, page } = await createRoleContext(browser, "customer", {
      viewport: { width: 1440, height: 900 },
    });
    try {
      await page.goto("/?area=Bole&min=100000", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".ab-active-chips", { timeout: 20_000 });

      await page.getByRole("button", { name: /filters/i }).first().click();
      await expect(page.locator(".ab-modal-sheet")).toBeVisible();

      // Date inputs must set min=today
      const today = new Date().toISOString().slice(0, 10);
      const fromMin = await page
        .locator(".ab-modal-sheet input[type='date']")
        .nth(0)
        .getAttribute("min");
      expect(fromMin, "Filter modal From date must have min >= today").toBeTruthy();
      expect(fromMin! >= today).toBe(true);

      // Inverted budget must show feedback instead of nonsensical range
      const numInputs = page.locator(".ab-modal-sheet input[type='number']");
      await numInputs.nth(0).fill("300000");
      await numInputs.nth(1).fill("100000");
      await expect(
        page.locator(".ab-modal-sheet"),
        "Inverted budget min > max should warn user"
      ).toContainText(/greater|less|invalid|swap|range/i);

      // Clear all in modal must also clear URL query string so reload stays cleared
      await page.getByRole("dialog").getByRole("button", { name: "Clear all", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: /Show \d+ venue/i }).click();
      await page.waitForTimeout(300);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForSelector(".ab-top-band", { timeout: 20_000 });
      expect(
        page.url(),
        "Clearing filters inside modal should clear URL query params so reload stays clean"
      ).not.toContain("min=100000");
    } finally {
      await context.close();
    }
  });

  test("homepage date availability filter excludes venues whose halls are all booked on that date", async ({
    browser,
  }) => {
    const skylight = await getSkylightFixture();
    const openDate = await getFirstOpenDateForHall(skylight.halls[0].id, 175);

    const customer = await createRoleContext(browser, "customer");
    const anonCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const anonPage = await anonCtx.newPage();
    try {
      // Book ALL halls of Skylight on openDate
      const bRes = await customer.context.request.post("/api/bookings", {
        data: {
          venueId: skylight.id,
          hallIds: skylight.halls.map((h) => h.id),
          startTime: `${openDate}T05:00:00.000Z`,
          endTime: `${openDate}T20:00:00.000Z`,
          guestCount: 50,
          notes: "[PW-TEST] full venue booked for landing filter check",
        },
      });
      expect(bRes.status(), "Setup full-venue booking should succeed").toBe(201);
      const created = await bRes.json();
      tracker.trackBooking(created.id);

      await anonPage.goto(`/?date=${openDate}&dateTo=${openDate}`, {
        waitUntil: "domcontentloaded",
      });
      await anonPage.waitForSelector(".ab-results-section", { timeout: 20_000 });
      await anonPage.waitForTimeout(600);

      const skylightCardCount = await anonPage
        .locator(".ab-results-grid .ab-card", { hasText: skylight.name })
        .count();
      expect(
        skylightCardCount,
        `Fully booked venue (${skylight.name}) on ${openDate} must NOT appear in available date search results`
      ).toBe(0);
    } finally {
      await customer.context.close();
      await anonCtx.close();
    }
  });

  test("vendor directory sorting works for all 4 sort options", async ({ browser }) => {
    const { context, page } = await createRoleContext(browser, "customer", {
      viewport: { width: 1440, height: 900 },
    });
    try {
      await page.goto("/vendors", { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#vdir-sort", { timeout: 20_000 });
      await page.waitForSelector("article", { timeout: 20_000 });

      const readTitles = () =>
        page
          .locator("article h2, article h3")
          .allInnerTexts()
          .then((list) => list.map((s) => s.trim()).filter(Boolean));

      await page.selectOption("#vdir-sort", "newest");
      await page.waitForTimeout(250);
      const byNewest = await readTitles();
      expect(byNewest.length).toBeGreaterThan(2);

      await page.selectOption("#vdir-sort", "price-asc");
      await page.waitForTimeout(250);
      const priceLowTitles = await readTitles();
      expect(priceLowTitles.length).toBeGreaterThan(2);

      await page.selectOption("#vdir-sort", "price-desc");
      await page.waitForTimeout(250);
      const priceHighTitles = await readTitles();
      expect(priceHighTitles.length).toBeGreaterThan(2);
      expect(
        priceHighTitles[0],
        "price-desc first card should differ from price-asc first card"
      ).not.toBe(priceLowTitles[0]);

      await page.selectOption("#vdir-sort", "recommended");
      await page.waitForTimeout(250);
      expect((await readTitles()).length).toBeGreaterThan(2);
    } finally {
      await context.close();
    }
  });

  test("Telegram Mini App /tg landing renders cleanly at 390x844 with modal in viewport", async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    try {
      const guards = attachRuntimeGuards(page);
      await page.goto("/tg", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".landing-airbnb", { timeout: 20_000 });
      await assertNoHorizontalOverflow(page, "/tg @ 390x844");

      const filterBtn = page.getByRole("button", { name: /filters/i }).first();
      if ((await filterBtn.count()) > 0) {
        await filterBtn.click();
        await expect(page.locator(".ab-modal-sheet")).toBeVisible();
        await assertInsideViewport(
          page.locator(".ab-modal-sheet"),
          page,
          "/tg filter modal @ 390x844"
        );
        await page.keyboard.press("Escape");
      }

      guards.assertClean("/tg landing @ 390x844");
    } finally {
      await context.close();
    }
  });
});
