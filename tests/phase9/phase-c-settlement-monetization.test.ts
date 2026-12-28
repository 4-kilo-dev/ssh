import { describe, it, expect, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { setupTestDatabase, type TestDbInstance } from "../helpers/db";
import { createAccount, setPassword } from "@/lib/services/account-service";
import { createSession, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { resetRateLimits } from "@/lib/auth/rate-limit";
import { addDays, todayInAddis } from "@/lib/services/venue-calendar-service";
import { releaseExpiredCheckoutHolds } from "@/lib/services/booking-service";
import {
  bookings,
  notifications,
  partnerCreditLedger,
  partnerCreditWallets,
  paymentTransactions,
  subscriptions,
  venues,
} from "@/lib/db/schema";

import { GET as legacyAdminPayoutsRoute } from "@/app/api/admin/payouts/route";
import { POST as legacyDisbursePayoutRoute } from "@/app/api/admin/payouts/[id]/disburse/route";
import { GET as legacyVenuePayoutsRoute } from "@/app/api/venues/[id]/payouts/route";
import {
  GET as legacyListStatementsRoute,
  POST as legacyCreateStatementRoute,
} from "@/app/api/fee-statements/route";
import {
  GET as legacyGetStatementRoute,
  PATCH as legacyPatchStatementRoute,
} from "@/app/api/fee-statements/[id]/route";
import { POST as legacyWebhookRoute } from "@/app/api/payments/webhook/route";

import {
  GET as getSettlementSettingsRoute,
  PUT as updateSettlementSettingsRoute,
} from "@/app/api/admin/settlement-settings/route";
import {
  GET as listCategoryConfigsRoute,
  PUT as upsertCategoryConfigRoute,
  DELETE as deleteCategoryConfigRoute,
} from "@/app/api/admin/category-configs/route";
import { GET as getCreditsRoute } from "@/app/api/credits/route";
import { POST as adjustCreditRoute } from "@/app/api/credits/adjust/route";
import {
  GET as getCallQueueRoute,
  POST as logCallQueueRoute,
} from "@/app/api/admin/credit-call-queue/route";
import {
  GET as listReceivingAccountsRoute,
  POST as createReceivingAccountRoute,
} from "@/app/api/receiving-accounts/route";
import { POST as initiateCheckoutHoldRoute } from "@/app/api/payments/checkout-hold/route";
import { GET as getCheckoutInfoRoute } from "@/app/api/payments/checkout-info/route";
import {
  GET as listPaymentsRoute,
  POST as submitPaymentRoute,
} from "@/app/api/payments/route";
import { POST as verifyPaymentRoute } from "@/app/api/payments/[id]/verify/route";
import { POST as disputePaymentRoute } from "@/app/api/payments/[id]/dispute/route";
import {
  GET as listSubscriptionsRoute,
  PUT as updateSubscriptionRoute,
} from "@/app/api/subscriptions/route";
import {
  GET as listVenuesRoute,
  POST as createVenueRoute,
} from "@/app/api/venues/route";
import {
  GET as getVenueRoute,
  PUT as updateVenueRoute,
} from "@/app/api/venues/[id]/route";
import { POST as createHallRoute } from "@/app/api/venues/[id]/halls/route";
import { POST as createBookingRoute } from "@/app/api/bookings/route";
import { POST as cancelBookingRoute } from "@/app/api/bookings/[id]/cancel/route";
import {
  GET as listVendorsRoute,
  POST as createVendorRoute,
} from "@/app/api/vendors/route";
import {
  GET as getVendorRoute,
  PATCH as patchVendorRoute,
} from "@/app/api/vendors/[id]/route";
import { POST as createVendorInquiryRoute } from "@/app/api/vendor-inquiries/route";
import { GET as getVendorInquiryRoute } from "@/app/api/vendor-inquiries/[id]/route";
import { POST as sendVendorMessageRoute } from "@/app/api/vendor-inquiries/[id]/messages/route";
import { POST as createInquiryRoute } from "@/app/api/inquiries/route";
import { GET as getInquiryRoute } from "@/app/api/inquiries/[id]/route";
import { POST as sendVenueMessageRoute } from "@/app/api/inquiries/[id]/messages/route";
import {
  POST as createModRuleRoute,
  GET as listModRulesRoute,
} from "@/app/api/admin/moderation/rules/route";
import { POST as testModSampleRoute } from "@/app/api/admin/moderation/test/route";
import {
  GET as listModFlagsRoute,
  PATCH as reviewModFlagRoute,
} from "@/app/api/admin/moderation/flags/route";
import { GET as listAdminChatsRoute } from "@/app/api/admin/moderation/chats/route";
import { POST as uploadReceiptRoute } from "@/app/api/uploads/receipt/route";
import { GET as getReceiptFileRoute } from "@/app/api/uploads/receipt/file/route";
import { deleteFromS3 } from "@/lib/storage/s3";

// Transfer reports require a receipt screenshot (commit a92b448), and the receipt
// must be one the caller uploaded. Tests that are not about receipt storage use a
// placeholder key under the caller's own prefix.
const testReceiptUrl = (accountId: string) =>
  `/api/uploads/receipt/file?key=${encodeURIComponent(`receipts/${accountId}/1-test-receipt.jpg`)}`;

function authHeaders(token: string, json = true): Record<string, string> {
  const base: Record<string, string> = {
    cookie: `${SESSION_COOKIE_NAME}=${token}`,
  };
  if (json) base["content-type"] = "application/json";
  return base;
}

describe("Phase C — Unified Prepaid Credit, Hold, Hard-Lock, Vendor Chat & Anti-Leakage", () => {
  let testDb: TestDbInstance;

  beforeEach(async () => {
    testDb = await setupTestDatabase();
    await resetRateLimits();
  });

  async function seedMarketplaceFixture(opts?: {
    venuePriceEtb?: number;
    vendorPriceEtb?: number;
  }) {
    const superAdmin = await createAccount({
      name: "Super Admin",
      phone: "+251911000001",
      role: "super_admin",
    });
    const opsAdmin = await createAccount({
      name: "Ops Worker",
      phone: "+251911000002",
      role: "ops_admin",
    });
    const manager = await createAccount({
      name: "Venue Owner",
      phone: "+251911000003",
      role: "venue_manager",
    });
    const vendorOwner = await createAccount({
      name: "Vendor Owner",
      phone: "+251911000004",
      role: "vendor",
    });
    const customerA = await createAccount({
      name: "Customer Alpha",
      phone: "+251911000005",
      role: "user",
    });
    const customerB = await createAccount({
      name: "Customer Beta",
      phone: "+251911000006",
      role: "user",
    });

    for (const acc of [superAdmin, opsAdmin, manager, vendorOwner, customerA, customerB]) {
      await setPassword(acc.id, "Pass12345!");
    }

    const adminToken = (await createSession(superAdmin.id)).sessionToken;
    const opsToken = (await createSession(opsAdmin.id)).sessionToken;
    const managerToken = (await createSession(manager.id)).sessionToken;
    const vendorToken = (await createSession(vendorOwner.id)).sessionToken;
    const custAToken = (await createSession(customerA.id)).sessionToken;
    const custBToken = (await createSession(customerB.id)).sessionToken;

    // Create Venue
    const createVenueRes = await createVenueRoute(
      new Request("http://localhost/api/venues", {
        method: "POST",
        headers: authHeaders(managerToken),
        body: JSON.stringify({
          name: "Addis Palace Ballroom",
          area: "Bole",
          type: "Hotel",
          description: "Grand ballroom",
          contactPhone: "+251911777888",
          contactEmail: "palace@venue.et",
          startingPriceEtb: opts?.venuePriceEtb ?? 200000,
          depositType: "percentage",
          depositValue: 25,
          managementMode: "self_managed",
          listingStatus: "draft",
        }),
      })
    );
    expect(createVenueRes.status).toBe(201);
    const venue = (await createVenueRes.json()).venue;

    // Add hall
    const hallRes = await createHallRoute(
      new Request(`http://localhost/api/venues/${venue.id}/halls`, {
        method: "POST",
        headers: authHeaders(managerToken),
        body: JSON.stringify({
          name: "Imperial Hall",
          capacity: 500,
          setting: "indoor",
          pricePerDayEtb: opts?.venuePriceEtb ?? 200000,
        }),
      }),
      { params: Promise.resolve({ id: venue.id }) }
    );
    expect(hallRes.status).toBe(201);
    const hall = (await hallRes.json()).hall;

    // Add venue receiving account before self-publishing
    const venueAcctRes = await createReceivingAccountRoute(
      new Request("http://localhost/api/receiving-accounts", {
        method: "POST",
        headers: authHeaders(managerToken),
        body: JSON.stringify({
          partnerType: "venue",
          partnerId: venue.id,
          provider: "cbe",
          accountHolderName: "Addis Palace PLC",
          accountNumber: "1000123456789",
          isPrimary: true,
        }),
      })
    );
    expect(venueAcctRes.status).toBe(201);
    const venueReceivingAccount = (await venueAcctRes.json()).account;

    // Publish venue (triggers +10,000 starter credit grant + 120d onboarding_grace)
    const publishRes = await updateVenueRoute(
      new Request(`http://localhost/api/venues/${venue.id}`, {
        method: "PUT",
        headers: authHeaders(managerToken),
        body: JSON.stringify({ listingStatus: "published" }),
      }),
      { params: Promise.resolve({ id: venue.id }) }
    );
    expect(publishRes.status).toBe(200);

    // Create & approve Vendor
    const createVendRes = await createVendorRoute(
      new NextRequest("http://localhost/api/vendors", {
        method: "POST",
        headers: authHeaders(vendorToken),
        body: JSON.stringify({
          name: "Zema Photography",
          category: "Photography",
          area: "Kazanchis",
          startingPriceEtb: opts?.vendorPriceEtb ?? 100000,
          phone: "+251911999888",
          email: "zema@photo.et",
          description: "Wedding cinema & stills",
        }),
      })
    );
    expect(createVendRes.status).toBe(201);
    const vendor = (await createVendRes.json()).vendor;

    const approveVendRes = await patchVendorRoute(
      new NextRequest(`http://localhost/api/vendors/${vendor.id}`, {
        method: "PATCH",
        headers: authHeaders(adminToken),
        body: JSON.stringify({ applicationStatus: "approved", status: "active" }),
      }),
      { params: Promise.resolve({ id: vendor.id }) }
    );
    expect(approveVendRes.status).toBe(200);

    const vendAcctRes = await createReceivingAccountRoute(
      new Request("http://localhost/api/receiving-accounts", {
        method: "POST",
        headers: authHeaders(vendorToken),
        body: JSON.stringify({
          partnerType: "vendor",
          partnerId: vendor.id,
          provider: "telebirr",
          accountHolderName: "Zema Photography",
          accountNumber: "+251911999888",
          isPrimary: true,
        }),
      })
    );
    expect(vendAcctRes.status).toBe(201);
    const vendorReceivingAccount = (await vendAcctRes.json()).account;

    return {
      superAdmin,
      opsAdmin,
      manager,
      vendorOwner,
      customerA,
      customerB,
      adminToken,
      opsToken,
      managerToken,
      vendorToken,
      custAToken,
      custBToken,
      venue,
      hall,
      venueReceivingAccount,
      vendor,
      vendorReceivingAccount,
    };
  }

  it("returns 410 Gone on all retired 3-mode settlement, payout, fee-statement, and split webhook endpoints", async () => {
    const r1 = await legacyAdminPayoutsRoute();
    const r2 = await legacyDisbursePayoutRoute();
    const r3 = await legacyVenuePayoutsRoute();
    const r4 = await legacyListStatementsRoute();
    const r5 = await legacyCreateStatementRoute();
    const r6 = await legacyGetStatementRoute();
    const r7 = await legacyPatchStatementRoute();
    const r8 = await legacyWebhookRoute();

    for (const res of [r1, r2, r3, r4, r5, r6, r7, r8]) {
      expect(res.status).toBe(410);
      const body = await res.json();
      expect(body.error).toMatch(/Retired/i);
    }
  });

  it("deducts 3% on 200k bookings (10k -> 4k -> -2k overdraft delisting), queues Worker Credit Call, and enforces hysteresis relistingFloorEtb > 2000", async () => {
    const f = await seedMarketplaceFixture({ venuePriceEtb: 200000 });

    // Confirm initial starter credit = 10,000 ETB & relistingFloor = 3,000 ETB
    const initCreditRes = await getCreditsRoute(
      new Request(`http://localhost/api/credits?partnerType=venue&partnerId=${f.venue.id}`, {
        headers: authHeaders(f.managerToken, false),
      })
    );
    expect(initCreditRes.status).toBe(200);
    const initCreditData = await initCreditRes.json();
    expect(initCreditData.wallet.balanceEtb).toBe(10000);
    expect(initCreditData.wallet.isCreditListed).toBe(true);

    // Super admin cannot set relistingFloorEtb <= 2000
    const badFloorRes = await updateSettlementSettingsRoute(
      new NextRequest("http://localhost/api/admin/settlement-settings", {
        method: "PUT",
        headers: authHeaders(f.adminToken),
        body: JSON.stringify({ relistingFloorEtb: 2000 }),
      })
    );
    expect(badFloorRes.status).toBe(400);

    // Booking 1: 200,000 ETB -> 3% commission = 6,000 ETB -> remaining = 4,000 ETB
    const day1 = addDays(todayInAddis(), 15);
    const b1Res = await createBookingRoute(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: authHeaders(f.custAToken),
        body: JSON.stringify({
          venueId: f.venue.id,
          hallIds: [f.hall.id],
          startTime: `${day1}T10:00:00Z`,
          endTime: `${day1}T18:00:00Z`,
          guestCount: 200,
        }),
      })
    );
    expect(b1Res.status).toBe(201);
    const b1 = await b1Res.json();

    const pay1Res = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.custAToken),
        body: JSON.stringify({
          purpose: "booking_deposit",
          provider: "cbe",
          bookingId: b1.id,
          receivingAccountId: f.venueReceivingAccount.id,
          agreedTotalEtb: 200000,
          amountEtb: 50000,
          referenceCode: "FT-200K-BOOK1",
          receiptImageUrl: testReceiptUrl(f.customerA.id),
        }),
      })
    );
    expect(pay1Res.status).toBe(201);
    const pay1 = (await pay1Res.json()).payment;

    const confirm1Res = await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${pay1.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: pay1.id }) }
    );
    expect(confirm1Res.status).toBe(200);

    // Wallet should now be 4,000 ETB and still publicly listed
    const w1Res = await getCreditsRoute(
      new Request(`http://localhost/api/credits?partnerType=venue&partnerId=${f.venue.id}`, {
        headers: authHeaders(f.managerToken, false),
      })
    );
    const w1 = (await w1Res.json()).wallet;
    expect(w1.balanceEtb).toBe(4000);
    expect(w1.isCreditListed).toBe(true);

    // Paying remaining balance (150,000 ETB) at same Agreed Total (200,000) deducts 0 ETB!
    const bal1Res = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.custAToken),
        body: JSON.stringify({
          purpose: "booking_balance",
          provider: "cbe",
          bookingId: b1.id,
          receivingAccountId: f.venueReceivingAccount.id,
          agreedTotalEtb: 200000,
          amountEtb: 150000,
          referenceCode: "FT-200K-BAL1",
          receiptImageUrl: testReceiptUrl(f.customerA.id),
        }),
      })
    );
    expect(bal1Res.status).toBe(201);
    const bal1 = (await bal1Res.json()).payment;

    await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${bal1.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: bal1.id }) }
    );
    const wAfterBal = (
      await (
        await getCreditsRoute(
          new Request(`http://localhost/api/credits?partnerType=venue&partnerId=${f.venue.id}`, {
            headers: authHeaders(f.managerToken, false),
          })
        )
      ).json()
    ).wallet;
    expect(wAfterBal.balanceEtb).toBe(4000);

    // Booking 2: another 200,000 ETB deal -> overdrafts 4,000 -> -2,000 ETB, flips isCreditListed = false
    const day2 = addDays(todayInAddis(), 20);
    const b2Res = await createBookingRoute(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: authHeaders(f.custBToken),
        body: JSON.stringify({
          venueId: f.venue.id,
          hallIds: [f.hall.id],
          startTime: `${day2}T10:00:00Z`,
          endTime: `${day2}T18:00:00Z`,
          guestCount: 250,
        }),
      })
    );
    expect(b2Res.status).toBe(201);
    const b2 = await b2Res.json();

    const pay2Res = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.custBToken),
        body: JSON.stringify({
          purpose: "booking_deposit",
          provider: "cbe",
          bookingId: b2.id,
          receivingAccountId: f.venueReceivingAccount.id,
          agreedTotalEtb: 200000,
          amountEtb: 60000,
          referenceCode: "FT-200K-BOOK2",
          receiptImageUrl: testReceiptUrl(f.customerB.id),
        }),
      })
    );
    const pay2 = (await pay2Res.json()).payment;

    const confirm2Res = await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${pay2.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: pay2.id }) }
    );
    expect(confirm2Res.status).toBe(200);

    const w2 = (
      await (
        await getCreditsRoute(
          new Request(`http://localhost/api/credits?partnerType=venue&partnerId=${f.venue.id}`, {
            headers: authHeaders(f.managerToken, false),
          })
        )
      ).json()
    ).wallet;
    expect(w2.balanceEtb).toBe(-2000);
    expect(w2.isCreditListed).toBe(false);

    // Public discovery hides delisted venue
    const pubList = await (await listVenuesRoute(new Request("http://localhost/api/venues"))).json();
    expect(pubList.venues.some((v: any) => v.id === f.venue.id)).toBe(false);
    const pubDetailRes = await getVenueRoute(
      new Request(`http://localhost/api/venues/${f.venue.id}`),
      { params: Promise.resolve({ id: f.venue.id }) }
    );
    expect(pubDetailRes.status).toBe(404);

    // Worker Credit Call Queue lists the venue and allows logging a call
    const queueRes = await getCallQueueRoute(
      new Request("http://localhost/api/admin/credit-call-queue", {
        headers: authHeaders(f.opsToken, false),
      })
    );
    expect(queueRes.status).toBe(200);
    const queueData = await queueRes.json();
    expect(queueData.items.some((q: any) => q.partnerId === f.venue.id && q.balanceEtb === -2000)).toBe(true);

    const logRes = await logCallQueueRoute(
      new Request("http://localhost/api/admin/credit-call-queue", {
        method: "POST",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({
          partnerType: "venue",
          partnerId: f.venue.id,
          notes: "Called owner; agreed to top up 5,000 ETB",
          sendReminder: true,
        }),
      })
    );
    expect(logRes.status).toBe(200);

    // Hysteresis relisting check:
    // 1. Delisted partner self-submitting only 3,000 ETB (< 5,000 ETB needed to reach relistingFloor 3,000) is rejected (400)
    const insufficientSelfTopupRes = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({
          purpose: "credit_topup",
          provider: "telebirr",
          partnerType: "venue",
          partnerId: f.venue.id,
          amountEtb: 3000,
          referenceCode: "TOPUP-TOO-SMALL-SELF",
          receiptImageUrl: testReceiptUrl(f.manager.id),
        }),
      })
    );
    expect(insufficientSelfTopupRes.status).toBe(400);

    // 2. Partial +3,000 ETB applied (via Ops) -> balance +1,000 ETB (< relistingFloorEtb 3,000) -> STAYS DELISTED
    const top1Res = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({
          purpose: "credit_topup",
          provider: "telebirr",
          partnerType: "venue",
          partnerId: f.venue.id,
          amountEtb: 3000,
          referenceCode: "TOPUP-PARTIAL-3000",
          receiptImageUrl: testReceiptUrl(f.opsAdmin.id),
        }),
      })
    );
    expect(top1Res.status).toBe(201);
    const top1 = (await top1Res.json()).payment;

    await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${top1.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: top1.id }) }
    );

    const wTop1 = (
      await (
        await getCreditsRoute(
          new Request(`http://localhost/api/credits?partnerType=venue&partnerId=${f.venue.id}`, {
            headers: authHeaders(f.managerToken, false),
          })
        )
      ).json()
    ).wallet;
    expect(wTop1.balanceEtb).toBe(1000);
    expect(wTop1.isCreditListed).toBe(false);

    // 3. Second +2,000 ETB top-up by manager -> balance +3,000 ETB (>= relistingFloorEtb 3,000) -> RELISTED!
    const top2Res = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({
          purpose: "credit_topup",
          provider: "telebirr",
          partnerType: "venue",
          partnerId: f.venue.id,
          amountEtb: 2000,
          referenceCode: "TOPUP-RELIST-2000",
          receiptImageUrl: testReceiptUrl(f.manager.id),
        }),
      })
    );
    const top2Body = await top2Res.json();
    expect(top2Body).toMatchObject({ status: "ok" });
    expect(top2Res.status).toBe(201);
    const top2 = top2Body.payment;
    await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${top2.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: top2.id }) }
    );

    const wTop2 = (
      await (
        await getCreditsRoute(
          new Request(`http://localhost/api/credits?partnerType=venue&partnerId=${f.venue.id}`, {
            headers: authHeaders(f.managerToken, false),
          })
        )
      ).json()
    ).wallet;
    expect(wTop2.balanceEtb).toBe(3000);
    expect(wTop2.isCreditListed).toBe(true);

    const relistedDetailRes = await getVenueRoute(
      new Request(`http://localhost/api/venues/${f.venue.id}`),
      { params: Promise.resolve({ id: f.venue.id }) }
    );
    expect(relistedDetailRes.status).toBe(200);
  });

  it("enforces upward Agreed Price delta cut, 80%/70% floors, and 3-tier precedence (Partner > Category > Global)", async () => {
    const f = await seedMarketplaceFixture({ venuePriceEtb: 200000, vendorPriceEtb: 100000 });

    const day = addDays(todayInAddis(), 25);
    const bRes = await createBookingRoute(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: authHeaders(f.custAToken),
        body: JSON.stringify({
          venueId: f.venue.id,
          hallIds: [f.hall.id],
          startTime: `${day}T10:00:00Z`,
          endTime: `${day}T18:00:00Z`,
          guestCount: 180,
        }),
      })
    );
    const booking = await bRes.json();

    // Below 80% venue floor (< 160,000 ETB) is rejected
    const belowFloorRes = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.custAToken),
        body: JSON.stringify({
          purpose: "booking_deposit",
          provider: "cbe",
          bookingId: booking.id,
          receivingAccountId: f.venueReceivingAccount.id,
          agreedTotalEtb: 150000,
          amountEtb: 50000,
          referenceCode: "FT-LOW-FLOOR",
          receiptImageUrl: testReceiptUrl(f.customerA.id),
        }),
      })
    );
    expect(belowFloorRes.status).toBe(400);

    // Pay 50,000 deposit on 200,000 Agreed Total -> Confirm Paid deducts 6,000 (wallet = 4,000)
    const p1 = (
      await (
        await submitPaymentRoute(
          new NextRequest("http://localhost/api/payments", {
            method: "POST",
            headers: authHeaders(f.custAToken),
            body: JSON.stringify({
              purpose: "booking_deposit",
              provider: "cbe",
              bookingId: booking.id,
              receivingAccountId: f.venueReceivingAccount.id,
              agreedTotalEtb: 200000,
              amountEtb: 50000,
              referenceCode: "FT-UP-1",
              receiptImageUrl: testReceiptUrl(f.customerA.id),
            }),
          })
        )
      ).json()
    ).payment;
    await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${p1.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: p1.id }) }
    );

    // Customer increases Agreed Total to 250,000 (+50,000 upgrade) and pays remaining 200,000 -> deducts 3% of 50k delta = 1,500 ETB (wallet = 2,500)
    const p2 = (
      await (
        await submitPaymentRoute(
          new NextRequest("http://localhost/api/payments", {
            method: "POST",
            headers: authHeaders(f.custAToken),
            body: JSON.stringify({
              purpose: "booking_balance",
              provider: "cbe",
              bookingId: booking.id,
              receivingAccountId: f.venueReceivingAccount.id,
              agreedTotalEtb: 250000,
              amountEtb: 200000,
              referenceCode: "FT-UP-2",
              receiptImageUrl: testReceiptUrl(f.customerA.id),
            }),
          })
        )
      ).json()
    ).payment;
    await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${p2.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: p2.id }) }
    );

    const walletAfterDelta = (
      await (
        await getCreditsRoute(
          new Request(`http://localhost/api/credits?partnerType=venue&partnerId=${f.venue.id}`, {
            headers: authHeaders(f.managerToken, false),
          })
        )
      ).json()
    ).wallet;
    expect(walletAfterDelta.balanceEtb).toBe(2500);

    // 3-Tier Config on Vendor: Tier 3 default = 70% floor, 3% cut
    const vInqRes = await createVendorInquiryRoute(
      new NextRequest("http://localhost/api/vendor-inquiries", {
        method: "POST",
        headers: authHeaders(f.custAToken),
        body: JSON.stringify({
          vendorId: f.vendor.id,
          eventDate: day,
          detail: "Need full wedding photography",
        }),
      })
    );
    const vInq = (await vInqRes.json()).inquiry;

    // Set Tier 2 Category config for vendor "Photography" -> 5% cut, 75% min floor
    const catRes = await upsertCategoryConfigRoute(
      new Request("http://localhost/api/admin/category-configs", {
        method: "PUT",
        headers: authHeaders(f.adminToken),
        body: JSON.stringify({
          partnerType: "vendor",
          category: "Photography",
          commissionType: "percentage",
          commissionValue: 5,
          minPriceFloorPct: 75,
        }),
      })
    );
    expect(catRes.status).toBe(200);

    // Vendor agreedTotal = 72,000 is now rejected (< 75% of 100k = 75k)
    const failCatFloorRes = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.custAToken),
        body: JSON.stringify({
          purpose: "vendor_deal_payment",
          provider: "telebirr",
          vendorInquiryId: vInq.id,
          receivingAccountId: f.vendorReceivingAccount.id,
          agreedTotalEtb: 72000,
          amountEtb: 20000,
          referenceCode: "TB-CAT-LOW",
          receiptImageUrl: testReceiptUrl(f.customerA.id),
        }),
      })
    );
    expect(failCatFloorRes.status).toBe(400);

    // Tier 1 Partner Override beats Tier 2 Category: set vendor minPriceFloorPctOverride = 65% and commissionValueOverride = 2%
    await patchVendorRoute(
      new NextRequest(`http://localhost/api/vendors/${f.vendor.id}`, {
        method: "PATCH",
        headers: authHeaders(f.adminToken),
        body: JSON.stringify({
          commissionTypeOverride: "percentage",
          commissionValueOverride: 2,
          minPriceFloorPctOverride: 65,
        }),
      }),
      { params: Promise.resolve({ id: f.vendor.id }) }
    );

    const vCheckout = await (
      await getCheckoutInfoRoute(
        new NextRequest(`http://localhost/api/payments/checkout-info?vendorInquiryId=${vInq.id}`, {
          headers: authHeaders(f.custAToken, false),
        })
      )
    ).json();
    expect(vCheckout.settlement.commissionValue).toBe(2);
    expect(vCheckout.settlement.priceFloor.minPriceFloorPct).toBe(65);
    expect(vCheckout.settlement.priceFloor.minAgreedTotalEtb).toBe(65000);
  });

  it("enforces two-stage 10-min checkout hold concurrency (409 w/ remaining mins), lazy expiry, 24h SLA escalation, customer dispute, and mandatory Ops override reason", async () => {
    const f = await seedMarketplaceFixture({ venuePriceEtb: 100000 });
    const day = addDays(todayInAddis(), 30);

    // Person A locks 10m checkout hold for slot
    const holdARes = await initiateCheckoutHoldRoute(
      new Request("http://localhost/api/payments/checkout-hold", {
        method: "POST",
        headers: authHeaders(f.custAToken),
        body: JSON.stringify({
          partnerType: "venue",
          venueId: f.venue.id,
          hallIds: [f.hall.id],
          startTime: `${day}T10:00:00Z`,
          endTime: `${day}T18:00:00Z`,
          guestCount: 200,
        }),
      })
    );
    expect(holdARes.status).toBe(201);
    const holdAData = await holdARes.json();
    const bookingAId = holdAData.booking.id;
    expect(holdAData.holdMinutes).toBe(10);

    // Concurrent Person B attempts same hall & time -> 409 Conflict telling them remaining mins
    const holdBRes = await initiateCheckoutHoldRoute(
      new Request("http://localhost/api/payments/checkout-hold", {
        method: "POST",
        headers: authHeaders(f.custBToken),
        body: JSON.stringify({
          partnerType: "venue",
          venueId: f.venue.id,
          hallIds: [f.hall.id],
          startTime: `${day}T10:00:00Z`,
          endTime: `${day}T18:00:00Z`,
          guestCount: 150,
        }),
      })
    );
    expect(holdBRes.status).toBe(409);
    const holdBErr = await holdBRes.json();
    expect(holdBErr.retryAfterMinutes).toBeGreaterThanOrEqual(1);
    expect(holdBErr.error).toMatch(/completing a payment transfer|hold expires/i);

    // Simulate expired 10-min hold -> Person B succeeds lazily
    await testDb.db
      .update(bookings)
      .set({ checkoutHoldExpiresAt: new Date(Date.now() - 60_000) })
      .where(eq(bookings.id, bookingAId));

    const holdBRetryRes = await initiateCheckoutHoldRoute(
      new Request("http://localhost/api/payments/checkout-hold", {
        method: "POST",
        headers: authHeaders(f.custBToken),
        body: JSON.stringify({
          partnerType: "venue",
          venueId: f.venue.id,
          hallIds: [f.hall.id],
          startTime: `${day}T10:00:00Z`,
          endTime: `${day}T18:00:00Z`,
          guestCount: 150,
        }),
      })
    );
    expect(holdBRetryRes.status).toBe(201);
    const bookingBId = (await holdBRetryRes.json()).booking.id;

    // Person B submits payment reference -> converts hold to Stage 2 pending_verification (24h SLA)
    const payRes = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.custBToken),
        body: JSON.stringify({
          purpose: "booking_deposit",
          provider: "cbe",
          bookingId: bookingBId,
          receivingAccountId: f.venueReceivingAccount.id,
          agreedTotalEtb: 100000,
          amountEtb: 25000,
          referenceCode: "FT-SLA-TEST",
          receiptImageUrl: testReceiptUrl(f.customerB.id),
        }),
      })
    );
    expect(payRes.status).toBe(201);
    const payment = (await payRes.json()).payment;

    // Backdate verificationDueAt > 24h so payment is escalated (NEVER auto-cancelled)
    await testDb.db
      .update(paymentTransactions)
      .set({ verificationDueAt: new Date(Date.now() - 3600_000) })
      .where(eq(paymentTransactions.id, payment.id));

    // Customer B submits dispute too
    const disputeRes = await disputePaymentRoute(
      new Request(`http://localhost/api/payments/${payment.id}/dispute`, {
        method: "POST",
        headers: authHeaders(f.custBToken),
        body: JSON.stringify({ reason: "Bank app shows settled 25h ago" }),
      }),
      { params: Promise.resolve({ id: payment.id }) }
    );
    expect(disputeRes.status).toBe(200);

    // Escalated list includes it
    const escList = await (
      await listPaymentsRoute(
        new NextRequest("http://localhost/api/payments?escalatedOnly=true", {
          headers: authHeaders(f.opsToken, false),
        })
      )
    ).json();
    expect(escList.payments.some((p: any) => p.id === payment.id)).toBe(true);

    // Ops verification without overrideReason fails (400)
    const opsNoReasonRes = await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${payment.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: payment.id }) }
    );
    expect(opsNoReasonRes.status).toBe(400);

    // Ops verification WITH overrideReason succeeds and notifies BOTH customer & manager with the reason
    const reasonText = "Verified bank statement screenshot directly with manager on call";
    const opsOverrideRes = await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${payment.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({ action: "approve", overrideReason: reasonText }),
      }),
      { params: Promise.resolve({ id: payment.id }) }
    );
    expect(opsOverrideRes.status).toBe(200);

    const custNotifs = await testDb.db
      .select()
      .from(notifications)
      .where(eq(notifications.accountId, f.customerB.id));
    const mgrNotifs = await testDb.db
      .select()
      .from(notifications)
      .where(eq(notifications.accountId, f.manager.id));

    expect(custNotifs.some((n) => n.body.includes(reasonText))).toBe(true);
    expect(mgrNotifs.some((n) => n.body.includes(reasonText))).toBe(true);
  });

  it("does not auto-refund credit on booking cancellation, restricts reversal to ops_admin/super_admin, and hard-locks workspaces when annual subscription is past_due even with +8k credit", async () => {
    const f = await seedMarketplaceFixture({ venuePriceEtb: 200000 });
    const day = addDays(todayInAddis(), 40);

    const booking = await (
      await createBookingRoute(
        new Request("http://localhost/api/bookings", {
          method: "POST",
          headers: authHeaders(f.custAToken),
          body: JSON.stringify({
            venueId: f.venue.id,
            hallIds: [f.hall.id],
            startTime: `${day}T10:00:00Z`,
            endTime: `${day}T18:00:00Z`,
            guestCount: 200,
          }),
        })
      )
    ).json();

    const p = (
      await (
        await submitPaymentRoute(
          new NextRequest("http://localhost/api/payments", {
            method: "POST",
            headers: authHeaders(f.custAToken),
            body: JSON.stringify({
              purpose: "booking_deposit",
              provider: "cbe",
              bookingId: booking.id,
              receivingAccountId: f.venueReceivingAccount.id,
              agreedTotalEtb: 200000,
              amountEtb: 50000,
              referenceCode: "FT-CANCEL-TEST",
              receiptImageUrl: testReceiptUrl(f.customerA.id),
            }),
          })
        )
      ).json()
    ).payment;

    await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${p.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: p.id }) }
    );

    // Cancel booking -> credit remains 4,000 ETB (no auto-refund)
    const cancelRes = await cancelBookingRoute(
      new Request(`http://localhost/api/bookings/${booking.id}/cancel`, {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({ reason: "Customer rescheduled" }),
      }),
      { params: Promise.resolve({ id: booking.id }) }
    );
    expect(cancelRes.status).toBe(200);

    const afterCancelWallet = (
      await (
        await getCreditsRoute(
          new Request(`http://localhost/api/credits?partnerType=venue&partnerId=${f.venue.id}`, {
            headers: authHeaders(f.managerToken, false),
          })
        )
      ).json()
    ).wallet;
    expect(afterCancelWallet.balanceEtb).toBe(4000);

    // Venue manager / customer CANNOT reverse credit (403)
    const mgrReverseRes = await adjustCreditRoute(
      new Request("http://localhost/api/credits/adjust", {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({
          partnerType: "venue",
          partnerId: f.venue.id,
          entryType: "admin_reversal",
          amountEtb: 4000,
          note: "Self reversal try",
        }),
      })
    );
    expect(mgrReverseRes.status).toBe(403);

    // Ops Admin CAN reverse credit -> 4,000 + 4,000 = 8,000 ETB
    const opsReverseRes = await adjustCreditRoute(
      new Request("http://localhost/api/credits/adjust", {
        method: "POST",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({
          partnerType: "venue",
          partnerId: f.venue.id,
          entryType: "admin_reversal",
          amountEtb: 4000,
          referenceType: "booking",
          referenceId: booking.id,
          note: "Verified mutual cancellation reversal",
        }),
      })
    );
    expect(opsReverseRes.status).toBe(200);
    const revWallet = (await opsReverseRes.json()).wallet;
    expect(revWallet.balanceEtb).toBe(8000);

    // Set annual subscription period expired (past_due) -> HARD-LOCKED at +8,000 ETB credit!
    await testDb.db
      .update(subscriptions)
      .set({
        status: "past_due",
        currentPeriodEnd: new Date(Date.now() - 86400_000),
      })
      .where(
        and(
          eq(subscriptions.partnerType, "venue"),
          eq(subscriptions.partnerId, f.venue.id)
        )
      );

    // Hidden from public discovery
    const lockedVenueGetRes = await getVenueRoute(
      new Request(`http://localhost/api/venues/${f.venue.id}`),
      { params: Promise.resolve({ id: f.venue.id }) }
    );
    expect(lockedVenueGetRes.status).toBe(404);

    // Blocked from partner dashboard edits (403 SUBSCRIPTION_LOCKED)
    const lockedEditRes = await updateVenueRoute(
      new Request(`http://localhost/api/venues/${f.venue.id}`, {
        method: "PUT",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({ description: "Edit while locked" }),
      }),
      { params: Promise.resolve({ id: f.venue.id }) }
    );
    expect(lockedEditRes.status).toBe(403);
    const lockedErr = await lockedEditRes.json();
    expect(lockedErr.code).toBe("SUBSCRIPTION_LOCKED");

    // Partner CAN pay annual_subscription (12,000 ETB) and unlock upon verification
    const renewPayRes = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({
          purpose: "annual_subscription",
          provider: "cbe",
          partnerType: "venue",
          partnerId: f.venue.id,
          amountEtb: 12000,
          referenceCode: "SUB-RENEW-2026",
          receiptImageUrl: testReceiptUrl(f.manager.id),
        }),
      })
    );
    expect(renewPayRes.status).toBe(201);
    const renewPay = (await renewPayRes.json()).payment;

    const approveRenewRes = await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${renewPay.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: renewPay.id }) }
    );
    expect(approveRenewRes.status).toBe(200);

    // Now unlocked and balance (+8,000 ETB) preserved!
    const unlockedEditRes = await updateVenueRoute(
      new Request(`http://localhost/api/venues/${f.venue.id}`, {
        method: "PUT",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({ description: "Edit after subscription renewal" }),
      }),
      { params: Promise.resolve({ id: f.venue.id }) }
    );
    expect(unlockedEditRes.status).toBe(200);

    const wPreserved = (
      await (
        await getCreditsRoute(
          new Request(`http://localhost/api/credits?partnerType=venue&partnerId=${f.venue.id}`, {
            headers: authHeaders(f.managerToken, false),
          })
        )
      ).json()
    ).wallet;
    expect(wPreserved.balanceEtb).toBe(8000);
  });

  it("supports Vendor multi-message chat, quotes, same-date non-exclusive deals, anti-leakage normalization, custom rules, sandbox, and contact unlock after payment", async () => {
    const f = await seedMarketplaceFixture({ vendorPriceEtb: 100000 });
    const sharedDate = addDays(todayInAddis(), 18);

    // Public vendor listing exposes phone/email openly for browsing
    const pubVend = await (
      await getVendorRoute(new NextRequest(`http://localhost/api/vendors/${f.vendor.id}`), {
        params: Promise.resolve({ id: f.vendor.id }),
      })
    ).json();
    expect(pubVend.vendor.phone).toBe(f.vendor.phone);
    expect(pubVend.vendor.email).toBe(f.vendor.email);

    // Super admin creates custom rule & allowlist + tests sandbox (incl. ReDoS guard)
    const badRegexRes = await createModRuleRoute(
      new Request("http://localhost/api/admin/moderation/rules", {
        method: "POST",
        headers: authHeaders(f.adminToken),
        body: JSON.stringify({
          name: "Unsafe ReDoS",
          ruleType: "regex",
          pattern: "(a+)+$",
          action: "warn_and_flag",
        }),
      })
    );
    expect(badRegexRes.status).toBe(400);

    const kwRuleRes = await createModRuleRoute(
      new Request("http://localhost/api/admin/moderation/rules", {
        method: "POST",
        headers: authHeaders(f.adminToken),
        body: JSON.stringify({
          name: "External Pay Phrase",
          ruleType: "keyword",
          pattern: "pay me cash outside",
          action: "warn_and_flag",
        }),
      })
    );
    expect(kwRuleRes.status).toBe(201);

    const allowRuleRes = await createModRuleRoute(
      new Request("http://localhost/api/admin/moderation/rules", {
        method: "POST",
        headers: authHeaders(f.adminToken),
        body: JSON.stringify({
          name: "Table Count Phrase",
          ruleType: "allowlist",
          pattern: "table 200",
          action: "warn_and_flag",
        }),
      })
    );
    expect(allowRuleRes.status).toBe(201);

    const sandboxData = await (
      await testModSampleRoute(
        new Request("http://localhost/api/admin/moderation/test", {
          method: "POST",
          headers: authHeaders(f.adminToken),
          body: JSON.stringify({
            sampleText: "Let's pay me cash outside via zero nine one one 223344",
          }),
        })
      )
    ).json();
    expect(sandboxData.result.flagged).toBe(true);
    expect(sandboxData.result.matchedReasons.length).toBeGreaterThanOrEqual(2);

    // Two different customers inquire same date with the same vendor (no venue-style exclusivity lock)
    const inqARes = await createVendorInquiryRoute(
      new NextRequest("http://localhost/api/vendor-inquiries", {
        method: "POST",
        headers: authHeaders(f.custAToken),
        body: JSON.stringify({
          vendorId: f.vendor.id,
          eventDate: sharedDate,
          detail: "Morning wedding shoot on same date",
        }),
      })
    );
    expect(inqARes.status).toBe(201);
    const inqA = (await inqARes.json()).inquiry;

    const inqBRes = await createVendorInquiryRoute(
      new NextRequest("http://localhost/api/vendor-inquiries", {
        method: "POST",
        headers: authHeaders(f.custBToken),
        body: JSON.stringify({
          vendorId: f.vendor.id,
          eventDate: sharedDate,
          detail: "Evening reception crew on same date",
        }),
      })
    );
    expect(inqBRes.status).toBe(201);
    const inqB = (await inqBRes.json()).inquiry;

    // Customer A sends Amharic/spaced obfuscated phone in vendor chat -> Option C delivers + consumer liability warning + flag logged
    const leakMsgRes = await sendVendorMessageRoute(
      new NextRequest(`http://localhost/api/vendor-inquiries/${inqA.id}/messages`, {
        method: "POST",
        headers: authHeaders(f.custAToken),
        body: JSON.stringify({
          content: "Call zero nine one two 345678 before confirming",
        }),
      }),
      { params: Promise.resolve({ id: inqA.id }) }
    );
    expect(leakMsgRes.status).toBe(201);
    const leakPayload = await leakMsgRes.json();
    expect(leakPayload.message.moderationFlagged).toBe(true);
    expect(leakPayload.moderationWarning).toMatch(/not liable|agreement/i);

    // Ops admin sees full chat inspector & flagged queue
    const flagsRes = await listModFlagsRoute(
      new Request("http://localhost/api/admin/moderation/flags", {
        headers: authHeaders(f.opsToken, false),
      })
    );
    const flags = (await flagsRes.json()).flags;
    expect(flags.length).toBeGreaterThanOrEqual(1);

    const chatsRes = await listAdminChatsRoute(
      new Request("http://localhost/api/admin/moderation/chats", {
        headers: authHeaders(f.opsToken, false),
      })
    );
    const threads = (await chatsRes.json()).threads;
    expect(threads.some((t: any) => t.threadId === inqA.id)).toBe(true);

    // Ops marks flag as false positive
    const reviewRes = await reviewModFlagRoute(
      new Request("http://localhost/api/admin/moderation/flags", {
        method: "PATCH",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({ flagId: flags[0].id, status: "false_positive" }),
      })
    );
    expect(reviewRes.status).toBe(200);

    // Vendor replies with price quote (100,000 ETB total, 30,000 ETB deposit)
    const quoteRes = await sendVendorMessageRoute(
      new NextRequest(`http://localhost/api/vendor-inquiries/${inqA.id}/messages`, {
        method: "POST",
        headers: authHeaders(f.vendorToken),
        body: JSON.stringify({
          content: "Here is our official crew quote for your morning shoot.",
          quotedTotalEtb: 100000,
          quotedDepositEtb: 30000,
        }),
      }),
      { params: Promise.resolve({ id: inqA.id }) }
    );
    expect(quoteRes.status).toBe(201);

    // Customer A pays both inquiries on same date -> Confirm Paid succeeds for BOTH (3% on 100k = 3,000 each; vendor wallet 10k -> 4k)
    for (const [idx, inq, tok] of [
      [1, inqA, f.custAToken] as const,
      [2, inqB, f.custBToken] as const,
    ]) {
      const holdRes = await initiateCheckoutHoldRoute(
        new Request("http://localhost/api/payments/checkout-hold", {
          method: "POST",
          headers: authHeaders(tok),
          body: JSON.stringify({ partnerType: "vendor", vendorInquiryId: inq.id }),
        })
      );
      expect(holdRes.status).toBe(201);

      const payRes = await submitPaymentRoute(
        new NextRequest("http://localhost/api/payments", {
          method: "POST",
          headers: authHeaders(tok),
          body: JSON.stringify({
            purpose: "vendor_deal_payment",
            provider: "telebirr",
            vendorInquiryId: inq.id,
            receivingAccountId: f.vendorReceivingAccount.id,
            agreedTotalEtb: 100000,
            amountEtb: 30000,
            referenceCode: `TB-VEND-${idx}`,
            receiptImageUrl: testReceiptUrl(tok === f.custAToken ? f.customerA.id : f.customerB.id),
          }),
        })
      );
      expect(payRes.status).toBe(201);
      const payment = (await payRes.json()).payment;

      const confirmRes = await verifyPaymentRoute(
        new NextRequest(`http://localhost/api/payments/${payment.id}/verify`, {
          method: "POST",
          headers: authHeaders(f.vendorToken),
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ id: payment.id }) }
      );
      expect(confirmRes.status).toBe(200);
    }

    const vendWallet = (
      await (
        await getCreditsRoute(
          new Request(`http://localhost/api/credits?partnerType=vendor&partnerId=${f.vendor.id}`, {
            headers: authHeaders(f.vendorToken, false),
          })
        )
      ).json()
    ).wallet;
    expect(vendWallet.balanceEtb).toBe(4000);

    // Once deal A is confirmed & paid: (1) phone/email unlocked for Customer A, (2) contact sharing in chat passes without warnings!
    const unlockedVendRes = await getVendorRoute(
      new NextRequest(`http://localhost/api/vendors/${f.vendor.id}`, {
        headers: authHeaders(f.custAToken, false),
      }),
      { params: Promise.resolve({ id: f.vendor.id }) }
    );
    expect((await unlockedVendRes.json()).vendor.phone).toBe("+251911999888");

    const postPayMsgRes = await sendVendorMessageRoute(
      new NextRequest(`http://localhost/api/vendor-inquiries/${inqA.id}/messages`, {
        method: "POST",
        headers: authHeaders(f.vendorToken),
        body: JSON.stringify({
          content: "All set! Reach my producer on +251911999888 or @zemastudio",
        }),
      }),
      { params: Promise.resolve({ id: inqA.id }) }
    );
    expect(postPayMsgRes.status).toBe(201);
    const postPayData = await postPayMsgRes.json();
    expect(postPayData.message.moderationFlagged).toBe(false);
    expect(postPayData.moderationWarning).toBeNull();
  });

  it("uploads receipts without base64 fallback and enforces authenticated same-origin receipt proxy authorization", async () => {
    vi.stubEnv("S3_ENDPOINT", "http://mock-s3.local:9000");
    vi.stubEnv("S3_ACCESS_KEY", "test-access-key");
    vi.stubEnv("S3_SECRET_KEY", "test-secret-key");
    vi.stubEnv("S3_BUCKET_NAME", "venues");

    const storedObjects = new Map<string, { body: Uint8Array; contentType: string }>();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        const method = (init?.method || "GET").toUpperCase();
        const headers = (init?.headers || {}) as Record<string, string>;

        if (method === "PUT") {
          expect(headers.Authorization || headers.authorization || "").toMatch(/^AWS4-HMAC-SHA256 /);
          const rawBody = init?.body;
          const bytes =
            rawBody instanceof Uint8Array
              ? new Uint8Array(rawBody)
              : rawBody instanceof ArrayBuffer
                ? new Uint8Array(rawBody)
                : new Uint8Array(Buffer.from(String(rawBody ?? "")));
          storedObjects.set(urlStr, {
            body: bytes,
            contentType: headers["Content-Type"] || headers["content-type"] || "image/jpeg",
          });
          return new Response(null, { status: 200 });
        }

        if (method === "GET") {
          const entry = storedObjects.get(urlStr);
          if (!entry) {
            return new Response("Not found", { status: 404 });
          }
          return new Response(new Uint8Array(entry.body), {
            status: 200,
            headers: { "Content-Type": entry.contentType },
          });
        }

        if (method === "DELETE") {
          storedObjects.delete(urlStr);
          return new Response(null, { status: 204 });
        }

        return new Response("Method not allowed", { status: 405 });
      });

    try {
      const f = await seedMarketplaceFixture();
      const receiptBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
      const file = new File([receiptBytes], "cbe-slip.jpg", { type: "image/jpeg" });
      const fd = new FormData();
      fd.append("file", file);

      const uploadRes = await uploadReceiptRoute(
        new Request("http://localhost/api/uploads/receipt", {
          method: "POST",
          headers: authHeaders(f.custAToken, false),
          body: fd,
        })
      );
      expect(uploadRes.status).toBe(201);
      const uploadBody = await uploadRes.json();
      expect(uploadBody.status).toBe("ok");
      expect(typeof uploadBody.key).toBe("string");
      expect(uploadBody.url).toMatch(/^\/api\/uploads\/receipt\/file\?key=receipts%2F/);
      expect(uploadBody.url.startsWith("data:")).toBe(false);

      // Attach receipt to a booking payment for f.venue
      const day = addDays(todayInAddis(), 28);
      const bRes = await createBookingRoute(
        new Request("http://localhost/api/bookings", {
          method: "POST",
          headers: authHeaders(f.custAToken),
          body: JSON.stringify({
            venueId: f.venue.id,
            hallIds: [f.hall.id],
            startTime: `${day}T10:00:00Z`,
            endTime: `${day}T18:00:00Z`,
            guestCount: 200,
          }),
        })
      );
      expect(bRes.status).toBe(201);
      const booking = await bRes.json();

      const payRes = await submitPaymentRoute(
        new NextRequest("http://localhost/api/payments", {
          method: "POST",
          headers: authHeaders(f.custAToken),
          body: JSON.stringify({
            purpose: "booking_deposit",
            provider: "cbe",
            bookingId: booking.id,
            receivingAccountId: f.venueReceivingAccount.id,
            agreedTotalEtb: 200000,
            amountEtb: 50000,
            referenceCode: "FT-RECEIPT-PROXY-1",
            receiptImageUrl: uploadBody.url,
          }),
        })
      );
      expect(payRes.status).toBe(201);

      const fileUrl = `http://localhost${uploadBody.url}`;

      // 1. Unauthenticated -> 401
      const unauthRes = await getReceiptFileRoute(new Request(fileUrl));
      expect(unauthRes.status).toBe(401);

      // 2. Unrelated customer -> 403
      const otherRes = await getReceiptFileRoute(
        new Request(fileUrl, { headers: authHeaders(f.custBToken, false) })
      );
      expect(otherRes.status).toBe(403);

      // 3. Path traversal -> 400
      const traversalRes = await getReceiptFileRoute(
        new Request("http://localhost/api/uploads/receipt/file?key=receipts/../secret", {
          headers: authHeaders(f.custAToken, false),
        })
      );
      expect(traversalRes.status).toBe(400);

      // 4. Uploader, venue manager, and ops_admin -> 200 with matching bytes & content-type
      for (const token of [f.custAToken, f.managerToken, f.opsToken]) {
        const okRes = await getReceiptFileRoute(
          new Request(fileUrl, { headers: authHeaders(token, false) })
        );
        expect(okRes.status).toBe(200);
        expect(okRes.headers.get("content-type")).toBe("image/jpeg");
        const gotBytes = new Uint8Array(await okRes.arrayBuffer());
        expect(Array.from(gotBytes)).toEqual(Array.from(receiptBytes));
      }

      await deleteFromS3(uploadBody.key);
      expect(storedObjects.size).toBe(0);
    } finally {
      fetchSpy.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it("applies a payment approval at most once when two approvals race (subscription + booking)", async () => {
    const f = await seedMarketplaceFixture({ venuePriceEtb: 200000 });

    // Annual subscription: two concurrent Ops approvals must extend the period once.
    const [subBefore] = await testDb.db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.partnerType, "venue"), eq(subscriptions.partnerId, f.venue.id)))
      .limit(1);

    const subPay = (
      await (
        await submitPaymentRoute(
          new NextRequest("http://localhost/api/payments", {
            method: "POST",
            headers: authHeaders(f.managerToken),
            body: JSON.stringify({
              purpose: "annual_subscription",
              provider: "cbe",
              partnerType: "venue",
              partnerId: f.venue.id,
              amountEtb: 12000,
              referenceCode: "SUB-RACE-1",
              receiptImageUrl: testReceiptUrl(f.manager.id),
            }),
          })
        )
      ).json()
    ).payment;

    const approveSub = () =>
      verifyPaymentRoute(
        new NextRequest(`http://localhost/api/payments/${subPay.id}/verify`, {
          method: "POST",
          headers: authHeaders(f.opsToken),
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ id: subPay.id }) }
      );
    const subStatuses = (await Promise.all([approveSub(), approveSub()])).map((r) => r.status);
    expect(subStatuses.filter((s) => s === 200)).toHaveLength(1);

    const [subAfter] = await testDb.db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.partnerType, "venue"), eq(subscriptions.partnerId, f.venue.id)))
      .limit(1);
    const yearMs = 365 * 24 * 3600 * 1000;
    const base = subBefore && subBefore.currentPeriodEnd.getTime() > Date.now()
      ? subBefore.currentPeriodEnd.getTime()
      : Date.now();
    // Extended by one year, not two (allow a minute of clock slack).
    expect(subAfter.currentPeriodEnd.getTime() - base).toBeLessThan(yearMs + 60_000);

    // Booking deposit: two concurrent manager approvals must count the money once.
    const day = addDays(todayInAddis(), 50);
    const booking = await (
      await createBookingRoute(
        new Request("http://localhost/api/bookings", {
          method: "POST",
          headers: authHeaders(f.custAToken),
          body: JSON.stringify({
            venueId: f.venue.id,
            hallIds: [f.hall.id],
            startTime: `${day}T10:00:00Z`,
            endTime: `${day}T18:00:00Z`,
            guestCount: 150,
          }),
        })
      )
    ).json();

    const bookPay = (
      await (
        await submitPaymentRoute(
          new NextRequest("http://localhost/api/payments", {
            method: "POST",
            headers: authHeaders(f.custAToken),
            body: JSON.stringify({
              purpose: "booking_deposit",
              provider: "cbe",
              bookingId: booking.id,
              receivingAccountId: f.venueReceivingAccount.id,
              agreedTotalEtb: 200000,
              amountEtb: 50000,
              referenceCode: "FT-RACE-1",
              receiptImageUrl: testReceiptUrl(f.customerA.id),
            }),
          })
        )
      ).json()
    ).payment;

    const approveBooking = () =>
      verifyPaymentRoute(
        new NextRequest(`http://localhost/api/payments/${bookPay.id}/verify`, {
          method: "POST",
          headers: authHeaders(f.managerToken),
          body: JSON.stringify({ action: "approve" }),
        }),
        { params: Promise.resolve({ id: bookPay.id }) }
      );
    const bookStatuses = (await Promise.all([approveBooking(), approveBooking()])).map(
      (r) => r.status
    );
    expect(bookStatuses.filter((s) => s === 200)).toHaveLength(1);

    const [bookingAfter] = await testDb.db
      .select()
      .from(bookings)
      .where(eq(bookings.id, booking.id))
      .limit(1);
    expect(bookingAfter.amountPaidEtb).toBe(50000);
    expect(bookingAfter.status).toBe("confirmed");
  });

  it("does not persist a customer's agreed total on the booking until the payment is verified", async () => {
    const f = await seedMarketplaceFixture({ venuePriceEtb: 200000 });
    const day = addDays(todayInAddis(), 55);
    const booking = await (
      await createBookingRoute(
        new Request("http://localhost/api/bookings", {
          method: "POST",
          headers: authHeaders(f.custAToken),
          body: JSON.stringify({
            venueId: f.venue.id,
            hallIds: [f.hall.id],
            startTime: `${day}T10:00:00Z`,
            endTime: `${day}T18:00:00Z`,
            guestCount: 150,
          }),
        })
      )
    ).json();

    const [before] = await testDb.db
      .select()
      .from(bookings)
      .where(eq(bookings.id, booking.id))
      .limit(1);

    const payRes = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.custAToken),
        body: JSON.stringify({
          purpose: "booking_deposit",
          provider: "cbe",
          bookingId: booking.id,
          receivingAccountId: f.venueReceivingAccount.id,
          agreedTotalEtb: 5_000_000,
          amountEtb: 50000,
          referenceCode: "FT-INFLATED-1",
          receiptImageUrl: testReceiptUrl(f.customerA.id),
        }),
      })
    );
    expect(payRes.status).toBe(201);
    const payment = (await payRes.json()).payment;
    expect(payment.agreedTotalEtb).toBe(5_000_000);

    const [after] = await testDb.db
      .select()
      .from(bookings)
      .where(eq(bookings.id, booking.id))
      .limit(1);
    expect(after.agreedTotalEtb).toBe(before.agreedTotalEtb);
  });

  it("only accepts receipt and attachment URLs the caller uploaded", async () => {
    const f = await seedMarketplaceFixture({ venuePriceEtb: 200000 });
    const day = addDays(todayInAddis(), 60);
    const booking = await (
      await createBookingRoute(
        new Request("http://localhost/api/bookings", {
          method: "POST",
          headers: authHeaders(f.custBToken),
          body: JSON.stringify({
            venueId: f.venue.id,
            hallIds: [f.hall.id],
            startTime: `${day}T10:00:00Z`,
            endTime: `${day}T18:00:00Z`,
            guestCount: 150,
          }),
        })
      )
    ).json();

    const submitWithReceipt = (receiptImageUrl: string) =>
      submitPaymentRoute(
        new NextRequest("http://localhost/api/payments", {
          method: "POST",
          headers: authHeaders(f.custBToken),
          body: JSON.stringify({
            purpose: "booking_deposit",
            provider: "cbe",
            bookingId: booking.id,
            receivingAccountId: f.venueReceivingAccount.id,
            agreedTotalEtb: 200000,
            amountEtb: 50000,
            receiptImageUrl,
          }),
        })
      );

    // Customer B cannot claim customer A's receipt key (would grant read access to it).
    expect((await submitWithReceipt(testReceiptUrl(f.customerA.id))).status).toBe(403);
    // External URLs and data URLs are rejected.
    expect((await submitWithReceipt("https://evil.example/receipt.jpg")).status).toBe(400);
    expect((await submitWithReceipt("data:image/png;base64,AAAA")).status).toBe(400);
    // The caller's own upload is accepted.
    expect((await submitWithReceipt(testReceiptUrl(f.customerB.id))).status).toBe(201);

    // Chat attachments follow the same rule.
    const inq = (
      await (
        await createVendorInquiryRoute(
          new NextRequest("http://localhost/api/vendor-inquiries", {
            method: "POST",
            headers: authHeaders(f.custBToken),
            body: JSON.stringify({ vendorId: f.vendor.id, eventDate: day, detail: "Photos please" }),
          })
        )
      ).json()
    ).inquiry;
    const sendAttachment = (attachmentUrl: string) =>
      sendVendorMessageRoute(
        new NextRequest(`http://localhost/api/vendor-inquiries/${inq.id}/messages`, {
          method: "POST",
          headers: authHeaders(f.custBToken),
          body: JSON.stringify({ content: "See attached", attachmentUrl }),
        }),
        { params: Promise.resolve({ id: inq.id }) }
      );
    expect((await sendAttachment("https://evil.example/x.png")).status).toBe(400);
    expect((await sendAttachment(testReceiptUrl(f.customerA.id))).status).toBe(403);
    expect((await sendAttachment(testReceiptUrl(f.customerB.id))).status).toBe(201);
  });

  it("does not cancel an existing booking request when its checkout is abandoned", async () => {
    const f = await seedMarketplaceFixture({ venuePriceEtb: 200000 });
    const day = addDays(todayInAddis(), 65);
    const booking = await (
      await createBookingRoute(
        new Request("http://localhost/api/bookings", {
          method: "POST",
          headers: authHeaders(f.custAToken),
          body: JSON.stringify({
            venueId: f.venue.id,
            hallIds: [f.hall.id],
            startTime: `${day}T10:00:00Z`,
            endTime: `${day}T18:00:00Z`,
            guestCount: 150,
          }),
        })
      )
    ).json();

    // Customer opens the deposit screen for the existing request, then leaves.
    const holdRes = await initiateCheckoutHoldRoute(
      new Request("http://localhost/api/payments/checkout-hold", {
        method: "POST",
        headers: authHeaders(f.custAToken),
        body: JSON.stringify({ partnerType: "venue", bookingId: booking.id }),
      })
    );
    expect(holdRes.status).toBe(201);

    // Well past any hold window.
    await testDb.db
      .update(bookings)
      .set({ checkoutHoldExpiresAt: new Date(Date.now() - 3600_000) })
      .where(eq(bookings.id, booking.id));
    await releaseExpiredCheckoutHolds();

    const [after] = await testDb.db.select().from(bookings).where(eq(bookings.id, booking.id)).limit(1);
    expect(after.status).toBe("requested");
  });
});
