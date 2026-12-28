import { expect, test } from "@playwright/test";
import { attachRuntimeGuards, createRoleContext, DEMO_ACCOUNTS } from "./helpers/auth";
import { getSkylightFixture } from "./helpers/db";

test.describe("Auth, SSR hydration, open redirects, admin links & RBAC", () => {
  test("zero React hydration mismatch on /login?redirect=/my-bookings", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    try {
      const guards = attachRuntimeGuards(page);
      await page.goto("/login?redirect=/my-bookings", { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#login-phone", { timeout: 20_000 });
      await page.waitForTimeout(800);

      guards.assertClean("/login?redirect=/my-bookings");
    } finally {
      await context.close();
    }
  });

  test("login rejects external/protocol-smuggling redirect payloads and hides misleading copy", async ({
    browser,
  }) => {
    const payloads = [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
    ];

    for (const payload of payloads) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      try {
        await page.goto(`/login?redirect=${encodeURIComponent(payload)}`, {
          waitUntil: "domcontentloaded",
        });
        await page.waitForSelector("#login-phone", { timeout: 20_000 });
        await page.waitForLoadState("networkidle").catch(() => {});

        // Rejected external redirect should not promise to return the user to it
        await expect(
          page.locator("header.page-heading"),
          `Rejected redirect=${payload} should not show 'return to the page you were viewing'`
        ).not.toContainText(/return to the page you were viewing/i);

        // Retry fill briefly in case React hydration resets controlled inputs
        for (let attempt = 0; attempt < 4; attempt++) {
          await page.fill("#login-phone", DEMO_ACCOUNTS.customer.phone);
          await page.fill("#login-password", DEMO_ACCOUNTS.customer.password);
          await page.waitForTimeout(200);
          if (
            (await page.inputValue("#login-phone")) === DEMO_ACCOUNTS.customer.phone &&
            (await page.inputValue("#login-password")) === DEMO_ACCOUNTS.customer.password
          ) {
            break;
          }
        }
        await expect(page.getByRole("button", { name: /^Sign In$/i })).toBeEnabled();
        await page.getByRole("button", { name: /^Sign In$/i }).click();
        await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20_000 });

        const finalUrl = new URL(page.url());
        expect(finalUrl.origin, `redirect=${payload} escaped origin`).toBe(
          new URL(process.env.BASE_URL || "http://127.0.0.1:17690").origin
        );
      } finally {
        await context.close();
      }
    }
  });

  test("admin 'Public site' link stays on public venues instead of bouncing back to /admin", async ({
    browser,
  }) => {
    const { context, page } = await createRoleContext(browser, "superAdmin");
    try {
      await page.goto("/admin", { waitUntil: "domcontentloaded" });
      await page.waitForSelector(".admin-frame-topbar", { timeout: 20_000 });

      const publicLink = page.locator("a.admin-topbar-ext-link", { hasText: /Public site/i });
      await expect(publicLink).toBeVisible();
      const href = await publicLink.getAttribute("href");
      expect(href).toBeTruthy();

      await page.goto(href!, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(2500);

      expect(
        new URL(page.url()).pathname,
        "Admin clicking Public site must stay on the public venues page and NOT bounce back to /admin"
      ).not.toBe("/admin");
    } finally {
      await context.close();
    }
  });

  test("forged session cookie does not crash or leak data across protected routes", async ({
    browser,
  }) => {
    const baseURL = process.env.BASE_URL || "http://127.0.0.1:17690";
    const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    await context.addCookies([
      {
        name: "addisvenue_session",
        value: "invalid.forged.token",
        url: baseURL,
      },
    ]);
    const page = await context.newPage();
    try {
      const guards = attachRuntimeGuards(page);
      const routes = ["/admin", "/manager/venue", "/vendor", "/my-bookings", "/my-inquiries"];
      for (const route of routes) {
        const res = await page.goto(route, { waitUntil: "domcontentloaded" });
        expect(res?.status() ?? 0, `${route} with forged cookie`).toBeLessThan(500);
        await page.waitForTimeout(500);
      }
      guards.assertClean("forged session cookie");
    } finally {
      await context.close();
    }
  });

  test("RBAC enforcement for customer, ops_admin, manager, and super_admin concierge banner", async ({
    browser,
  }) => {
    const skylight = await getSkylightFixture();

    const customer = await createRoleContext(browser, "customer");
    try {
      const adminApi = await customer.context.request.get("/api/admin/overview");
      expect(adminApi.status()).toBe(403);

      await customer.page.goto("/admin", { waitUntil: "domcontentloaded" });
      await expect(customer.page.locator("body")).toContainText(/403|Access Not Allowed|not authorized/i);
    } finally {
      await customer.context.close();
    }

    const ops = await createRoleContext(browser, "opsAdmin");
    try {
      await ops.page.goto("/admin", { waitUntil: "domcontentloaded" });
      await ops.page.waitForSelector(".admin-frame-nav", { timeout: 20_000 });
      await expect(ops.page.locator(".admin-frame-nav")).not.toContainText("Ops staff");
      await expect(ops.page.locator(".admin-frame-nav")).not.toContainText("Support tickets");
      await expect(ops.page.locator(".admin-frame-nav")).not.toContainText("Activity log");

      const overviewRes = await ops.context.request.get("/api/admin/overview");
      expect(overviewRes.status()).toBe(200);
    } finally {
      await ops.context.close();
    }

    const manager = await createRoleContext(browser, "manager");
    try {
      await manager.page.goto("/manager/venue", { waitUntil: "domcontentloaded" });
      await manager.page.waitForSelector(".manager-workspace-page", { timeout: 20_000 });
      await expect(manager.page.locator(".manager-workspace-page")).toContainText(
        /Signed in as (Owner|Venue Manager|Receptionist)/i
      );
      await expect(manager.page.locator(".manager-workspace-page")).not.toContainText(
        /Concierge Mode/i
      );
    } finally {
      await manager.context.close();
    }

    const superAdmin = await createRoleContext(browser, "superAdmin");
    try {
      await superAdmin.page.goto(`/manager/venue?venueId=${skylight.id}`, {
        waitUntil: "domcontentloaded",
      });
      await superAdmin.page.waitForSelector(".manager-workspace-page", { timeout: 20_000 });
      await expect(superAdmin.page.locator(".manager-workspace-page")).toContainText(
        /Signed in as Super Admin · Acting in Concierge Mode/i
      );
    } finally {
      await superAdmin.context.close();
    }
  });
});
