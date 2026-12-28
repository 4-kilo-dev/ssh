import { expect, test } from "@playwright/test";
import { createRoleContext, DEMO_ACCOUNTS } from "./helpers/auth";
import {
  createCleanupTracker,
  getFirstOpenDateForHall,
  getSkylightFixture,
  getWalletSnapshot,
  setWalletBalance,
  withDb,
  type VenueFixture,
} from "./helpers/db";

async function getAccountIdByPhone(phone: string): Promise<string> {
  return withDb(async (db) => {
    const res = await db.query<{ id: string }>(
      `SELECT id FROM accounts WHERE phone = $1 LIMIT 1`,
      [phone]
    );
    if (!res.rows[0]) throw new Error(`Account not found for phone ${phone}`);
    return res.rows[0].id;
  });
}

async function seedPendingBookingPayment(params: {
  bookingId: string;
  venueId: string;
  payerAccountId: string;
  purpose: "booking_deposit" | "booking_balance";
  agreedTotalEtb: number;
  amountEtb: number;
  referenceCode: string;
}): Promise<string> {
  return withDb(async (db) => {
    const res = await db.query<{ id: string }>(
      `INSERT INTO payment_transactions (
        purpose, collector, provider, status, settlement_mode,
        payer_account_id, partner_type, partner_id, venue_id, booking_id,
        amount_etb, agreed_total_etb, reference_code, receipt_image_url
      ) VALUES (
        $1, 'venue', 'telebirr', 'pending_verification', 'direct_to_venue',
        $2, 'venue', $3, $3, $4,
        $5, $6, $7, $8
      ) RETURNING id`,
      [
        params.purpose,
        params.payerAccountId,
        params.venueId,
        params.bookingId,
        params.amountEtb,
        params.agreedTotalEtb,
        params.referenceCode,
        `/api/uploads/receipt/file?key=${encodeURIComponent(`receipts/${params.payerAccountId}/pw-test.jpg`)}`,
      ]
    );
    return res.rows[0].id;
  });
}

