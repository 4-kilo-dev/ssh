import { expect, test } from "@playwright/test";
import { attachRuntimeGuards, createRoleContext } from "./helpers/auth";
import {
  createCleanupTracker,
  getFirstOpenDateForHall,
  getSkylightFixture,
  getWalletBalance,
  type VenueFixture,
} from "./helpers/db";

test.describe("Checkout holds, payment validation, concurrency & lifecycle invariants", () => {
  let skylight: VenueFixture;
  const tracker = createCleanupTracker();

  test.beforeAll(async () => {
    skylight = await getSkylightFixture();
  });

  test.afterEach(async () => {
    await tracker.cleanup();
  });

  test("PaymentScreen validates price floor, whole-Birr amounts, receipt screenshot & API guards", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 190);

    const customer = await createRoleContext(browser, "customer");
    try {
      const holdRes = await customer.context.request.post("/api/payments/checkout-hold", {
        data: {
          partnerType: "venue",
          venueId: skylight.id,
          hallIds: [boardroom.id],
          startTime: `${openDate}T06:00:00.000Z`,
          endTime: `${openDate}T15:00:00.000Z`,
          guestCount: 30,
          notes: "[PW-TEST] PaymentScreen validation",
        },
      });
      expect(holdRes.status()).toBe(201);
      const hold = await holdRes.json();
      tracker.trackBooking(hold.booking.id);

      const minFloor = Number(hold.priceFloor?.minAgreedTotalEtb ?? 1);

      const page = customer.page;
      await page.goto(`/payments/deposit?booking=${encodeURIComponent(hold.booking.id)}`, {
        waitUntil: "domcontentloaded",
      });
      await page.waitForSelector(".chk-hold-timer", { timeout: 20_000 });

      const timer1 = await page.locator(".chk-hold-timer").innerText();
      await page.waitForTimeout(1500);
      const timer2 = await page.locator(".chk-hold-timer").innerText();
      expect(timer2, "Checkout hold countdown timer must tick down").not.toBe(timer1);

      // Submit button must stay disabled until a receipt screenshot is uploaded
      const submitBtn = page.locator("form.chk-card button[type='submit']");
      await page.fill("#pay-agreed-total", String(Math.max(1, minFloor - 1)));
      await page.fill("#pay-amount-etb", "5000.5");
      await expect(
        submitBtn,
        "Submit button must be disabled without a receipt screenshot"
      ).toBeDisabled();
      await expect(page.locator("#pay-agreed-total")).toHaveAttribute(
        "min",
        String(minFloor)
      );
      await expect(page.locator("#pay-amount-etb")).toHaveAttribute("min", "1");

      // Backend API negative tests
      const badPayCases = [
        {
          label: "whitespace referenceCode",
          payload: {
            purpose: "booking_deposit",
            provider: "telebirr",
            bookingId: hold.booking.id,
            agreedTotalEtb: minFloor,
            amountEtb: 10000,
            referenceCode: "   ",
          },
        },
        {
          label: "negative amountEtb",
          payload: {
            purpose: "booking_deposit",
            provider: "telebirr",
            bookingId: hold.booking.id,
            agreedTotalEtb: minFloor,
            amountEtb: -500,
            referenceCode: "PW-REF-NEG",
          },
        },
        {
          label: "below price floor",
          payload: {
            purpose: "booking_deposit",
            provider: "telebirr",
            bookingId: hold.booking.id,
            agreedTotalEtb: 1,
            amountEtb: 1,
            referenceCode: "PW-REF-FLOOR",
          },
        },
      ];

      for (const c of badPayCases) {
        const res = await customer.context.request.post("/api/payments", { data: c.payload });
        const body = await res.json().catch(() => ({}));
        if (body?.payment?.id) tracker.trackPayment(body.payment.id);
        expect(
          res.status(),
          `POST /api/payments (${c.label}) must return 400, got ${res.status()}`
        ).toBeGreaterThanOrEqual(400);
      }
    } finally {
      await customer.context.close();
    }
  });

  test("concurrent double-booking race on POST /api/payments/checkout-hold allows only 1 winner", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 195);

    const customer = await createRoleContext(browser, "customer");
    try {
      const payload = {
        partnerType: "venue",
        venueId: skylight.id,
        hallIds: [boardroom.id],
        startTime: `${openDate}T06:00:00.000Z`,
        endTime: `${openDate}T15:00:00.000Z`,
        guestCount: 25,
        notes: "[PW-TEST] concurrent checkout hold race",
      };

      const [r1, r2] = await Promise.all([
        customer.context.request.post("/api/payments/checkout-hold", { data: payload }),
        customer.context.request.post("/api/payments/checkout-hold", { data: payload }),
      ]);

      const b1 = await r1.json().catch(() => ({}));
      const b2 = await r2.json().catch(() => ({}));
      if (b1?.booking?.id) tracker.trackBooking(b1.booking.id);
      if (b2?.booking?.id) tracker.trackBooking(b2.booking.id);

      const statuses = [r1.status(), r2.status()].sort((a, b) => a - b);
      expect(
        statuses,
        `Concurrent checkout holds for same hall+slot must return [201, 409], got [${statuses.join(", ")}]`
      ).toEqual([201, 409]);
    } finally {
      await customer.context.close();
    }
  });

  test("BREAK 2: manager confirmBooking must not confirm with 0 payment AND deduct commission credit", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 200);

    const walletBefore = await getWalletBalance("venue", skylight.id);
    if (walletBefore !== null) {
      tracker.creditRestore = {
        partnerType: "venue",
        partnerId: skylight.id,
        balanceEtb: walletBefore,
      };
    }

    const customer = await createRoleContext(browser, "customer");
    const manager = await createRoleContext(browser, "manager");
    try {
      const bRes = await customer.context.request.post("/api/bookings", {
        data: {
          venueId: skylight.id,
          hallIds: [boardroom.id],
          startTime: `${openDate}T06:00:00.000Z`,
          endTime: `${openDate}T15:00:00.000Z`,
          guestCount: 25,
          notes: "[PW-TEST] BREAK 2 unpaid confirm",
        },
      });
      expect(bRes.status()).toBe(201);
      const booking = await bRes.json();
      tracker.trackBooking(booking.id);

      const confirmRes = await manager.context.request.post(
        `/api/bookings/${booking.id}/confirm`,
        { data: {} }
      );
      const walletAfter = await getWalletBalance("venue", skylight.id);

      if (confirmRes.status() === 200) {
        const confirmed = await confirmRes.json();
        expect(
          walletAfter,
          `BREAK 2: confirmBooking confirmed an UNPAID booking (amountPaidEtb=${confirmed.amountPaidEtb}) AND deducted commission (${walletBefore} -> ${walletAfter})!`
        ).toBe(walletBefore);
      } else {
        expect(confirmRes.status()).toBeGreaterThanOrEqual(400);
      }
    } finally {
      await customer.context.close();
      await manager.context.close();
    }
  });

  test("BREAK 9: customer cancelling a confirmed booking <24h away must record late-cancel signal or be blocked", async ({
    browser,
  }) => {
    const tomorrow = new Date(Date.now() + 20 * 3600 * 1000).toISOString().slice(0, 10);

    const walletBefore = await getWalletBalance("venue", skylight.id);
    if (walletBefore !== null) {
      tracker.creditRestore = {
        partnerType: "venue",
        partnerId: skylight.id,
        balanceEtb: walletBefore,
      };
    }

    const customer = await createRoleContext(browser, "customer");
    const manager = await createRoleContext(browser, "manager");
    try {
      let booking: { id: string } | null = null;
      for (const hall of skylight.halls) {
        const bRes = await customer.context.request.post("/api/bookings", {
          data: {
            venueId: skylight.id,
            hallIds: [hall.id],
            startTime: `${tomorrow}T09:00:00.000Z`,
            endTime: `${tomorrow}T18:00:00.000Z`,
            guestCount: Math.min(20, hall.capacity),
            notes: "[PW-TEST] BREAK 9 late cancel",
          },
        });
        if (bRes.status() === 201) {
          booking = await bRes.json();
          break;
        }
      }
      expect(booking, "Expected at least one Skylight hall open tomorrow").toBeTruthy();
      tracker.trackBooking(booking!.id);

      const confirmRes = await manager.context.request.post(
        `/api/bookings/${booking!.id}/confirm`,
        { data: {} }
      );
      expect(confirmRes.status()).toBe(200);

      const cancelRes = await customer.context.request.post(
        `/api/bookings/${booking!.id}/cancel`,
        { data: { reason: "Changed mind last minute" } }
      );
      if (cancelRes.status() === 200) {
        const cancelled = (await cancelRes.json()) as Record<string, unknown>;
        const hasLateSignal = Boolean(
          cancelled.cancelledLate ||
            cancelled.lateCancellation ||
            cancelled.isLateCancellation ||
            cancelled.cancellationPolicyFlag ||
            cancelled.retainedDepositFlag
        );
        expect(
          hasLateSignal,
          "BREAK 9: Unilateral customer cancellation of a confirmed booking <24h away succeeded with NO late-cancellation/retained-deposit signal on the booking record"
        ).toBe(true);
      } else {
        expect(cancelRes.status()).toBeGreaterThanOrEqual(400);
      }
    } finally {
      await customer.context.close();
      await manager.context.close();
    }
  });

  test("PaymentScreen handles invalid URL params cleanly and blocks cross-user receipt access", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 205);

    const customer = await createRoleContext(browser, "customer");
    const vendor = await createRoleContext(browser, "vendor");
    try {
      const guards = attachRuntimeGuards(customer.page);
      for (const path of [
        "/payments/deposit",
        "/payments/deposit?booking=not-a-uuid",
        "/payments/deposit?booking=00000000-0000-0000-0000-000000000000",
      ]) {
        await customer.page.goto(path, { waitUntil: "domcontentloaded" });
        await expect(customer.page.locator("body")).toContainText(/Checkout unavailable/i);
      }
      guards.assertClean("PaymentScreen invalid URL params");

      // Create booking as customer and confirm vendor cannot read checkout info or receipt
      const bRes = await customer.context.request.post("/api/bookings", {
        data: {
          venueId: skylight.id,
          hallIds: [boardroom.id],
          startTime: `${openDate}T06:00:00.000Z`,
          endTime: `${openDate}T15:00:00.000Z`,
          guestCount: 25,
          notes: "[PW-TEST] cross-user receipt IDOR",
        },
      });
      const booking = await bRes.json();
      tracker.trackBooking(booking.id);

      const vendorInfoRes = await vendor.context.request.get(
        `/api/payments/checkout-info?bookingId=${encodeURIComponent(booking.id)}`
      );
      expect(
        vendorInfoRes.status(),
        "Unrelated vendor must get 403 on checkout-info"
      ).toBe(403);

      await vendor.page.goto(`/payments/receipt?booking=${encodeURIComponent(booking.id)}`, {
        waitUntil: "domcontentloaded",
      });
      await expect(vendor.page.locator("body")).toContainText(
        /Checkout unavailable|not authorized|Access denied|do not have permission/i
      );
    } finally {
      await customer.context.close();
      await vendor.context.close();
    }
  });
});
