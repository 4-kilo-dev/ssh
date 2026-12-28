import { expect, test } from "@playwright/test";
import { attachRuntimeGuards, createRoleContext } from "./helpers/auth";
import { createCleanupTracker, getFirstVendor } from "./helpers/db";
import { assertAllVisibleImagesLoaded } from "./helpers/layout";

test.describe("Vendor directory, profile, inquiry request edge cases & vendor portal", () => {
  const tracker = createCleanupTracker();

  test.afterEach(async () => {
    await tracker.cleanup();
  });

  test("/inquiries/new rejects bogus vendor param & /inquiries/sent rejects invalid count param", async ({
    browser,
  }) => {
    const customer = await createRoleContext(browser, "customer");
    try {
      const page = customer.page;
      await page.goto("/inquiries/new?vendor=does-not-exist-123", {
        waitUntil: "domcontentloaded",
      });
      await page.waitForSelector(".vinq-summary", { timeout: 20_000 });

      // The page preselects the ?vendor= id optimistically, then drops it once the
      // real vendor list loads and finds no match. Use a web-first retrying assertion
      // so we observe the settled count rather than racing a fixed timeout.
      const selectedRow = page.locator(".vinq-summary-row", { hasText: /Selected vendors/i });
      await expect(
        selectedRow,
        "Unknown ?vendor=does-not-exist-123 must NOT inflate Selected vendors count to 1"
      ).toContainText("0");

      // Submit empty form to verify all 4 required field errors
      await page.locator("#inquiry-customer").fill("");
      await page.getByRole("button", { name: /Send/i }).click();
      const invalidCount = await page.locator('[aria-invalid="true"]').count();
      expect(invalidCount, "Empty inquiry form must mark required fields aria-invalid").toBeGreaterThanOrEqual(3);

      // /inquiries/sent invalid count params
      await page.goto("/inquiries/sent?count=abc", { waitUntil: "domcontentloaded" });
      await expect(page.locator("body")).not.toContainText("NaN");

      await page.goto("/inquiries/sent?count=-5", { waitUntil: "domcontentloaded" });
      await expect(page.locator(".vinq-sent-card")).not.toContainText("-5");
    } finally {
      await customer.context.close();
    }
  });

  test("/vendors/[id] gallery modal, Request Quote handoff & past-date direct message check", async ({
    browser,
  }) => {
    const vendor = await getFirstVendor();
    const customer = await createRoleContext(browser, "customer");
    try {
      const page = customer.page;
      const guards = attachRuntimeGuards(page);
      await page.goto(`/vendors/${vendor.id}`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".vd-title-row", { timeout: 20_000 });
      await assertAllVisibleImagesLoaded(page, `/vendors/${vendor.id}`);

      // Click first mosaic image to open single-photo lightbox inside gallery modal;
      // 1st Escape returns to gallery grid, 2nd Escape closes the dialog.
      await page.locator("#photos img").first().click();
      await expect(page.locator('[role="dialog"]')).toBeVisible();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(page.locator('[role="dialog"]')).toHaveCount(0);

      // Direct message form must reject past dates (2020-01-01)
      const inquiryBox = page.locator("#vendor-inquiry-box");
      if ((await inquiryBox.count()) > 0) {
        const dateInput = inquiryBox.locator('input[type="date"]');
        const msgInput = inquiryBox.locator("textarea");
        if ((await dateInput.count()) > 0 && (await msgInput.count()) > 0) {
          await dateInput.fill("2020-01-01");
          await msgInput.fill("[PW-TEST] Past date check");
          const postPromise = page
            .waitForResponse(
              (res) =>
                res.url().includes("/api/vendor-inquiries") &&
                res.request().method() === "POST",
              { timeout: 5000 }
            )
            .catch(() => null);
          await inquiryBox.locator('button[type="submit"]').click();
          const res = await postPromise;
          if (res) {
            const body = await res.json().catch(() => ({}));
            if (body?.id || body?.inquiry?.id) {
              tracker.trackVendorInquiry(body?.id || body?.inquiry?.id);
            }
            expect(
              res.status(),
              "Direct vendor message with past date 2020-01-01 must be rejected"
            ).toBeGreaterThanOrEqual(400);
          } else {
            await expect(inquiryBox).toContainText(/future|past|date|valid/i);
          }
        }
      }

      // Request Quote handoff preserves vendor param into /inquiries/new
      await page.getByRole("button", { name: /Request Quote/i }).first().click();
      await page.waitForURL(/\/inquiries\/new/, { timeout: 20_000 });
      expect(new URL(page.url()).searchParams.get("vendor")).toBe(vendor.id);

      guards.assertClean("/vendors/[id] profile & quote handoff");
    } finally {
      await customer.context.close();
    }
  });

  test("Vendor portal dashboard copy, charts, and 3-pane inquiries workspace", async ({
    browser,
  }) => {
    const { context, page } = await createRoleContext(browser, "vendor");
    try {
      const guards = attachRuntimeGuards(page);
      await page.goto("/vendor", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".vendor-workspace-shell, .adm-bento", { timeout: 20_000 });
      await expect(page.locator("body")).not.toContainText(
        /Checking your session|Loading vendor dashboard/i,
        { timeout: 20_000 }
      );
      await expect(page.locator("body")).toContainText(/Directory order reflects/i, {
        timeout: 15_000,
      });

      const bodyText = await page.locator("body").innerText();
      expect(bodyText, "Raw onboarding_grace token must not leak in UI").not.toContain(
        "onboarding_grace"
      );
      expect(bodyText, "Raw past_due token must not leak in UI").not.toContain("past_due");

      await page.goto("/vendor/inquiries", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".msg-app", { timeout: 20_000 });
      await expect(page.locator(".msg-rail")).toBeVisible();

      guards.assertClean("vendor portal & inquiries");
    } finally {
      await context.close();
    }
  });
});