test.describe("New lifecycle guards: renegotiation exploits, hold renewal dead code, confirmed_unpaid, BREAK 5/9 & cron", () => {
  let skylight: VenueFixture;
  let customerAccountId: string;
  const tracker = createCleanupTracker();

  test.beforeAll(async () => {
    skylight = await getSkylightFixture();
    customerAccountId = await getAccountIdByPhone(DEMO_ACCOUNTS.customer.phone);
  });

  test.afterEach(async () => {
    await tracker.cleanup();
  });

  test("renegotiate DOWN -> UP -> DOWN must not mint free credit via stale idempotency keys", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 220);

    const origWallet = await getWalletSnapshot("venue", skylight.id);
    expect(origWallet).toBeTruthy();
    tracker.creditRestore = {
      partnerType: "venue",
      partnerId: skylight.id,
      balanceEtb: origWallet!.balanceEtb,
      totalCommissionDeductedEtb: origWallet!.totalCommissionDeductedEtb,
      isCreditListed: origWallet!.isCreditListed,
    };
    await setWalletBalance("venue", skylight.id, 500_000, true);
    const startSnap = (await getWalletSnapshot("venue", skylight.id))!;

    const customer = await createRoleContext(browser, "customer");
    const manager = await createRoleContext(browser, "manager");
    try {
      const bRes = await customer.context.request.post("/api/bookings", {
        data: {
          venueId: skylight.id,
          hallIds: [boardroom.id],
          startTime: `${openDate}T06:00:00.000Z`,
          endTime: `${openDate}T15:00:00.000Z`,
          guestCount: 40,
          notes: "[PW-TEST] DOWN->UP->DOWN credit exploit",
        },
      });
      expect(bRes.status()).toBe(201);
      const booking = await bRes.json();
      tracker.trackBooking(booking.id);

      const initialTotal = Math.max(booking.subtotalEtb, skylight.startingPriceEtb);
      const loweredTotal = Math.ceil(initialTotal * 0.85);
      // Bump up from initial subtotal to initialTotal (if higher), then down to loweredTotal, then back up to initialTotal
      const payId = await seedPendingBookingPayment({
        bookingId: booking.id,
        venueId: skylight.id,
        payerAccountId: customerAccountId,
        purpose: "booking_deposit",
        agreedTotalEtb: initialTotal,
        amountEtb: 20_000,
        referenceCode: `PW-EXPLOIT-${Date.now()}`,
      });
      tracker.trackPayment(payId);

      const approveRes = await manager.context.request.post(`/api/payments/${payId}/verify`, {
        data: { action: "approve" },
      });
      expect(approveRes.status()).toBe(200);

      const afterConfirm = (await getWalletSnapshot("venue", skylight.id))!;
      expect(afterConfirm.balanceEtb).toBeLessThan(startSnap.balanceEtb);

      // Step 1: Renegotiate DOWN to loweredTotal -> credits back commission
      const down1 = await manager.context.request.patch(
        `/api/bookings/${booking.id}/agreed-total`,
        { data: { newAgreedTotalEtb: loweredTotal, reason: "Discount agreed" } }
      );
      expect(down1.status()).toBe(200);
      const afterDown1 = (await getWalletSnapshot("venue", skylight.id))!;
      expect(afterDown1.balanceEtb).toBeGreaterThan(afterConfirm.balanceEtb);

      // Step 2: Renegotiate back UP to exact original initialTotal
      // BUG CHECK: deal_debit:booking:<id>:<initialTotal> already exists in partner_credit_ledger,
      // so deductCreditForConfirmedDeal silently returns deductedEtb: 0 and skips re-debiting!
      const up1 = await manager.context.request.patch(
        `/api/bookings/${booking.id}/agreed-total`,
        { data: { newAgreedTotalEtb: initialTotal, reason: "Restored full scope" } }
      );
      expect(up1.status()).toBe(200);
      const afterUp1 = (await getWalletSnapshot("venue", skylight.id))!;
      expect(
        afterUp1.balanceEtb,
        `INFINITE CREDIT EXPLOIT: Renegotiating DOWN (${initialTotal}->${loweredTotal}) credited back commission, then back UP (${loweredTotal}->${initialTotal}) FAILED to re-deduct due to reused deal_debit idempotency key! Expected ${afterConfirm.balanceEtb}, got ${afterUp1.balanceEtb}.`
      ).toBe(afterConfirm.balanceEtb);

      // Step 3: Renegotiate DOWN again -> net wallet must NEVER exceed startSnap.balanceEtb
      const down2 = await manager.context.request.patch(
        `/api/bookings/${booking.id}/agreed-total`,
        { data: { newAgreedTotalEtb: loweredTotal + 100, reason: "Second discount" } }
      );
      expect(down2.status()).toBe(200);
      const afterDown2 = (await getWalletSnapshot("venue", skylight.id))!;
      expect(
        afterDown2.balanceEtb,
        `Wallet balance (${afterDown2.balanceEtb}) exceeded pre-booking balance (${startSnap.balanceEtb})!`
      ).toBeLessThanOrEqual(startSnap.balanceEtb);
    } finally {
      await customer.context.close();
      await manager.context.close();
    }
  });

  test("concurrent PATCH /api/bookings/[id]/agreed-total must not double-credit-back commission", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 225);

    const origWallet = await getWalletSnapshot("venue", skylight.id);
    expect(origWallet).toBeTruthy();
    tracker.creditRestore = {
      partnerType: "venue",
      partnerId: skylight.id,
      balanceEtb: origWallet!.balanceEtb,
      totalCommissionDeductedEtb: origWallet!.totalCommissionDeductedEtb,
      isCreditListed: origWallet!.isCreditListed,
    };
    await setWalletBalance("venue", skylight.id, 500_000, true);

    const customer = await createRoleContext(browser, "customer");
    const manager = await createRoleContext(browser, "manager");
    try {
      const bRes = await customer.context.request.post("/api/bookings", {
        data: {
          venueId: skylight.id,
          hallIds: [boardroom.id],
          startTime: `${openDate}T06:00:00.000Z`,
          endTime: `${openDate}T15:00:00.000Z`,
          guestCount: 40,
          notes: "[PW-TEST] concurrent renegotiation race",
        },
      });
      expect(bRes.status()).toBe(201);
      const booking = await bRes.json();
      tracker.trackBooking(booking.id);

      const startTotal = Math.max(booking.subtotalEtb, skylight.startingPriceEtb, 200_000);
      const payId = await seedPendingBookingPayment({
        bookingId: booking.id,
        venueId: skylight.id,
        payerAccountId: customerAccountId,
        purpose: "booking_deposit",
        agreedTotalEtb: startTotal,
        amountEtb: 20_000,
        referenceCode: `PW-RACE-${Date.now()}`,
      });
      tracker.trackPayment(payId);

      await manager.context.request.post(`/api/payments/${payId}/verify`, {
        data: { action: "approve" },
      });

      const afterConfirm = (await getWalletSnapshot("venue", skylight.id))!;
      const t1 = Math.ceil(startTotal * 0.9);
      const t2 = Math.ceil(startTotal * 0.85);

      const [r1, r2] = await Promise.all([
        manager.context.request.patch(`/api/bookings/${booking.id}/agreed-total`, {
          data: { newAgreedTotalEtb: t1, reason: "Race 1" },
        }),
        manager.context.request.patch(`/api/bookings/${booking.id}/agreed-total`, {
          data: { newAgreedTotalEtb: t2, reason: "Race 2" },
        }),
      ]);

      const b1 = await r1.json().catch(() => ({}));
      const b2 = await r2.json().catch(() => ({}));
      const totalCreditedBack =
        Number(b1?.creditedBackEtb ?? 0) + Number(b2?.creditedBackEtb ?? 0);

      // Measure actual commission rate from ledger so assertion is config-independent
      const finalRes = await manager.context.request.get(`/api/bookings/${booking.id}`);
      const finalBooking = await finalRes.json();
      const afterRace = (await getWalletSnapshot("venue", skylight.id))!;
      const walletGain = afterRace.balanceEtb - afterConfirm.balanceEtb;

      const minPossibleRemainingRatio = finalBooking.agreedTotalEtb / startTotal;
      const startSnap = 500_000;
      const initialDebit = startSnap - afterConfirm.balanceEtb;
      const maxLegitimateCreditBack = Math.ceil(initialDebit * (1 - minPossibleRemainingRatio)) + 5;

      expect(
        walletGain,
        `CONCURRENT DOUBLE CREDIT-BACK: Total gained=${walletGain} (responses=${totalCreditedBack}), max legitimate=${maxLegitimateCreditBack} (initialDebit=${initialDebit}, finalTotal=${finalBooking.agreedTotalEtb}/${startTotal})`
      ).toBeLessThanOrEqual(maxLegitimateCreditBack);
    } finally {
      await customer.context.close();
      await manager.context.close();
    }
  });

  test("PATCH /api/bookings/[id]/agreed-total validates decimal, boolean, zero, negative, floor & RBAC", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 230);

    const customer = await createRoleContext(browser, "customer");
    const manager = await createRoleContext(browser, "manager");
    try {
      const bRes = await customer.context.request.post("/api/bookings", {
        data: {
          venueId: skylight.id,
          hallIds: [boardroom.id],
          startTime: `${openDate}T06:00:00.000Z`,
          endTime: `${openDate}T15:00:00.000Z`,
          guestCount: 30,
          notes: "[PW-TEST] agreed-total validation",
        },
      });
      const booking = await bRes.json();
      tracker.trackBooking(booking.id);

      // Customer must be rejected (403)
      const custRes = await customer.context.request.patch(
        `/api/bookings/${booking.id}/agreed-total`,
        { data: { newAgreedTotalEtb: booking.subtotalEtb } }
      );
      expect(custRes.status(), "Customer must get 403 on agreed-total").toBe(403);

      // Decimal MUST be rejected (400), not silently Math.trunc'd to an integer!
      const decimalRes = await manager.context.request.patch(
        `/api/bookings/${booking.id}/agreed-total`,
        { data: { newAgreedTotalEtb: booking.subtotalEtb + 0.75 } }
      );
      expect(
        decimalRes.status(),
        "Decimal newAgreedTotalEtb must return 400, not silently truncate"
      ).toBe(400);

      for (const bad of [
        { label: "boolean true", val: true },
        { label: "zero", val: 0 },
        { label: "negative", val: -5000 },
        { label: "string NaN", val: "abc" },
        { label: "below price floor (1 ETB)", val: 1 },
      ]) {
        const res = await manager.context.request.patch(
          `/api/bookings/${booking.id}/agreed-total`,
          { data: { newAgreedTotalEtb: bad.val } }
        );
        expect(
          res.status(),
          `agreed-total with ${bad.label} must return 400, got ${res.status()}`
        ).toBe(400);
      }

      // Cancelled booking must reject renegotiation
      await customer.context.request.post(`/api/bookings/${booking.id}/cancel`, { data: {} });
      const cancelRes = await manager.context.request.patch(
        `/api/bookings/${booking.id}/agreed-total`,
        { data: { newAgreedTotalEtb: booking.subtotalEtb } }
      );
      expect(cancelRes.status(), "Cancelled booking must reject agreed-total").toBeGreaterThanOrEqual(
        400
      );
    } finally {
      await customer.context.close();
      await manager.context.close();
    }
  });

  test("MAX_CHECKOUT_HOLD_RENEWALS = 1 is reachable after a hold lapses (Refresh 30m Hold)", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 235);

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
          notes: "[PW-TEST] hold renewal reachability",
        },
      });
      expect(holdRes.status()).toBe(201);
      const hold = await holdRes.json();
      tracker.trackBooking(hold.booking.id);

      // Force hold expiry in DB (simulating customer coming back at 30:01 and clicking "Refresh 30m Hold")
      await withDb(async (db) => {
        await db.query(
          `UPDATE bookings SET checkout_hold_expires_at = NOW() - INTERVAL '1 minute' WHERE id = $1`,
          [hold.booking.id]
        );
      });

      const renewRes = await customer.context.request.post("/api/payments/checkout-hold", {
        data: { partnerType: "venue", bookingId: hold.booking.id },
      });
      const renewBody = await renewRes.json().catch(() => ({}));
      expect(
        renewRes.status(),
        `DEAD CODE BUG: Refreshing an expired checkout hold failed with ${renewRes.status()} (${renewBody?.error}) because releaseExpiredCheckoutHolds() cancelled it before the MAX_CHECKOUT_HOLD_RENEWALS check could run!`
      ).toBe(201);
      expect(renewBody.booking?.checkoutHoldRenewals).toBe(1);
    } finally {
      await customer.context.close();
    }
  });

  test("confirmed_unpaid booking must NOT reveal venueContact or bypass chat moderation", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 240);

    const customer = await createRoleContext(browser, "customer");
    const manager = await createRoleContext(browser, "manager");
    try {
      const inqRes = await customer.context.request.post("/api/inquiries", {
        data: {
          venueId: skylight.id,
          subject: "[PW-TEST] confirmed_unpaid contact leak",
          initialMessage: "Inquiry linked to unpaid confirm",
          eventDate: openDate,
          guestCount: 25,
        },
      });
      const inq = await inqRes.json();
      tracker.trackInquiry(inq.id);

      const bRes = await customer.context.request.post("/api/bookings", {
        data: {
          venueId: skylight.id,
          hallIds: [boardroom.id],
          startTime: `${openDate}T06:00:00.000Z`,
          endTime: `${openDate}T15:00:00.000Z`,
          guestCount: 25,
          inquiryConversationId: inq.id,
        },
      });
      const booking = await bRes.json();
      tracker.trackBooking(booking.id);

      // Manager confirms WITHOUT any payment -> holdStage = confirmed_unpaid
      const confirmRes = await manager.context.request.post(`/api/bookings/${booking.id}/confirm`, {
        data: {},
      });
      const confirmed = await confirmRes.json();
      expect(confirmed.holdStage).toBe("confirmed_unpaid");

      const detailRes = await customer.context.request.get(`/api/inquiries/${inq.id}`);
      const detail = await detailRes.json();
      expect(
        detail.venueContact,
        "CONTACT LEAK: GET /api/inquiries/[id] exposed venueContact for a confirmed_unpaid booking (amountPaidEtb=0)!"
      ).toBeNull();
    } finally {
      await customer.context.close();
      await manager.context.close();
    }
  });

  test("confirmed_unpaid booking with rejected first deposit must not masquerade as balance_payment_rejected", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 245);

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
        },
      });
      const booking = await bRes.json();
      tracker.trackBooking(booking.id);

      await manager.context.request.post(`/api/bookings/${booking.id}/confirm`, { data: {} });

      // Customer submits a fake FIRST deposit on the confirmed_unpaid booking
      const payId = await seedPendingBookingPayment({
        bookingId: booking.id,
        venueId: skylight.id,
        payerAccountId: customerAccountId,
        purpose: "booking_deposit",
        agreedTotalEtb: booking.subtotalEtb,
        amountEtb: 15_000,
        referenceCode: `PW-FAKE-DEP-${Date.now()}`,
      });
      tracker.trackPayment(payId);

      const rejRes = await manager.context.request.post(`/api/payments/${payId}/verify`, {
        data: { action: "reject", rejectionReason: "Fake receipt" },
      });
      expect(rejRes.status()).toBe(200);

      const afterRes = await manager.context.request.get(`/api/bookings/${booking.id}`);
      const after = await afterRes.json();
      expect(
        after.paymentIssueFlag,
        "BREAK 5 GAP: Rejecting a FIRST deposit on an UNPAID booking (amountPaidEtb=0) incorrectly flagged it as 'balance_payment_rejected' while keeping status='confirmed'!"
      ).not.toBe("balance_payment_rejected");
    } finally {
      await customer.context.close();
      await manager.context.close();
    }
  });

  test("cancelBooking rejects customer cancelling an in-progress event and distinguishes venue late cancel", async ({
    browser,
  }) => {
    const customer = await createRoleContext(browser, "customer");
    const manager = await createRoleContext(browser, "manager");
    try {
      // 1. In-progress confirmed booking (started 1h ago, ends 4h from now)
      const nowMs = Date.now();
      const startInProgress = new Date(nowMs - 3600 * 1000).toISOString();
      const endInProgress = new Date(nowMs + 4 * 3600 * 1000).toISOString();
      let inProgBooking: { id: string } | null = null;
      for (const hall of skylight.halls) {
        const res = await customer.context.request.post("/api/bookings", {
          data: {
            venueId: skylight.id,
            hallIds: [hall.id],
            startTime: startInProgress,
            endTime: endInProgress,
            guestCount: Math.min(20, hall.capacity),
            notes: "[PW-TEST] in-progress cancel check",
          },
        });
        if (res.status() === 201) {
          inProgBooking = await res.json();
          break;
        }
      }
      if (inProgBooking) {
        tracker.trackBooking(inProgBooking.id);
        await manager.context.request.post(`/api/bookings/${inProgBooking.id}/confirm`, {
          data: {},
        });
        const cancelRes = await customer.context.request.post(
          `/api/bookings/${inProgBooking.id}/cancel`,
          { data: { reason: "Event already started" } }
        );
        expect(
          cancelRes.status(),
          "Customer must NOT be allowed to cancel a confirmed booking after startTime has passed (in-progress event)"
        ).toBeGreaterThanOrEqual(400);
      }

      // 2. Venue-initiated cancellation within 48h should NOT set customer-blaming cancelledLate=true
      const in12h = new Date(nowMs + 12 * 3600 * 1000).toISOString();
      const in18h = new Date(nowMs + 18 * 3600 * 1000).toISOString();
      let venueCancelBooking: { id: string } | null = null;
      for (const hall of skylight.halls) {
        const res = await customer.context.request.post("/api/bookings", {
          data: {
            venueId: skylight.id,
            hallIds: [hall.id],
            startTime: in12h,
            endTime: in18h,
            guestCount: Math.min(20, hall.capacity),
            notes: "[PW-TEST] venue late cancel check",
          },
        });
        if (res.status() === 201) {
          venueCancelBooking = await res.json();
          break;
        }
      }
      if (venueCancelBooking) {
        tracker.trackBooking(venueCancelBooking.id);
        await manager.context.request.post(`/api/bookings/${venueCancelBooking.id}/confirm`, {
          data: {},
        });
        const mgrCancelRes = await manager.context.request.post(
          `/api/bookings/${venueCancelBooking.id}/cancel`,
          { data: { reason: "Maintenance emergency" } }
        );
        expect(mgrCancelRes.status()).toBe(200);
        const cancelled = await mgrCancelRes.json();
        expect(
          cancelled.cancelledLate,
          "Venue-initiated cancellation within 48h sets cancelledLate=true with no cancelledBy field, indistinguishable from customer late cancel"
        ).toBe(false);
      }
    } finally {
      await customer.context.close();
      await manager.context.close();
    }
  });

  test("/api/cron/booking-sweep enforces auth and returns sweep counters", async ({ browser }) => {
    // Unauthenticated
    const anonCtx = await browser.newContext();
    try {
      const g = await anonCtx.request.get("/api/cron/booking-sweep");
      expect(g.status()).toBe(401);
      const p = await anonCtx.request.post("/api/cron/booking-sweep");
      expect(p.status()).toBe(401);
    } finally {
      await anonCtx.close();
    }

    // Customer
    const cust = await createRoleContext(browser, "customer");
    try {
      const r = await cust.context.request.post("/api/cron/booking-sweep");
      expect(r.status()).toBe(401);
    } finally {
      await cust.context.close();
    }

    // Ops & Super Admin
    for (const role of ["opsAdmin", "superAdmin"] as const) {
      const ctx = await createRoleContext(browser, role);
      try {
        const r = await ctx.context.request.post("/api/cron/booking-sweep");
        expect(r.status()).toBe(200);
        const body = await r.json();
        expect(typeof body.expiredHoldsReleased).toBe("number");
        expect(typeof body.overdueVerificationsEscalated).toBe("number");
      } finally {
        await ctx.context.close();
      }
    }
  });
});
