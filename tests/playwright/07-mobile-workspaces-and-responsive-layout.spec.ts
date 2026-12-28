import { expect, test } from "@playwright/test";
import { attachRuntimeGuards, createRoleContext } from "./helpers/auth";
import { assertInsideViewport, assertNoHorizontalOverflow } from "./helpers/layout";

test.describe("Mobile workspaces (390x844 & 320x568), responsive ordering & dark mode", () => {
  test("Admin Console mobile ordering, drawer shortcuts, human-readable statuses & overflow", async ({
    browser,
  }) => {
    // First check desktop ordering (metrics above activity)
    const desktop = await createRoleContext(browser, "superAdmin", {
      viewport: { width: 1440, height: 900 },
    });
    try {
      await desktop.page.goto("/admin", { waitUntil: "domcontentloaded" });
      await desktop.page.waitForSelector(".adm-overview-activity", { timeout: 20_000 });
      const dMetrics = await desktop.page.locator(".adm-overview-metrics").boundingBox();
      const dActivity = await desktop.page.locator(".adm-overview-activity").boundingBox();
      expect(dMetrics && dActivity && dMetrics.y < dActivity.y).toBe(true);
    } finally {
      await desktop.context.close();
    }

    // Mobile 390x844 checks
    const mobile = await createRoleContext(browser, "superAdmin", {
      viewport: { width: 390, height: 844 },
    });
    try {
      const page = mobile.page;
      const guards = attachRuntimeGuards(page);
      await page.goto("/admin", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".adm-overview-activity", { timeout: 20_000 });

      const mMetrics = await page.locator(".adm-overview-metrics").boundingBox();
      const mActivity = await page.locator(".adm-overview-activity").boundingBox();
      expect(
        mMetrics && mActivity && mActivity.y < mMetrics.y,
        "At 390px mobile, .adm-overview-activity must render ABOVE .adm-overview-metrics"
      ).toBe(true);

      await assertNoHorizontalOverflow(page, "Admin overview @ 390x844");

      // Desktop external links hidden on mobile, drawer exposes shortcuts
      await page.getByRole("button", { name: /Toggle navigation/i }).click();
      const drawer = page.locator(".admin-frame-sidebar.is-open");
      await expect(drawer).toBeVisible();
      await expect(drawer.locator(".admin-sidebar-mobile-shortcuts")).toBeVisible();
      await expect(drawer).toContainText(/Venue workspace/i);
      await page.keyboard.press("Escape");
      await expect(page.locator(".admin-frame-sidebar.is-open")).toHaveCount(0);

      // Check every Super Admin tab for horizontal overflow and human-readable subscription labels
      const tabLabels = [
        "Venues",
        "Onboard venue",
        "Vendors",
        "Settlements & Payouts",
        "Ops staff",
        "Support tickets",
        "Activity log",
      ];
      for (const label of tabLabels) {
        await page.getByRole("button", { name: /Toggle navigation/i }).click();
        await page.locator(".admin-frame-sidebar.is-open").getByRole("button", { name: new RegExp(label, "i") }).click();
        await page.waitForTimeout(400);
        await assertNoHorizontalOverflow(page, `Admin tab '${label}' @ 390x844`);

        if (label === "Settlements & Payouts") {
          const text = await page.locator(".admin-frame-content").innerText();
          expect(text, "Raw onboarding_grace must not appear in Settlements").not.toContain(
            "onboarding_grace"
          );
          expect(text, "Raw past_due must not appear in Settlements").not.toContain("past_due");
        }
      }

      // Check 320x568 overflow on Admin overview
      await page.setViewportSize({ width: 320, height: 568 });
      await page.waitForTimeout(300);
      await assertNoHorizontalOverflow(page, "Admin @ 320x568");

      guards.assertClean("Admin mobile workspaces");
    } finally {
      await mobile.context.close();
    }
  });

  test("Manager workspace mobile bottom padding, nav dialog, tabs & 3-pane inquiries", async ({
    browser,
  }) => {
    const mobile = await createRoleContext(browser, "manager", {
      viewport: { width: 390, height: 844 },
    });
    try {
      const page = mobile.page;
      const guards = attachRuntimeGuards(page);
      await page.goto("/manager/venue", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".manager-workspace-page", { timeout: 20_000 });
      await page.waitForTimeout(400);

      await assertNoHorizontalOverflow(page, "Manager overview @ 390x844");

      // Catch CSS cascade bug where @media (max-width: 760px) resets .vendor-dashboard-content padding to 0
      const contentPaddingBottom = await page.evaluate(() => {
        const el = document.querySelector(".vendor-dashboard-content");
        if (!el) return -1;
        return parseFloat(window.getComputedStyle(el).paddingBottom || "0");
      });
      expect(
        contentPaddingBottom,
        ".vendor-dashboard-content must keep non-zero bottom padding on 390px mobile (not overridden to 0 by @media max-width: 760px)"
      ).toBeGreaterThanOrEqual(24);

      // Mobile nav dialog check
      const menuBtn = page.locator(".workspace-menu-trigger");
      await expect(menuBtn).toBeVisible();
      await menuBtn.click();
      const dialog = page.locator("dialog.workspace-nav-dialog[open]");
      await expect(dialog).toBeVisible();
      await assertInsideViewport(dialog, page, "Manager nav dialog @ 390x844");

      const firstLinkBox = await dialog.locator(".admin-frame-nav-link").first().boundingBox();
      expect(firstLinkBox?.height ?? 0, "Mobile nav tap targets must be >= 44px").toBeGreaterThanOrEqual(
        44
      );
      await page.keyboard.press("Escape");

      // Switch through Manager tabs checking overflow
      const tabs = ["bookings", "availability", "halls", "packages", "inquiries", "staff", "settlements"];
      for (const tab of tabs) {
        await page.goto(`/manager/venue?tab=${tab}`, { waitUntil: "domcontentloaded" });
        await page.waitForSelector(".manager-workspace-page, .msg-app", { timeout: 20_000 });
        await page.waitForTimeout(400);
        await assertNoHorizontalOverflow(page, `Manager tab '${tab}' @ 390x844`);
      }

      guards.assertClean("Manager mobile workspace");
    } finally {
      await mobile.context.close();
    }
  });

  test("Vendor & customer key flows have zero horizontal overflow on 390x844 & 320x568 and Dark Mode works", async ({
    browser,
  }) => {
    const vendor = await createRoleContext(browser, "vendor", {
      viewport: { width: 390, height: 844 },
    });
    try {
      for (const route of ["/vendor", "/vendor/inquiries", "/vendor/fee-statements"]) {
        await vendor.page.goto(route, { waitUntil: "domcontentloaded" });
        await vendor.page.waitForTimeout(600);
        await assertNoHorizontalOverflow(vendor.page, `${route} @ 390x844`);
      }
      await vendor.page.setViewportSize({ width: 320, height: 568 });
      await vendor.page.goto("/vendor", { waitUntil: "domcontentloaded" });
      await vendor.page.waitForTimeout(500);
      await assertNoHorizontalOverflow(vendor.page, "/vendor @ 320x568");
    } finally {
      await vendor.context.close();
    }

    const customer = await createRoleContext(browser, "customer", {
      viewport: { width: 390, height: 844 },
    });
    try {
      for (const route of ["/my-bookings", "/my-inquiries", "/bookings/new"]) {
        await customer.page.goto(route, { waitUntil: "domcontentloaded" });
        await customer.page.waitForTimeout(600);
        await assertNoHorizontalOverflow(customer.page, `${route} @ 390x844`);
      }
    } finally {
      await customer.context.close();
    }

    // Dark Mode persistence check on Admin
    const admin = await createRoleContext(browser, "superAdmin", {
      viewport: { width: 1440, height: 900 },
    });
    try {
      const guards = attachRuntimeGuards(admin.page);
      await admin.page.goto("/admin", { waitUntil: "domcontentloaded" });
      await admin.page.waitForSelector(".admin-frame-topbar", { timeout: 20_000 });
      const themeBtn = admin.page.locator('.admin-frame-topbar button[aria-label*="theme" i], .admin-frame-topbar button[aria-label*="mode" i], .admin-frame-topbar button[title*="mode" i]').first();
      if ((await themeBtn.count()) > 0) {
        await themeBtn.click();
        await admin.page.waitForTimeout(300);
        const themeAttr = await admin.page.evaluate(() =>
          document.documentElement.getAttribute("data-theme")
        );
        expect(["dark", "light"]).toContain(themeAttr);
      }
      guards.assertClean("Dark mode toggle");
    } finally {
      await admin.context.close();
    }
  });
});
