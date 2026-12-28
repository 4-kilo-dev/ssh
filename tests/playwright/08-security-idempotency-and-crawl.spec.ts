import { expect, test } from "@playwright/test";
import { attachRuntimeGuards, createRoleContext } from "./helpers/auth";
import {
  createCleanupTracker,
  getFirstOpenDateForHall,
  getFirstVendor,
  getSkylightFixture,
  withDb,
} from "./helpers/db";
import { assertAllVisibleImagesLoaded, assertNoHorizontalOverflow } from "./helpers/layout";

test.describe("Security (XSS), idempotency, Amharic i18n & full route crawl", () => {
  const tracker = createCleanupTracker();

  test.afterEach(async () => {
    await tracker.cleanup();
  });

  test("XSS payloads render as inert text in search, vendor directory, and inquiry messages", async ({
    browser,
  }) => {
    const xssPayload = `<img src=x onerror="window.__xss=1">`;
    const skylight = await getSkylightFixture();

    const customer = await createRoleContext(browser, "customer");
    try {
      const page = customer.page;
      await page.goto(`/?q=${encodeURIComponent(xssPayload)}`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();

      await page.goto("/vendors", { waitUntil: "domcontentloaded" });
      await page.waitForSelector('input[type="text"], input[type="search"]', { timeout: 20_000 });
      await page.locator('input[type="text"], input[type="search"]').first().fill(xssPayload);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();

      // Inquiry message XSS test
      const inqRes = await customer.context.request.post("/api/inquiries", {
        data: {
          venueId: skylight.id,
          subject: "[PW-TEST] XSS check",
          initialMessage: `Hello ${xssPayload}`,
        },
      });
      const inq = await inqRes.json();
      tracker.trackInquiry(inq.id);

      await page.goto(`/my-inquiries/venue-${inq.id}`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".msg-app", { timeout: 20_000 });
      await page.waitForTimeout(500);
      expect(
        await page.evaluate(() => (window as unknown as { __xss?: number }).__xss),
        "XSS payload in inquiry message must never execute"
      ).toBeUndefined();
    } finally {
      await customer.context.close();
    }
  });

  test("BookingFlow double-click submit creates exactly 1 inquiry conversation (submissionId idempotency)", async ({
    browser,
  }) => {
    const skylight = await getSkylightFixture();
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 210);
    const uniqueNote = `PW-IDEMP-${Date.now()}`;

    const customer = await createRoleContext(browser, "customer");
    try {
      const page = customer.page;
      await page.goto(
        `/bookings/new?venue=${encodeURIComponent(skylight.id)}&hallId=${encodeURIComponent(boardroom.id)}`,
        { waitUntil: "domcontentloaded" }
      );
      await page.waitForSelector("#booking-hall option", { state: "attached", timeout: 20_000 });

      await page.fill("#booking-date", openDate);
      await page.fill("#booking-guests", "40");
      await page.fill("#booking-notes", uniqueNote);

      const submitBtn = page.locator("form button[type='submit']");
      await Promise.all([submitBtn.click(), submitBtn.click().catch(() => {})]);
      await page.waitForTimeout(2500);

      const rows = await withDb(async (db) => {
        const res = await db.query<{ id: string }>(
          `SELECT DISTINCT conversation_id AS id FROM inquiry_messages WHERE content LIKE $1`,
          [`%${uniqueNote}%`]
        );
        return res.rows;
      });

      for (const r of rows) tracker.trackInquiry(r.id);

      expect(
        rows.length,
        `Double-clicking BookingFlow submit must create exactly 1 conversation, got ${rows.length}`
      ).toBe(1);
    } finally {
      await customer.context.close();
    }
  });

  test("Amharic locale renders key pages cleanly at 390x844 with zero NaN/undefined", async ({
    browser,
  }) => {
    const skylight = await getSkylightFixture();
    const customer = await createRoleContext(browser, "customer", {
      viewport: { width: 390, height: 844 },
    });
    try {
      const guards = attachRuntimeGuards(customer.page);
      await customer.page.addInitScript(() => {
        window.localStorage.setItem("addisvenue_locale", "am");
      });

      for (const route of ["/", `/venues/${skylight.id}`, `/bookings/new?venue=${skylight.id}`, "/my-bookings", "/vendors"]) {
        await customer.page.goto(route, { waitUntil: "domcontentloaded" });
        await customer.page.waitForTimeout(600);
        const text = await customer.page.locator("body").innerText();
        expect(text, `${route} (am) should not render NaN`).not.toMatch(/\bNaN\b/);
        expect(text, `${route} (am) should not render undefined`).not.toMatch(/\bundefined\b/);
        await assertNoHorizontalOverflow(customer.page, `${route} (am) @ 390x844`);
      }

      guards.assertClean("Amharic locale @ 390x844");
    } finally {
      await customer.context.close();
    }
  });

  test("Full public and authenticated route smoke audit (HTTP < 500, hydration, images, overflow)", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const skylight = await getSkylightFixture();
    const vendor = await getFirstVendor();

    const publicRoutes = [
      "/",
      "/vendors",
      `/venues/${skylight.id}`,
      `/vendors/${vendor.id}`,
      "/login",
      "/forgot-password",
      "/faq",
      "/contact",
      "/privacy",
      "/terms",
      "/tg",
    ];

    const pubCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pubPage = await pubCtx.newPage();
    try {
      const guards = attachRuntimeGuards(pubPage);
      for (const route of publicRoutes) {
        const res = await pubPage.goto(route, { waitUntil: "domcontentloaded" });
        expect(res?.status() ?? 0, `Public route ${route}`).toBeLessThan(500);
        await pubPage.waitForTimeout(600);
        await assertAllVisibleImagesLoaded(pubPage, `Public route ${route}`);
        await assertNoHorizontalOverflow(pubPage, `Public route ${route}`);
      }
      guards.assertClean("public route crawl");
    } finally {
      await pubCtx.close();
    }

    const authRoutes = [
      "/my-bookings",
      "/my-inquiries",
      "/my-payments",
      "/saved",
      "/profile",
      "/settings",
      "/notifications",
    ];

    const cust = await createRoleContext(browser, "customer", {
      viewport: { width: 1440, height: 900 },
    });
    try {
      const guards = attachRuntimeGuards(cust.page);
      for (const route of authRoutes) {
        const res = await cust.page.goto(route, { waitUntil: "domcontentloaded" });
        expect(res?.status() ?? 0, `Auth route ${route}`).toBeLessThan(500);
        await cust.page.waitForTimeout(600);
        await assertNoHorizontalOverflow(cust.page, `Auth route ${route}`);
      }
      guards.assertClean("authenticated route crawl");
    } finally {
      await cust.context.close();
    }
  });
});
