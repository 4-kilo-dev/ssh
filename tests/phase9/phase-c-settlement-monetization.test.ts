import { describe, it, expect, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { setupTestDatabase, type TestDbInstance } from "../helpers/db";
import {
  auditLogs,
  commissionLedger,
  feeStatements,
  subscriptions,
  vendors,
  venuePayouts,
  venues,
} from "@/lib/db/schema";
import { createAccount } from "@/lib/services/account-service";
import { createVenue } from "@/lib/services/venue-service";
import { createHall } from "@/lib/services/hall-service";
import { createVendor } from "@/lib/services/vendor-service";
import { signGatewayWebhookPayload } from "@/lib/services/settlement-service";
import { createSession, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { resetRateLimits } from "@/lib/auth/rate-limit";
import { addDays, todayInAddis } from "@/lib/services/venue-calendar-service";

import {
  GET as getSettlementSettingsRoute,
  PUT as updateSettlementSettingsRoute,
} from "@/app/api/admin/settlement-settings/route";
import {
  GET as listVenuePayoutAccountsRoute,
  POST as createVenuePayoutAccountRoute,
} from "@/app/api/venues/[id]/payout-accounts/route";
import {
  PATCH as updateVenuePayoutAccountRoute,
} from "@/app/api/venues/[id]/payout-accounts/[accountId]/route";
import { GET as checkoutInfoRoute } from "@/app/api/payments/checkout-info/route";
import {
  GET as listPaymentsRoute,
  POST as submitPaymentRoute,
} from "@/app/api/payments/route";
import { POST as verifyPaymentRoute } from "@/app/api/payments/[id]/verify/route";
import { POST as paymentWebhookRoute } from "@/app/api/payments/webhook/route";
import { GET as listAdminPayoutsRoute } from "@/app/api/admin/payouts/route";
import { POST as disbursePayoutRoute } from "@/app/api/admin/payouts/[id]/disburse/route";
import { GET as listVenuePayoutsRoute } from "@/app/api/venues/[id]/payouts/route";
import {
  GET as listFeeStatementsRoute,
  POST as createFeeStatementRoute,
} from "@/app/api/fee-statements/route";
import {
  GET as listSubscriptionsRoute,
  PUT as updateSubscriptionRoute,
} from "@/app/api/subscriptions/route";
import { POST as boostVendorRoute } from "@/app/api/vendors/[id]/boost/route";
import { GET as listVenuesRoute } from "@/app/api/venues/route";
import { GET as getVenueRoute, PUT as updateVenueRoute } from "@/app/api/venues/[id]/route";
import { GET as listVendorsRoute } from "@/app/api/vendors/route";
import { POST as createPackageRoute } from "@/app/api/venues/[id]/packages/route";
import { POST as createBookingRoute } from "@/app/api/bookings/route";

function authHeaders(token: string, json = true): Record<string, string> {
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    Cookie: `${SESSION_COOKIE_NAME}=${token}`,
  };
}

describe("Phase C — 3-Mode Settlement, Payout Accounts, Fee Statements, Subscriptions & Boosts", () => {
  let testDb: TestDbInstance;

  beforeEach(async () => {
    resetRateLimits();
    testDb = await setupTestDatabase();
  });

  async function seedFixture() {
    const superAdmin = await createAccount({
      name: "Root Super Admin",
      phone: "+251911000001",
      role: "super_admin",
    });
    const opsAdmin = await createAccount({
      name: "Concierge Ops Admin",
      phone: "+251911000002",
      role: "ops_admin",
    });
    const manager = await createAccount({
      name: "Skylight Director",
      phone: "+251911000003",
      role: "venue_manager",
    });
    const customer = await createAccount({
      name: "Hana Customer",
      phone: "+251911000004",
      role: "user",
    });
    const vendorOwner = await createAccount({
      name: "Tena Catering Owner",
      phone: "+251911000005",
      role: "vendor",
    });

    const venue = await createVenue({
      managerId: manager.id,
      name: "Skylight Ballroom",
      area: "Bole",
      type: "Hotel ballroom",
      managementMode: "co_managed",
      listingStatus: "published",
      depositType: "percentage",
      depositValue: 25,
    });
    const hall = await createHall(manager.id, {
      venueId: venue.id,
      name: "Main Crystal Hall",
      capacity: 400,
      pricePerDayEtb: 100000,
    });
    const vendor = await createVendor({
      ownerId: vendorOwner.id,
      name: "Tena Catering",
      category: "Catering",
      area: "Bole",
      priceRange: "15000",
    });

    const [adminSess, opsSess, managerSess, custSess, vendorSess] = await Promise.all([
      createSession(superAdmin.id),
      createSession(opsAdmin.id),
      createSession(manager.id),
      createSession(customer.id),
      createSession(vendorOwner.id),
    ]);

    const pkgRes = await createPackageRoute(
      new Request(`http://localhost/api/venues/${venue.id}/packages`, {
        method: "POST",
        headers: authHeaders(managerSess.sessionToken),
        body: JSON.stringify({
          name: "Royal Wedding Package",
          pricingModel: "flat",
          priceEtb: 80000,
          hallId: hall.id,
        }),
      }),
      { params: Promise.resolve({ id: venue.id }) }
    );
    const { package: pkg } = await pkgRes.json();

    return {
      superAdmin,
      opsAdmin,
      manager,
      customer,
      vendorOwner,
      venue,
      hall,
      vendor,
      pkg,
      adminToken: adminSess.sessionToken,
      opsToken: opsSess.sessionToken,
      managerToken: managerSess.sessionToken,
      customerToken: custSess.sessionToken,
      vendorToken: vendorSess.sessionToken,
    };
  }

  async function createTestBooking(params: {
    customerToken: string;
    venueId: string;
    hallId: string;
    packageId: string;
    dayOffset: number;
  }) {
    const dateStr = addDays(todayInAddis(), params.dayOffset);
    const res = await createBookingRoute(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: authHeaders(params.customerToken),
        body: JSON.stringify({
          venueId: params.venueId,
          hallIds: [params.hallId],
          startTime: `${dateStr}T10:00:00+03:00`,
          endTime: `${dateStr}T14:00:00+03:00`,
          guestCount: 200,
          packageId: params.packageId,
        }),
      })
    );
    expect(res.status).toBe(201);
    return await res.json();
  }

  it("Mode 1 (platform_collected default): customer pays Yabota, ops verifies, booking confirms, commission withheld, super_admin disburses net payout", async () => {
    const f = await seedFixture();

    // Manager adds venue's CBE payout account
    const acctRes = await createVenuePayoutAccountRoute(
      new NextRequest(`http://localhost/api/venues/${f.venue.id}/payout-accounts`, {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({
          provider: "cbe",
          accountHolderName: "Skylight Hospitality PLC",
          accountNumber: "1000456789123",
          isPrimary: true,
        }),
      }),
      { params: Promise.resolve({ id: f.venue.id }) }
    );
    expect(acctRes.status).toBe(201);

    // Booking: 80,000 ETB total -> 25% deposit = 20,000 ETB
    const booking = await createTestBooking({
      customerToken: f.customerToken,
      venueId: f.venue.id,
      hallId: f.hall.id,
      packageId: f.pkg.id,
      dayOffset: 5,
    });
    expect(booking.depositRequiredEtb).toBe(20000);
    expect(booking.settlementModeSnapshot).toBe("platform_collected");

    // Checkout info exposes Yabota collection accounts
    const infoRes = await checkoutInfoRoute(
      new NextRequest(`http://localhost/api/payments/checkout-info?bookingId=${booking.id}`, {
        headers: authHeaders(f.customerToken, false),
      })
    );
    expect(infoRes.status).toBe(200);
    const info = await infoRes.json();
    expect(info.settlement.effectiveSettlementMode).toBe("platform_collected");
    expect(info.settlement.collector).toBe("platform");
    expect(info.settlement.receivingAccounts.type).toBe("platform");
    expect(info.settlement.receivingAccounts.cbeAccountNumber).toBeTruthy();

    // Customer submits Telebirr deposit reference
    const payRes = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.customerToken),
        body: JSON.stringify({
          purpose: "booking_deposit",
          bookingId: booking.id,
          provider: "telebirr",
          amountEtb: 20000,
          referenceCode: "TB-998877",
        }),
      })
    );
    expect(payRes.status).toBe(201);
    const { payment } = await payRes.json();
    expect(payment.collector).toBe("platform");
    expect(payment.platformFeeEtb).toBe(1000); // 5% of 20,000 ETB
    expect(payment.netVenueAmountEtb).toBe(19000);

    // Venue manager CANNOT verify platform-collected money
    const forbiddenVerify = await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${payment.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: payment.id }) }
    );
    expect(forbiddenVerify.status).toBe(403);

    // ops_admin verifies platform-collected transfer -> auto-confirms booking, settles commission, queues payout
    const verifyRes = await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${payment.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: payment.id }) }
    );
    expect(verifyRes.status).toBe(200);

    // Verify commission_ledger & venue_payouts math
    const ledgers = await testDb.db
      .select()
      .from(commissionLedger)
      .where(eq(commissionLedger.bookingId, booking.id));
    expect(ledgers).toHaveLength(1);
    expect(ledgers[0].collectionMethod).toBe("withheld_from_payout");
    expect(ledgers[0].status).toBe("settled");
    expect(ledgers[0].commissionEtb).toBe(1000);

    const adminPayoutsRes = await listAdminPayoutsRoute(
      new NextRequest("http://localhost/api/admin/payouts", {
        headers: authHeaders(f.opsToken, false),
      })
    );
    expect(adminPayoutsRes.status).toBe(200);
    const { payouts } = await adminPayoutsRes.json();
    expect(payouts).toHaveLength(1);
    expect(payouts[0].grossCollectedEtb).toBe(20000);
    expect(payouts[0].commissionWithheldEtb).toBe(1000);
    expect(payouts[0].netPayoutEtb).toBe(19000);
    expect(payouts[0].status).toBe("pending_payout");

    // ops_admin can mark processing, but CANNOT mark paid
    const procRes = await disbursePayoutRoute(
      new NextRequest(`http://localhost/api/admin/payouts/${payouts[0].id}/disburse`, {
        method: "POST",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({ status: "processing" }),
      }),
      { params: Promise.resolve({ id: payouts[0].id }) }
    );
    expect(procRes.status).toBe(200);

    const opsPaidAttempt = await disbursePayoutRoute(
      new NextRequest(`http://localhost/api/admin/payouts/${payouts[0].id}/disburse`, {
        method: "POST",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({ status: "paid", transferReference: "FT-OPS-BLOCKED" }),
      }),
      { params: Promise.resolve({ id: payouts[0].id }) }
    );
    expect(opsPaidAttempt.status).toBe(403);

    // super_admin disburses paid with outbound transfer reference
    const paidRes = await disbursePayoutRoute(
      new NextRequest(`http://localhost/api/admin/payouts/${payouts[0].id}/disburse`, {
        method: "POST",
        headers: authHeaders(f.adminToken),
        body: JSON.stringify({ status: "paid", transferReference: "CBE-FT-20261126-77" }),
      }),
      { params: Promise.resolve({ id: payouts[0].id }) }
    );
    expect(paidRes.status).toBe(200);
    const paidData = await paidRes.json();
    expect(paidData.payout.status).toBe("paid");
    expect(paidData.payout.transferReference).toBe("CBE-FT-20261126-77");

    // Venue manager sees their routed payout history
    const venuePayoutRes = await listVenuePayoutsRoute(
      new NextRequest(`http://localhost/api/venues/${f.venue.id}/payouts`, {
        headers: authHeaders(f.managerToken, false),
      }),
      { params: Promise.resolve({ id: f.venue.id }) }
    );
    expect(venuePayoutRes.status).toBe(200);
    const venuePayoutData = await venuePayoutRes.json();
    expect(venuePayoutData.payouts[0].status).toBe("paid");
  });

  it("Mode 2 (direct_to_venue override): venue receives deposit directly, ledger queues unbilled commission, statement billed & paid", async () => {
    const f = await seedFixture();

    // Non-ops manager cannot override settlementMode
    const forbiddenOverride = await updateVenueRoute(
      new Request(`http://localhost/api/venues/${f.venue.id}`, {
        method: "PUT",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({ settlementMode: "direct_to_venue" }),
      }),
      { params: Promise.resolve({ id: f.venue.id }) }
    );
    expect(forbiddenOverride.status).toBe(403);

    // ops_admin sets direct_to_venue override and verifies venue CBE account
    const overrideRes = await updateVenueRoute(
      new Request(`http://localhost/api/venues/${f.venue.id}`, {
        method: "PUT",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({ settlementMode: "direct_to_venue" }),
      }),
      { params: Promise.resolve({ id: f.venue.id }) }
    );
    expect(overrideRes.status).toBe(200);

    const createAcctRes = await createVenuePayoutAccountRoute(
      new NextRequest(`http://localhost/api/venues/${f.venue.id}/payout-accounts`, {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({
          provider: "cbe",
          accountHolderName: "Skylight Direct Account",
          accountNumber: "1000888999000",
        }),
      }),
      { params: Promise.resolve({ id: f.venue.id }) }
    );
    const { payoutAccount } = await createAcctRes.json();

    const verifyAcctRes = await updateVenuePayoutAccountRoute(
      new NextRequest(
        `http://localhost/api/venues/${f.venue.id}/payout-accounts/${payoutAccount.id}`,
        {
          method: "PATCH",
          headers: authHeaders(f.opsToken),
          body: JSON.stringify({ verified: true }),
        }
      ),
      { params: Promise.resolve({ id: f.venue.id, accountId: payoutAccount.id }) }
    );
    expect(verifyAcctRes.status).toBe(200);

    // Create booking & inspect checkout info -> collector is 'venue'
    const booking = await createTestBooking({
      customerToken: f.customerToken,
      venueId: f.venue.id,
      hallId: f.hall.id,
      packageId: f.pkg.id,
      dayOffset: 10,
    });
    expect(booking.settlementModeSnapshot).toBe("direct_to_venue");

    const infoRes = await checkoutInfoRoute(
      new NextRequest(`http://localhost/api/payments/checkout-info?bookingId=${booking.id}`, {
        headers: authHeaders(f.customerToken, false),
      })
    );
    const info = await infoRes.json();
    expect(info.settlement.collector).toBe("venue");
    expect(info.settlement.receivingAccounts.type).toBe("venue");
    expect(info.settlement.receivingAccounts.accounts[0].accountNumber).toBe("1000888999000");

    // Customer submits CBE deposit directly to venue
    const payRes = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.customerToken),
        body: JSON.stringify({
          purpose: "booking_deposit",
          bookingId: booking.id,
          provider: "cbe",
          amountEtb: 20000,
          referenceCode: "CBE-DIRECT-1122",
        }),
      })
    );
    expect(payRes.status).toBe(201);
    const { payment } = await payRes.json();
    expect(payment.collector).toBe("venue");

    // Venue Manager verifies direct deposit -> booking confirms, unbilled commission ledger added, NO venue_payouts row created
    const verifyRes = await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${payment.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: payment.id }) }
    );
    expect(verifyRes.status).toBe(200);

    const payoutRows = await testDb.db
      .select()
      .from(venuePayouts)
      .where(eq(venuePayouts.venueId, f.venue.id));
    expect(payoutRows).toHaveLength(0);

    const ledgersBefore = await testDb.db
      .select()
      .from(commissionLedger)
      .where(eq(commissionLedger.bookingId, booking.id));
    expect(ledgersBefore).toHaveLength(1);
    expect(ledgersBefore[0].collectionMethod).toBe("invoiced_to_venue");
    expect(ledgersBefore[0].status).toBe("unbilled");
    expect(ledgersBefore[0].commissionEtb).toBe(1000);

    // ops_admin generates periodic fee statement -> ledger becomes 'invoiced'
    const stmtRes = await createFeeStatementRoute(
      new NextRequest("http://localhost/api/fee-statements", {
        method: "POST",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({ mode: "from_ledger", venueId: f.venue.id }),
      })
    );
    expect(stmtRes.status).toBe(201);
    const { statement } = await stmtRes.json();
    expect(statement.totalAmountEtb).toBe(1000);
    expect(statement.status).toBe("open");

    // Venue manager pays fee statement to Yabota, ops verifies -> statement 'paid' & ledger 'settled'
    const stmtPayRes = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({
          purpose: "fee_statement",
          targetReferenceId: statement.id,
          provider: "telebirr",
          referenceCode: "TB-STMT-555",
        }),
      })
    );
    expect(stmtPayRes.status).toBe(201);
    const { payment: stmtPay } = await stmtPayRes.json();

    const stmtVerifyRes = await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${stmtPay.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: stmtPay.id }) }
    );
    expect(stmtVerifyRes.status).toBe(200);

    const [updatedStmt] = await testDb.db
      .select()
      .from(feeStatements)
      .where(eq(feeStatements.id, statement.id));
    expect(updatedStmt.status).toBe("paid");

    const [settledLedger] = await testDb.db
      .select()
      .from(commissionLedger)
      .where(eq(commissionLedger.bookingId, booking.id));
    expect(settledLedger.status).toBe("settled");
  });

  it("Mode 3 (gateway_split): subaccount split intent + HMAC-signed idempotent webhook settles commission and payout atomically", async () => {
    const f = await seedFixture();

    await updateVenueRoute(
      new Request(`http://localhost/api/venues/${f.venue.id}`, {
        method: "PUT",
        headers: authHeaders(f.adminToken),
        body: JSON.stringify({ settlementMode: "gateway_split" }),
      }),
      { params: Promise.resolve({ id: f.venue.id }) }
    );

    const createAcctRes = await createVenuePayoutAccountRoute(
      new NextRequest(`http://localhost/api/venues/${f.venue.id}/payout-accounts`, {
        method: "POST",
        headers: authHeaders(f.adminToken),
        body: JSON.stringify({
          provider: "cbe",
          accountHolderName: "Skylight Split PLC",
          accountNumber: "1000777888999",
          gatewayProvider: "chapa",
          gatewaySubaccountId: "ACCT_CHAPA_SPLIT_01",
          verified: true,
        }),
      }),
      { params: Promise.resolve({ id: f.venue.id }) }
    );
    expect(createAcctRes.status).toBe(201);

    const booking = await createTestBooking({
      customerToken: f.customerToken,
      venueId: f.venue.id,
      hallId: f.hall.id,
      packageId: f.pkg.id,
      dayOffset: 15,
    });
    expect(booking.settlementModeSnapshot).toBe("gateway_split");

    const splitInitRes = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.customerToken),
        body: JSON.stringify({
          purpose: "booking_deposit",
          bookingId: booking.id,
          amountEtb: 20000,
        }),
      })
    );
    expect(splitInitRes.status).toBe(201);
    const { payment, checkoutSession } = await splitInitRes.json();
    expect(payment.collector).toBe("gateway");
    expect(checkoutSession.subaccountId).toBe("ACCT_CHAPA_SPLIT_01");
    expect(checkoutSession.splitCommissionEtb).toBe(1000);
    expect(checkoutSession.splitNetVenueEtb).toBe(19000);

    const webhookBody = JSON.stringify({
      event: "charge.success",
      referenceCode: checkoutSession.txRef,
      providerTxnId: "CHAPA-TX-9001",
      amountEtb: 20000,
      subaccountId: "ACCT_CHAPA_SPLIT_01",
    });

    // Unsigned webhook rejected with 401
    const unsignedRes = await paymentWebhookRoute(
      new NextRequest("http://localhost/api/payments/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-yabota-signature": "bad-sig" },
        body: webhookBody,
      })
    );
    expect(unsignedRes.status).toBe(401);

    // Valid HMAC-signed webhook settles everything atomically
    const sig = signGatewayWebhookPayload(webhookBody);
    const signedRes = await paymentWebhookRoute(
      new NextRequest("http://localhost/api/payments/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-yabota-signature": sig },
        body: webhookBody,
      })
    );
    expect(signedRes.status).toBe(200);
    const signedData = await signedRes.json();
    expect(signedData.idempotent).toBe(false);
    expect(signedData.payment.status).toBe("succeeded");

    // Replaying identical signed webhook is idempotent (no duplicate commission/payout)
    const replayRes = await paymentWebhookRoute(
      new NextRequest("http://localhost/api/payments/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-yabota-signature": sig },
        body: webhookBody,
      })
    );
    expect(replayRes.status).toBe(200);
    const replayData = await replayRes.json();
    expect(replayData.idempotent).toBe(true);

    const splitLedgers = await testDb.db
      .select()
      .from(commissionLedger)
      .where(eq(commissionLedger.bookingId, booking.id));
    expect(splitLedgers).toHaveLength(1);
    expect(splitLedgers[0].collectionMethod).toBe("split_at_gateway");
    expect(splitLedgers[0].status).toBe("settled");

    const splitPayouts = await testDb.db
      .select()
      .from(venuePayouts)
      .where(eq(venuePayouts.bookingId, booking.id));
    expect(splitPayouts).toHaveLength(1);
    expect(splitPayouts[0].status).toBe("settled_at_gateway");
    expect(splitPayouts[0].netPayoutEtb).toBe(19000);
  });

  it("Annual Subscriptions (suspended partners hidden & restored upon payment) + Paid/Hardened Boost Ranking", async () => {
    const f = await seedFixture();

    // 1. Default without subscription rows -> venue & vendor remain publicly visible
    const pubVenues1 = await (await listVenuesRoute(new Request("http://localhost/api/venues"))).json();
    const pubVendors1 = await (
      await listVendorsRoute(new NextRequest("http://localhost/api/vendors"))
    ).json();
    expect(pubVenues1.venues.some((v: any) => v.id === f.venue.id)).toBe(true);
    expect(pubVendors1.vendors.some((v: any) => v.id === f.vendor.id)).toBe(true);

    // 2. Suspend both partners -> hidden from public endpoints
    await updateSubscriptionRoute(
      new NextRequest("http://localhost/api/subscriptions", {
        method: "PUT",
        headers: authHeaders(f.adminToken),
        body: JSON.stringify({
          partnerType: "venue",
          partnerId: f.venue.id,
          status: "suspended",
        }),
      })
    );
    await updateSubscriptionRoute(
      new NextRequest("http://localhost/api/subscriptions", {
        method: "PUT",
        headers: authHeaders(f.adminToken),
        body: JSON.stringify({
          partnerType: "vendor",
          partnerId: f.vendor.id,
          status: "suspended",
        }),
      })
    );

    const pubVenues2 = await (await listVenuesRoute(new Request("http://localhost/api/venues"))).json();
    const pubVendors2 = await (
      await listVendorsRoute(new NextRequest("http://localhost/api/vendors"))
    ).json();
    expect(pubVenues2.venues.some((v: any) => v.id === f.venue.id)).toBe(false);
    expect(pubVendors2.vendors.some((v: any) => v.id === f.vendor.id)).toBe(false);

    const hiddenVenueDetail = await getVenueRoute(
      new Request(`http://localhost/api/venues/${f.venue.id}`),
      { params: Promise.resolve({ id: f.venue.id }) }
    );
    expect(hiddenVenueDetail.status).toBe(404);

    // 3. Submit & verify annual subscription payment -> partner visibility restored
    const subPayRes = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.managerToken),
        body: JSON.stringify({
          purpose: "annual_subscription",
          partnerType: "venue",
          partnerId: f.venue.id,
          provider: "cbe",
          referenceCode: "CBE-SUB-2026",
        }),
      })
    );
    expect(subPayRes.status).toBe(201);
    const { payment: subPay } = await subPayRes.json();
    await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${subPay.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: subPay.id }) }
    );

    const pubVenues3 = await (await listVenuesRoute(new Request("http://localhost/api/venues"))).json();
    expect(pubVenues3.venues.some((v: any) => v.id === f.venue.id)).toBe(true);

    // Restore vendor subscription & test HTTP boost hardening + expiry ranking
    await updateSubscriptionRoute(
      new NextRequest("http://localhost/api/subscriptions", {
        method: "PUT",
        headers: authHeaders(f.adminToken),
        body: JSON.stringify({
          partnerType: "vendor",
          partnerId: f.vendor.id,
          status: "active",
        }),
      })
    );

    // Unapproved vendor owner HTTP self-boost MUST fail with 403
    const selfBoostRes = await boostVendorRoute(
      new NextRequest(`http://localhost/api/vendors/${f.vendor.id}/boost`, {
        method: "POST",
        headers: authHeaders(f.vendorToken),
        body: JSON.stringify({ boostStatus: "boosted", boostScore: 99 }),
      }),
      { params: Promise.resolve({ id: f.vendor.id }) }
    );
    expect(selfBoostRes.status).toBe(403);

    // Add a second vendor so we can test ranking before/after paid boost & expiry
    const secondOwner = await createAccount({
      name: "Second Vendor Owner",
      phone: "+251911000099",
      role: "vendor",
    });
    const v2 = await createVendor({
      ownerId: secondOwner.id,
      name: "Zema Sound",
      category: "Catering",
      area: "Bole",
    });

    // Purchase premium_boost for first vendor & verify by ops -> ranks #1 with boostExpiresAt in future
    const boostPayRes = await submitPaymentRoute(
      new NextRequest("http://localhost/api/payments", {
        method: "POST",
        headers: authHeaders(f.vendorToken),
        body: JSON.stringify({
          purpose: "premium_boost",
          partnerType: "vendor",
          partnerId: f.vendor.id,
          provider: "telebirr",
          referenceCode: "TB-BOOST-01",
        }),
      })
    );
    expect(boostPayRes.status).toBe(201);
    const { payment: boostPay } = await boostPayRes.json();
    await verifyPaymentRoute(
      new NextRequest(`http://localhost/api/payments/${boostPay.id}/verify`, {
        method: "POST",
        headers: authHeaders(f.opsToken),
        body: JSON.stringify({ action: "approve" }),
      }),
      { params: Promise.resolve({ id: boostPay.id }) }
    );

    const ranked1 = await (
      await listVendorsRoute(new NextRequest("http://localhost/api/vendors"))
    ).json();
    expect(ranked1.vendors[0].id).toBe(f.vendor.id);
    expect(ranked1.vendors[0].boostStatus).toBe("boosted");

    // Simulate expired boost -> v2 (created later) ranks ahead of expired vendor
    await testDb.db
      .update(vendors)
      .set({ boostExpiresAt: new Date(Date.now() - 3600 * 1000) })
      .where(eq(vendors.id, f.vendor.id));

    const ranked2 = await (
      await listVendorsRoute(new NextRequest("http://localhost/api/vendors"))
    ).json();
    expect(ranked2.vendors[0].id).toBe(v2.id);

    // Admin global settlement settings update sanity check
    const settingsUpdate = await updateSettlementSettingsRoute(
      new NextRequest("http://localhost/api/admin/settlement-settings", {
        method: "PUT",
        headers: authHeaders(f.adminToken),
        body: JSON.stringify({ defaultCommissionValue: 8 }),
      })
    );
    expect(settingsUpdate.status).toBe(200);
    const getSet = await getSettlementSettingsRoute(
      new NextRequest("http://localhost/api/admin/settlement-settings", {
        headers: authHeaders(f.adminToken, false),
      })
    );
    const getSetJson = await getSet.json();
    expect(getSetJson.settings.defaultCommissionValue).toBe(8);
    expect(auditLogs).toBeDefined();
    expect(subscriptions).toBeDefined();
    expect(venues).toBeDefined();
  });
});
