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

async function seedAndApproveDeposit(params: {
  bookingId: string;
  venueId: string;
  agreedTotalEtb: number;
  amountEtb: number;
  managerRequest: { post: (url: string, opts: { data: unknown }) => Promise<{ status: () => number }> };
  tracker: ReturnType<typeof createCleanupTracker>;
}): Promise<void> {
  const customerAccountId = await withDb(async (db) => {
    const res = await db.query<{ id: string }>(
      `SELECT id FROM accounts WHERE phone = $1 LIMIT 1`,
      [DEMO_ACCOUNTS.customer.phone]
    );
    if (!res.rows[0]) throw new Error("Customer account not found");
    return res.rows[0].id;
  });

  const payId = await withDb(async (db) => {
    const res = await db.query<{ id: string }>(
      `INSERT INTO payment_transactions (
        purpose, collector, provider, status, settlement_mode,
        payer_account_id, partner_type, partner_id, venue_id, booking_id,
        amount_etb, agreed_total_etb, reference_code, receipt_image_url
      ) VALUES (
        'booking_deposit', 'venue', 'telebirr', 'pending_verification', 'direct_to_venue',
        $1, 'venue', $2, $2, $3,
        $4, $5, $6, $7
      ) RETURNING id`,
      [
        customerAccountId,
        params.venueId,
        params.bookingId,
        params.amountEtb,
        params.agreedTotalEtb,
        `PW-INH-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        `/api/uploads/receipt/file?key=${encodeURIComponent(`receipts/${customerAccountId}/pw-test.jpg`)}`,
      ]
    );
    return res.rows[0].id;
  });
  params.tracker.trackPayment(payId);

  const approveRes = await params.managerRequest.post(`/api/payments/${payId}/verify`, {
    data: { action: "approve" },
  });
  expect(approveRes.status(), "Deposit approval should succeed").toBe(200);
}

test.describe("Inquiry thread scoping, moderation, declined guards & My Bookings", () => {
  let skylight: VenueFixture;
  const tracker = createCleanupTracker();

  test.beforeAll(async () => {
    skylight = await getSkylightFixture();
  });

  test.afterEach(async () => {
    await tracker.cleanup();
  });

  test("strict per-thread isolation between confirmed Thread A and pending Thread B", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 140);

    const customer = await createRoleContext(browser, "customer");
    const manager = await createRoleContext(browser, "manager");
    try {
      // Thread A with confirmed booking
      const inqARes = await customer.context.request.post("/api/inquiries", {
        data: {
          venueId: skylight.id,
          subject: "[PW-TEST] Thread A confirmed",
          initialMessage: "Booking request A",
          eventDate: openDate,
          guestCount: 30,
        },
      });
      expect(inqARes.status()).toBe(201);
      const inqA = await inqARes.json();
      tracker.trackInquiry(inqA.id);

      const origWallet = await getWalletSnapshot("venue", skylight.id);
      if (origWallet) {
        tracker.creditRestore = {
          partnerType: "venue",
          partnerId: skylight.id,
          balanceEtb: origWallet.balanceEtb,
          totalCommissionDeductedEtb: origWallet.totalCommissionDeductedEtb,
          isCreditListed: origWallet.isCreditListed,
        };
        await setWalletBalance("venue", skylight.id, 500_000, true);
      }

      const bookingARes = await customer.context.request.post("/api/bookings", {
        data: {
          venueId: skylight.id,
          hallIds: [boardroom.id],
          startTime: `${openDate}T06:00:00.000Z`,
          endTime: `${openDate}T15:00:00.000Z`,
          guestCount: 30,
          inquiryConversationId: inqA.id,
          notes: "[PW-TEST] Linked booking A",
        },
      });
      expect(bookingARes.status()).toBe(201);
      const bookingA = await bookingARes.json();
      tracker.trackBooking(bookingA.id);

      await seedAndApproveDeposit({
        bookingId: bookingA.id,
        venueId: skylight.id,
        agreedTotalEtb: Math.max(bookingA.subtotalEtb, skylight.startingPriceEtb),
        amountEtb: 20_000,
        managerRequest: manager.context.request,
        tracker,
      });

      // Thread B pending inquiry (same customer + venue)
      const inqBRes = await customer.context.request.post("/api/inquiries", {
        data: {
          venueId: skylight.id,
          subject: "[PW-TEST] Thread B pending",
          initialMessage: "Separate inquiry B",
          eventDate: openDate,
          guestCount: 25,
        },
      });
      expect(inqBRes.status()).toBe(201);
      const inqB = await inqBRes.json();
      tracker.trackInquiry(inqB.id);

      // API verification on Thread B
      const getBRes = await customer.context.request.get(`/api/inquiries/${inqB.id}`);
      expect(getBRes.status()).toBe(200);
      const getB = await getBRes.json();
      expect(getB.linkedBookings, "Thread B must not inherit Thread A booking").toEqual([]);
      expect(getB.linkedPayments, "Thread B must not inherit Thread A payments").toEqual([]);
      expect(getB.contactInheritedFromPriorBooking).toBe(true);
      expect(getB.venueContact, "venueContact unlocked via prior confirmed booking").toBeTruthy();

      // UI verification on Thread B
      await customer.page.goto(`/my-inquiries/venue-${inqB.id}`, { waitUntil: "domcontentloaded" });
      await customer.page.waitForSelector(".msg-app", { timeout: 20_000 });
      await expect(
        customer.page.getByRole("button", { name: /Proceed to Payment/i }),
        "Pending Thread B must not show Proceed to Payment before quote/acceptance"
      ).toHaveCount(0);
      await expect(customer.page.locator(".msg-app")).toContainText(
        /earlier confirmed booking/i
      );
    } finally {
      await customer.context.close();
      await manager.context.close();
    }
  });

  test("moderation must not flag contact info when venueContact is already inherited & unlocked", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 145);

    const customer = await createRoleContext(browser, "customer");
    const manager = await createRoleContext(browser, "manager");
    try {
      // Thread A confirmed
      const inqARes = await customer.context.request.post("/api/inquiries", {
        data: {
          venueId: skylight.id,
          subject: "[PW-TEST] Mod A",
          initialMessage: "Thread A",
          eventDate: openDate,
          guestCount: 25,
        },
      });
      const inqA = await inqARes.json();
      tracker.trackInquiry(inqA.id);

      const origWallet = await getWalletSnapshot("venue", skylight.id);
      if (origWallet) {
        tracker.creditRestore = {
          partnerType: "venue",
          partnerId: skylight.id,
          balanceEtb: origWallet.balanceEtb,
          totalCommissionDeductedEtb: origWallet.totalCommissionDeductedEtb,
          isCreditListed: origWallet.isCreditListed,
        };
        await setWalletBalance("venue", skylight.id, 500_000, true);
      }

      const bookingARes = await customer.context.request.post("/api/bookings", {
        data: {
          venueId: skylight.id,
          hallIds: [boardroom.id],
          startTime: `${openDate}T06:00:00.000Z`,
          endTime: `${openDate}T15:00:00.000Z`,
          guestCount: 25,
          inquiryConversationId: inqA.id,
        },
      });
      const bookingA = await bookingARes.json();
      tracker.trackBooking(bookingA.id);
      await seedAndApproveDeposit({
        bookingId: bookingA.id,
        venueId: skylight.id,
        agreedTotalEtb: Math.max(bookingA.subtotalEtb, skylight.startingPriceEtb),
        amountEtb: 20_000,
        managerRequest: manager.context.request,
        tracker,
      });

      // Thread B where GET /api/inquiries/[B] ALREADY reveals venueContact
      const inqBRes = await customer.context.request.post("/api/inquiries", {
        data: {
          venueId: skylight.id,
          subject: "[PW-TEST] Mod B",
          initialMessage: "Thread B",
          eventDate: openDate,
          guestCount: 20,
        },
      });
      const inqB = await inqBRes.json();
      tracker.trackInquiry(inqB.id);

      const getB = await (await customer.context.request.get(`/api/inquiries/${inqB.id}`)).json();
      expect(getB.contactInheritedFromPriorBooking).toBe(true);
      expect(getB.venueContact).toBeTruthy();

      // Send a phone number in Thread B
      const msgRes = await customer.context.request.post(`/api/inquiries/${inqB.id}/messages`, {
        data: { content: "I will call 0911223344 regarding the hall setup" },
      });
      expect(msgRes.status()).toBe(201);
      const msg = await msgRes.json();
      expect(
        msg.moderationFlagged,
        "Moderation must not flag/redact phone numbers when venueContact is already unlocked for this customer+venue pair"
      ).toBe(false);
    } finally {
      await customer.context.close();
      await manager.context.close();
    }
  });

  test("declined inquiry blocks checkout hold via API and cannot be re-accepted", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 150);

    const customer = await createRoleContext(browser, "customer");
    const manager = await createRoleContext(browser, "manager");
    try {
      const inqRes = await customer.context.request.post("/api/inquiries", {
        data: {
          venueId: skylight.id,
          subject: "[PW-TEST] Declined guard",
          initialMessage: "Please confirm availability",
          eventDate: openDate,
          guestCount: 30,
        },
      });
      const inq = await inqRes.json();
      tracker.trackInquiry(inq.id);

      const declineRes = await manager.context.request.patch(`/api/inquiries/${inq.id}`, {
        data: { decision: "declined" },
      });
      expect(declineRes.status()).toBe(200);

      // Manager must not be able to re-accept a declined inquiry
      const reAcceptRes = await manager.context.request.patch(`/api/inquiries/${inq.id}`, {
        data: { decision: "accepted" },
      });
      const afterReAccept = await reAcceptRes.json().catch(() => ({}));
      expect(afterReAccept.bookingDecision ?? "declined").toBe("declined");

      // Customer UI must hide Proceed to Payment
      await customer.page.goto(`/my-inquiries/venue-${inq.id}`, { waitUntil: "domcontentloaded" });
      await customer.page.waitForSelector(".msg-app", { timeout: 20_000 });
      await expect(
        customer.page.getByRole("button", { name: /Proceed to Payment/i })
      ).toHaveCount(0);

      // Direct API bypass: checkout-hold linked to declined inquiry MUST be rejected
      const holdRes = await customer.context.request.post("/api/payments/checkout-hold", {
        data: {
          partnerType: "venue",
          venueId: skylight.id,
          hallIds: [boardroom.id],
          startTime: `${openDate}T06:00:00.000Z`,
          endTime: `${openDate}T15:00:00.000Z`,
          guestCount: 30,
          inquiryConversationId: inq.id,
        },
      });
      const holdBody = await holdRes.json().catch(() => ({}));
      if (holdBody?.booking?.id) {
        tracker.trackBooking(holdBody.booking.id);
      }
      expect(
        holdRes.status(),
        `POST /api/payments/checkout-hold must reject declined inquiryConversationId=${inq.id}, got ${holdRes.status()}`
      ).toBeGreaterThanOrEqual(400);
    } finally {
      await customer.context.close();
      await manager.context.close();
    }
  });

  test("GET /api/inquiries/[id] returns linked booking even after 10 newer bookings exist", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const baseDate = await getFirstOpenDateForHall(boardroom.id, 160);
    const customer = await createRoleContext(browser, "customer");
    try {
      const inqRes = await customer.context.request.post("/api/inquiries", {
        data: {
          venueId: skylight.id,
          subject: "[PW-TEST] Limit 10 truncation",
          initialMessage: "Old linked inquiry",
          eventDate: baseDate,
          guestCount: 25,
        },
      });
      const inq = await inqRes.json();
      tracker.trackInquiry(inq.id);

      const oldBookingRes = await customer.context.request.post("/api/bookings", {
        data: {
          venueId: skylight.id,
          hallIds: [boardroom.id],
          startTime: `${baseDate}T06:00:00.000Z`,
          endTime: `${baseDate}T15:00:00.000Z`,
          guestCount: 25,
          inquiryConversationId: inq.id,
        },
      });
      expect(oldBookingRes.status()).toBe(201);
      const oldBooking = await oldBookingRes.json();
      tracker.trackBooking(oldBooking.id);

      // Create 10 newer bookings on genuinely-open, non-overlapping dates. Picking
      // dates by blindly incrementing from baseDate collides with pre-existing slot
      // claims in the seeded DB, so resolve each next open date and exclude the ones
      // we have already taken (including baseDate).
      const usedDates = new Set<string>([baseDate]);
      for (let i = 1; i <= 10; i++) {
        const day = await getFirstOpenDateForHall(boardroom.id, 160, usedDates);
        usedDates.add(day);
        const bRes = await customer.context.request.post("/api/bookings", {
          data: {
            venueId: skylight.id,
            hallIds: [boardroom.id],
            startTime: `${day}T06:00:00.000Z`,
            endTime: `${day}T15:00:00.000Z`,
            guestCount: 20,
            notes: `[PW-TEST] newer booking #${i}`,
          },
        });
        expect(bRes.status(), `Newer booking #${i} should succeed`).toBe(201);
        const b = await bRes.json();
        tracker.trackBooking(b.id);
      }

      const detailRes = await customer.context.request.get(`/api/inquiries/${inq.id}`);
      expect(detailRes.status()).toBe(200);
      const detail = await detailRes.json();
      const ids: string[] = (detail.linkedBookings ?? []).map((b: { id: string }) => b.id);
      expect(
        ids,
        "GET /api/inquiries/[id] must filter by inquiryConversationId in SQL before applying .limit(10)"
      ).toContain(oldBooking.id);
    } finally {
      await customer.context.close();
    }
  });

  test("My Bookings avoids duplicate rows, drops cancelled requests, and omits dateless Q&A inquiries", async ({
    browser,
  }) => {
    const boardroom = skylight.halls.find((h) => h.capacity === 60)!;
    const openDate = await getFirstOpenDateForHall(boardroom.id, 185);
    const customer = await createRoleContext(browser, "customer");
    try {
      // Inquiry T_req linked to requested booking B_req
      const uniqueTag = `PW-DEDUP-${Date.now()}`;
      const inqReqRes = await customer.context.request.post("/api/inquiries", {
        data: {
          venueId: skylight.id,
          subject: `${uniqueTag} Booking`,
          initialMessage: `Booking request ${uniqueTag}`,
          eventDate: openDate,
          guestCount: 30,
        },
      });
      const inqReq = await inqReqRes.json();
      tracker.trackInquiry(inqReq.id);

      const bookingRes = await customer.context.request.post("/api/bookings", {
        data: {
          venueId: skylight.id,
          hallIds: [boardroom.id],
          startTime: `${openDate}T06:00:00.000Z`,
          endTime: `${openDate}T15:00:00.000Z`,
          guestCount: 30,
          inquiryConversationId: inqReq.id,
        },
      });
      const booking = await bookingRes.json();
      tracker.trackBooking(booking.id);

      // Plain Q&A inquiry with NO eventDate
      const qnaTag = `PW-QNA-${Date.now()}`;
      const qnaRes = await customer.context.request.post("/api/inquiries", {
        data: {
          venueId: skylight.id,
          subject: `${qnaTag} Parking question`,
          initialMessage: "Do you have free parking?",
        },
      });
      const qna = await qnaRes.json();
      tracker.trackInquiry(qna.id);

      await customer.page.goto("/my-bookings", { waitUntil: "domcontentloaded" });
      await customer.page.waitForSelector(".booking-row", { timeout: 20_000 });

      // Plain dateless Q&A inquiry must NOT show up as a pending booking request
      const pendingSection = customer.page.locator('section[aria-label="Pending venue requests"]');
      const qnaVisible = await pendingSection.getByText(qnaTag).count();
      expect(qnaVisible, "Dateless Q&A inquiry should not appear under Pending venue requests").toBe(
        0
      );

      // Linked requested booking must NOT appear both in Pending venue requests AND in Bookings list
      const duplicateInPending = await pendingSection
        .locator("article.booking-row", { hasText: inqReq.id.slice(0, 8) })
        .count();
      const inPendingByDate = await pendingSection.locator("article.booking-row").filter({
        hasText: skylight.name,
      }).filter({ hasText: "30" }).count();
      expect(
        duplicateInPending + inPendingByDate,
        "Inquiry linked to an existing booking row should not be duplicated under Pending venue requests"
      ).toBe(0);

      // Cancel booking -> inquiry must NOT remain listed as a Requested pending venue request
      await customer.context.request.post(`/api/bookings/${booking.id}/cancel`, { data: {} });
      await customer.page.reload({ waitUntil: "domcontentloaded" });
      await customer.page.waitForSelector(".booking-row", { timeout: 20_000 });

      const stillPendingAfterCancel = await customer.page
        .locator('section[aria-label="Pending venue requests"] article.booking-row', {
          hasText: skylight.name,
        })
        .filter({ hasText: "30" })
        .count();
      expect(
        stillPendingAfterCancel,
        "Cancelled booking's inquiry should not remain in Pending venue requests"
      ).toBe(0);
    } finally {
      await customer.context.close();
    }
  });

  test("IDOR: unrelated vendor cannot read, message, or decide another customer's venue inquiry", async ({
    browser,
  }) => {
    const customer = await createRoleContext(browser, "customer");
    const vendor = await createRoleContext(browser, "vendor");
    try {
      const inqRes = await customer.context.request.post("/api/inquiries", {
        data: {
          venueId: skylight.id,
          subject: "[PW-TEST] IDOR check",
          initialMessage: "Private message for venue",
        },
      });
      const inq = await inqRes.json();
      tracker.trackInquiry(inq.id);

      const getRes = await vendor.context.request.get(`/api/inquiries/${inq.id}`);
      expect(getRes.status(), "Vendor GET other user's inquiry").toBe(403);

      const msgRes = await vendor.context.request.post(`/api/inquiries/${inq.id}/messages`, {
        data: { content: "Unauthorized inject" },
      });
      expect(msgRes.status(), "Vendor POST message to other user's inquiry").toBe(403);

      const patchRes = await vendor.context.request.patch(`/api/inquiries/${inq.id}`, {
        data: { decision: "declined" },
      });
      expect(patchRes.status(), "Vendor PATCH other user's inquiry").toBe(403);
    } finally {
      await customer.context.close();
      await vendor.context.close();
    }
  });
});
