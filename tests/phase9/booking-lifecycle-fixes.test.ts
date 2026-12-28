import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { setupTestDatabase, type TestDbInstance } from "../helpers/db";
import { createAccount } from "@/lib/services/account-service";
import { createSession, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { createVenue } from "@/lib/services/venue-service";
import { createHall } from "@/lib/services/hall-service";
import { createVendor } from "@/lib/services/vendor-service";
import { createPartnerReceivingAccount } from "@/lib/services/receiving-account-service";
import {
  cancelBooking,
  confirmBooking,
  createBooking,
  initiateVenueCheckoutHold,
  renegotiateBookingTotal,
  runBookingLifecycleSweep,
} from "@/lib/services/booking-service";
import { getCreditWalletAndLedgerForPartner } from "@/lib/services/credit-service";
import {
  submitPaymentTransaction,
  verifyPaymentTransaction,
} from "@/lib/services/settlement-service";
import {
  createVendorInquiry,
  updateVendorInquiry,
} from "@/lib/services/vendor-inquiry-service";
import {
  bookings,
  notifications,
  partnerCreditLedger,
  slotClaims,
} from "@/lib/db/schema";
import { POST as cronSweepPost } from "@/app/api/cron/booking-sweep/route";
import { PATCH as patchAgreedTotal } from "@/app/api/bookings/[id]/agreed-total/route";

const testReceiptUrl = (accountId: string) =>
  `/api/uploads/receipt/file?key=${encodeURIComponent(`receipts/${accountId}/1-test-receipt.jpg`)}`;

describe("booking lifecycle fixes (BREAK 1, 2, 5, 6, 7, 9)", () => {
  let testDb: TestDbInstance;

  beforeEach(async () => {
    if (testDb) await testDb.cleanup();
    testDb = await setupTestDatabase();
  });

  afterAll(async () => {
    if (testDb) await testDb.cleanup();
  });

  async function seedFixture() {
    const admin = await createAccount({
      name: "Super Admin",
      phone: "+251911000010",
      role: "super_admin",
    });
    const manager = await createAccount({
      name: "Venue Manager",
      phone: "+251911000020",
      role: "venue_manager",
    });
    const customer = await createAccount({
      name: "Event Customer",
      phone: "+251911000030",
      role: "user",
    });
    const vendorOwner = await createAccount({
      name: "Vendor Owner",
      phone: "+251911000040",
      role: "vendor",
    });

    const venue = await createVenue({
      name: "Lifecycle Venue",
      area: "Bole",
      type: "Hotel ballroom",
      managerId: manager.id,
      startingPriceEtb: 100000,
      listingStatus: "published",
      depositType: "percentage",
      depositValue: 30,
    });
    const hall = await createHall(manager.id, {
      venueId: venue.id,
      name: "Main Hall",
      capacity: 300,
      pricePerDayEtb: 100000,
    });
    await createPartnerReceivingAccount({
      callerId: manager.id,
      partnerType: "venue",
      partnerId: venue.id,
      provider: "cbe",
      accountHolderName: "Lifecycle Venue PLC",
      accountNumber: "1000123456789",
    });

    const vendor = await createVendor({
      ownerId: vendorOwner.id,
      name: "Lifecycle Catering",
      category: "Catering",
      area: "Bole",
      startingPriceEtb: 50000,
      applicationStatus: "approved",
      status: "active",
    });
    await createPartnerReceivingAccount({
      callerId: vendorOwner.id,
      partnerType: "vendor",
      partnerId: vendor.id,
      provider: "telebirr",
      accountHolderName: "Lifecycle Catering",
      accountNumber: "0911000040",
    });

    const adminSession = await createSession(admin.id);
    const managerSession = await createSession(manager.id);

    return {
      admin,
      manager,
      customer,
      vendorOwner,
      venue,
      hall,
      vendor,
      adminSession,
      managerSession,
    };
  }

  it("BREAK 1: sweep releases expired holds and escalates overdue verifications once", async () => {
    const f = await seedFixture();

    const start1 = new Date(Date.now() + 10 * 24 * 3600 * 1000);
    const end1 = new Date(start1.getTime() + 6 * 3600 * 1000);
    const holdBooking = await initiateVenueCheckoutHold({
      callerId: f.customer.id,
      venueId: f.venue.id,
      hallIds: [f.hall.id],
      startTime: start1,
      endTime: end1,
      guestCount: 100,
    });

    const start2 = new Date(Date.now() + 12 * 24 * 3600 * 1000);
    const end2 = new Date(start2.getTime() + 6 * 3600 * 1000);
    const pendingBooking = await createBooking({
      venueId: f.venue.id,
      customerId: f.customer.id,
      hallIds: [f.hall.id],
      startTime: start2,
      endTime: end2,
      guestCount: 100,
    });

    // Expire holdBooking AFTER createBooking (which runs lazy sweep on creation)
    // so the scheduled sweep itself is what releases holdBooking.
    await testDb.db
      .update(bookings)
      .set({ checkoutHoldExpiresAt: new Date(Date.now() - 60_000) })
      .where(eq(bookings.id, holdBooking.booking.id));
    await testDb.db
      .update(bookings)
      .set({
        holdStage: "pending_verification",
        verificationEscalatesAt: new Date(Date.now() - 60_000),
      })
      .where(eq(bookings.id, pendingBooking.id));

    // Cron endpoint rejects unauthenticated caller
    const unauthRes = await cronSweepPost(
      new Request("http://localhost/api/cron/booking-sweep", { method: "POST" })
    );
    expect(unauthRes.status).toBe(401);

    // Authorized admin session runs sweep
    const sweepRes = await cronSweepPost(
      new Request("http://localhost/api/cron/booking-sweep", {
        method: "POST",
        headers: { cookie: `${SESSION_COOKIE_NAME}=${f.adminSession.sessionToken}` },
      })
    );
    expect(sweepRes.status).toBe(200);
    const payload = await sweepRes.json();
    expect(payload.expiredHoldsReleased).toBe(1);
    expect(payload.overdueVerificationsEscalated).toBe(1);

    const [afterHold] = await testDb.db
      .select()
      .from(bookings)
      .where(eq(bookings.id, holdBooking.booking.id));
    expect(afterHold.status).toBe("cancelled");
    expect(afterHold.holdStage).toBe("expired");

    const claims = await testDb.db
      .select()
      .from(slotClaims)
      .where(eq(slotClaims.referenceId, holdBooking.booking.id));
    expect(claims.every((c) => c.status === "released")).toBe(true);

    const adminNotes = await testDb.db
      .select()
      .from(notifications)
      .where(eq(notifications.accountId, f.admin.id));
    expect(adminNotes.some((n) => n.title.includes("Overdue Payment Verification"))).toBe(true);

    // Running sweep again is idempotent
    const second = await runBookingLifecycleSweep();
    expect(second.expiredHoldsReleased).toBe(0);
    expect(second.overdueVerificationsEscalated).toBe(0);
  });

  it("BREAK 2: confirmBooking without payment sets confirmed_unpaid and deducts zero commission", async () => {
    const f = await seedFixture();
    const start = new Date(Date.now() + 14 * 24 * 3600 * 1000);
    const end = new Date(start.getTime() + 6 * 3600 * 1000);
    const booking = await createBooking({
      venueId: f.venue.id,
      customerId: f.customer.id,
      hallIds: [f.hall.id],
      startTime: start,
      endTime: end,
      guestCount: 100,
    });

    const walletBefore = await getCreditWalletAndLedgerForPartner("venue", f.venue.id, f.manager.id);
    const confirmed = await confirmBooking({ bookingId: booking.id, callerId: f.manager.id });
    expect(confirmed.status).toBe("confirmed");
    expect(confirmed.holdStage).toBe("confirmed_unpaid");
    expect(confirmed.commissionedAmountEtb).toBe(0);

    const walletAfterConfirm = await getCreditWalletAndLedgerForPartner("venue", f.venue.id, f.manager.id);
    expect(walletAfterConfirm.wallet.balanceEtb).toBe(walletBefore.wallet.balanceEtb);

    // Submitting and approving a real payment promotes holdStage -> confirmed and deducts commission once
    const { payment } = await submitPaymentTransaction({
      callerId: f.customer.id,
      purpose: "booking_deposit",
      bookingId: booking.id,
      provider: "cbe",
      amountEtb: 30000,
      agreedTotalEtb: 100000,
      referenceCode: "REF-DEP-001",
      receiptImageUrl: testReceiptUrl(f.customer.id),
    });
    await verifyPaymentTransaction({
      paymentId: payment.id,
      callerId: f.manager.id,
      action: "approve",
    });

    const [afterPay] = await testDb.db
      .select()
      .from(bookings)
      .where(eq(bookings.id, booking.id));
    expect(afterPay.holdStage).toBe("confirmed");
    expect(afterPay.commissionedAmountEtb).toBe(100000);

    const walletAfterPay = await getCreditWalletAndLedgerForPartner("venue", f.venue.id, f.manager.id);
    expect(walletAfterPay.wallet.balanceEtb).toBeLessThan(walletBefore.wallet.balanceEtb);
  });

  it("BREAK 5: rejecting a balance payment on a confirmed booking flags it and notifies without releasing the slot", async () => {
    const f = await seedFixture();
    const start = new Date(Date.now() + 15 * 24 * 3600 * 1000);
    const end = new Date(start.getTime() + 6 * 3600 * 1000);
    const booking = await createBooking({
      venueId: f.venue.id,
      customerId: f.customer.id,
      hallIds: [f.hall.id],
      startTime: start,
      endTime: end,
      guestCount: 100,
    });

    const { payment: dep } = await submitPaymentTransaction({
      callerId: f.customer.id,
      purpose: "booking_deposit",
      bookingId: booking.id,
      provider: "cbe",
      amountEtb: 30000,
      agreedTotalEtb: 100000,
      referenceCode: "REF-DEP-002",
      receiptImageUrl: testReceiptUrl(f.customer.id),
    });
    await verifyPaymentTransaction({
      paymentId: dep.id,
      callerId: f.manager.id,
      action: "approve",
    });

    const { payment: fakeBal } = await submitPaymentTransaction({
      callerId: f.customer.id,
      purpose: "booking_balance",
      bookingId: booking.id,
      provider: "cbe",
      amountEtb: 70000,
      agreedTotalEtb: 100000,
      referenceCode: "REF-FAKE-002",
      receiptImageUrl: testReceiptUrl(f.customer.id),
    });
    await verifyPaymentTransaction({
      paymentId: fakeBal.id,
      callerId: f.manager.id,
      action: "reject",
      rejectionReason: "Transfer not received",
    });

    const [flagged] = await testDb.db
      .select()
      .from(bookings)
      .where(eq(bookings.id, booking.id));
    expect(flagged.status).toBe("confirmed");
    expect(flagged.paymentIssueFlag).toBe("balance_payment_rejected");

    const claims = await testDb.db
      .select()
      .from(slotClaims)
      .where(eq(slotClaims.referenceId, booking.id));
    expect(claims.every((c) => c.status === "active")).toBe(true);

    const custNotes = await testDb.db
      .select()
      .from(notifications)
      .where(eq(notifications.accountId, f.customer.id));
    expect(custNotes.some((n) => n.title.includes("Balance payment rejected"))).toBe(true);

    // Approving a valid balance payment clears the flag
    const { payment: realBal } = await submitPaymentTransaction({
      callerId: f.customer.id,
      purpose: "booking_balance",
      bookingId: booking.id,
      provider: "cbe",
      amountEtb: 70000,
      agreedTotalEtb: 100000,
      referenceCode: "REF-REAL-002",
      receiptImageUrl: testReceiptUrl(f.customer.id),
    });
    await verifyPaymentTransaction({
      paymentId: realBal.id,
      callerId: f.manager.id,
      action: "approve",
    });

    const [cleared] = await testDb.db
      .select()
      .from(bookings)
      .where(eq(bookings.id, booking.id));
    expect(cleared.paymentIssueFlag).toBeNull();
  });

  it("BREAK 7: renegotiating agreedTotalEtb downward credits back percentage commission idempotently", async () => {
    const f = await seedFixture();
    const start = new Date(Date.now() + 20 * 24 * 3600 * 1000);
    const end = new Date(start.getTime() + 6 * 3600 * 1000);
    const booking = await createBooking({
      venueId: f.venue.id,
      customerId: f.customer.id,
      hallIds: [f.hall.id],
      startTime: start,
      endTime: end,
      guestCount: 100,
    });

    const { payment: dep } = await submitPaymentTransaction({
      callerId: f.customer.id,
      purpose: "booking_deposit",
      bookingId: booking.id,
      provider: "cbe",
      amountEtb: 30000,
      agreedTotalEtb: 200000,
      referenceCode: "REF-DEP-200K",
      receiptImageUrl: testReceiptUrl(f.customer.id),
    });
    await verifyPaymentTransaction({
      paymentId: dep.id,
      callerId: f.manager.id,
      action: "approve",
    });

    const walletAfter200k = (
      await getCreditWalletAndLedgerForPartner("venue", f.venue.id, f.manager.id)
    ).wallet;

    // Cannot lower below amount already paid
    await expect(
      renegotiateBookingTotal({
        bookingId: booking.id,
        callerId: f.manager.id,
        newAgreedTotalEtb: 20000,
      })
    ).rejects.toThrow(/lower than amount already paid/i);

    // Lower via PATCH /api/bookings/[id]/agreed-total to 150,000
    const res = await patchAgreedTotal(
      new Request(`http://localhost/api/bookings/${booking.id}/agreed-total`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          cookie: `${SESSION_COOKIE_NAME}=${f.managerSession.sessionToken}`,
        },
        body: JSON.stringify({ newAgreedTotalEtb: 150000, reason: "Removed extra stage" }),
      }),
      { params: Promise.resolve({ id: booking.id }) }
    );
    expect(res.status).toBe(200);
    const updated = await res.json();
    expect(updated.agreedTotalEtb).toBe(150000);
    expect(updated.commissionedAmountEtb).toBe(150000);
    expect(updated.creditedBackEtb).toBeGreaterThan(0);

    const walletAfter150k = (
      await getCreditWalletAndLedgerForPartner("venue", f.venue.id, f.manager.id)
    ).wallet;
    expect(walletAfter150k.balanceEtb).toBe(walletAfter200k.balanceEtb + updated.creditedBackEtb);

    const creditEntries = await testDb.db
      .select()
      .from(partnerCreditLedger)
      .where(eq(partnerCreditLedger.referenceId, booking.id));
    expect(creditEntries.some((e) => e.entryType === "renegotiation_credit")).toBe(true);

    // Vendor inquiry renegotiation down
    const vi = await createVendorInquiry({
      vendorId: f.vendor.id,
      customerId: f.customer.id,
      eventDate: start.toISOString().slice(0, 10),
      detail: "Catering for 100",
    });
    await updateVendorInquiry({
      id: vi.id,
      caller: f.vendorOwner,
      status: "confirmed",
      response: "Confirmed at ETB 80,000",
      agreedTotalEtb: 80000,
    });
    const loweredVi = await updateVendorInquiry({
      id: vi.id,
      caller: f.vendorOwner,
      status: "confirmed",
      response: "Updated quote to ETB 60,000 after menu adjustment",
      agreedTotalEtb: 60000,
    });
    expect(loweredVi.agreedTotalEtb).toBe(60000);
    expect(loweredVi.commissionedAmountEtb).toBe(60000);
  });

  it("BREAK 9: flags late customer cancellations with retained deposit and blocks post-event customer cancels", async () => {
    const f = await seedFixture();

    // Soon booking (12h away -> within 48h late window)
    const soonStart = new Date(Date.now() + 12 * 3600 * 1000);
    const soonEnd = new Date(soonStart.getTime() + 4 * 3600 * 1000);
    const soon = await createBooking({
      venueId: f.venue.id,
      customerId: f.customer.id,
      hallIds: [f.hall.id],
      startTime: soonStart,
      endTime: soonEnd,
      guestCount: 80,
    });
    const { payment: dep } = await submitPaymentTransaction({
      callerId: f.customer.id,
      purpose: "booking_deposit",
      bookingId: soon.id,
      provider: "cbe",
      amountEtb: 30000,
      agreedTotalEtb: 100000,
      referenceCode: "REF-LATE-001",
      receiptImageUrl: testReceiptUrl(f.customer.id),
    });
    await verifyPaymentTransaction({
      paymentId: dep.id,
      callerId: f.manager.id,
      action: "approve",
    });

    const cancelled = await cancelBooking({
      bookingId: soon.id,
      callerId: f.customer.id,
      reason: "Schedule change",
    });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.cancelledLate).toBe(true);
    expect(cancelled.depositRetainedEtb).toBe(30000);

    // Past confirmed booking cannot be cancelled by customer
    const pastStart = new Date(Date.now() - 48 * 3600 * 1000);
    const pastEnd = new Date(Date.now() - 42 * 3600 * 1000);
    const past = await createBooking({
      venueId: f.venue.id,
      customerId: f.customer.id,
      hallIds: [f.hall.id],
      startTime: pastStart,
      endTime: pastEnd,
      guestCount: 80,
    });
    await confirmBooking({ bookingId: past.id, callerId: f.manager.id });

    await expect(
      cancelBooking({ bookingId: past.id, callerId: f.customer.id })
    ).rejects.toThrow(/after the event has started/i);
  });
});
