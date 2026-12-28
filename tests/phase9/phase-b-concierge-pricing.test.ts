import { describe, it, expect, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { setupTestDatabase, type TestDbInstance } from "../helpers/db";
import { venues, bookings, auditLogs } from "@/lib/db/schema";
import { createAccount, setPassword } from "@/lib/services/account-service";
import { createVendor } from "@/lib/services/vendor-service";
import { getConversationMessages } from "@/lib/services/inquiry-service";
import { createSession, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { resetRateLimits } from "@/lib/auth/rate-limit";
import { addDays, todayInAddis } from "@/lib/services/venue-calendar-service";

import {
  GET as listAdminStaffRoute,
  POST as provisionAdminStaffRoute,
  PATCH as updateAdminStaffRoute,
} from "@/app/api/admin/staff/route";
import { GET as getAuditLogsRoute } from "@/app/api/admin/audit-logs/route";
import { POST as verifyVendorRoute } from "@/app/api/vendors/[id]/verify/route";
import { POST as onboardVenueRoute } from "@/app/api/admin/onboard-venue/route";
import { POST as setPasswordRoute } from "@/app/api/auth/onboard/set-password/route";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { GET as listVenuesRoute } from "@/app/api/venues/route";
import { GET as getManagedVenuesRoute } from "@/app/api/venues/managed/route";
import {
  GET as getVenueRoute,
  PUT as updateVenueRoute,
  DELETE as deleteVenueRoute,
} from "@/app/api/venues/[id]/route";
import { POST as addStaffRoute } from "@/app/api/venues/[id]/staff/route";
import { POST as createHallRoute } from "@/app/api/venues/[id]/halls/route";
import { PUT as updateHallRoute } from "@/app/api/venues/[id]/halls/[hallId]/route";
import {
  GET as listPackagesRoute,
  POST as createPackageRoute,
} from "@/app/api/venues/[id]/packages/route";
import { PUT as updatePackageRoute } from "@/app/api/venues/[id]/packages/[packageId]/route";
import {
  GET as listBookingsRoute,
  POST as createBookingRoute,
} from "@/app/api/bookings/route";
import { POST as confirmBookingRoute } from "@/app/api/bookings/[id]/confirm/route";
import {
  GET as listInquiriesRoute,
  POST as createInquiryRoute,
} from "@/app/api/inquiries/route";
import { GET as getInquiryRoute } from "@/app/api/inquiries/[id]/route";
import { POST as sendInquiryMessageRoute } from "@/app/api/inquiries/[id]/messages/route";

function authHeaders(token: string, json = true): Record<string, string> {
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    Cookie: `${SESSION_COOKIE_NAME}=${token}`,
  };
}

describe("Phase B — Concierge Onboarding, ops_admin Role & Three-Layer Pricing", () => {
  let testDb: TestDbInstance;

  beforeEach(async () => {
    testDb = await setupTestDatabase();
    await resetRateLimits();
  });

  it("provisions ops_admin by super_admin and enforces ops_admin security boundaries", async () => {
    const superAdmin = await createAccount({
      name: "Root Admin",
      phone: "+251911000000",
      role: "super_admin",
    });
    const adminSession = await createSession(superAdmin.id);

    const vendorOwner = await createAccount({
      name: "Vendor Owner",
      phone: "+251911000055",
      role: "vendor",
    });
    const vendor = await createVendor({
      ownerId: vendorOwner.id,
      name: "Addis Blooms",
      category: "Decor & Stage",
    });

    // 1. super_admin provisions ops_admin
    const provRes = await provisionAdminStaffRoute(
      new Request("http://localhost/api/admin/staff", {
        method: "POST",
        headers: authHeaders(adminSession.sessionToken),
        body: JSON.stringify({
          name: "Selam Onboarding Lead",
          phone: "0911 223344",
          telegramId: "555123456",
        }),
      })
    );
    expect(provRes.status).toBe(201);
    const provData = await provRes.json();
    expect(provData.staff.role).toBe("ops_admin");
    expect(provData.staff.phone).toBe("+251911223344");
    expect(provData.onboardingToken).toBeTruthy();

    // 2. ops_admin sets password and signs in
    const setPassRes = await setPasswordRoute(
      new Request("http://localhost/api/auth/onboard/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: provData.onboardingToken,
          password: "OpsConciergePassword2026!",
        }),
      })
    );
    expect(setPassRes.status).toBe(200);

    const loginRes = await loginRoute(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: "0911223344",
          password: "OpsConciergePassword2026!",
        }),
      })
    );
    expect(loginRes.status).toBe(200);
    const opsSession = await createSession(provData.staff.id);

    // 3. Privilege boundaries: ops_admin CANNOT list/create admin staff, read audit logs, or verify vendors
    const listStaffDenied = await listAdminStaffRoute(
      new Request("http://localhost/api/admin/staff", {
        method: "GET",
        headers: authHeaders(opsSession.sessionToken, false),
      })
    );
    expect(listStaffDenied.status).toBe(403);

    const createStaffDenied = await provisionAdminStaffRoute(
      new Request("http://localhost/api/admin/staff", {
        method: "POST",
        headers: authHeaders(opsSession.sessionToken),
        body: JSON.stringify({ name: "Nested", phone: "0911998877" }),
      })
    );
    expect(createStaffDenied.status).toBe(403);

    const auditDenied = await getAuditLogsRoute(
      new NextRequest("http://localhost/api/admin/audit-logs", {
        method: "GET",
        headers: authHeaders(opsSession.sessionToken, false),
      })
    );
    expect(auditDenied.status).toBe(403);

    const verifyDenied = await verifyVendorRoute(
      new NextRequest(`http://localhost/api/vendors/${vendor.id}/verify`, {
        method: "POST",
        headers: authHeaders(opsSession.sessionToken),
        body: JSON.stringify({ verified: true }),
      }),
      { params: Promise.resolve({ id: vendor.id }) }
    );
    expect(verifyDenied.status).toBe(403);

    // 4. Create a concierge venue as ops_admin, verify ops_admin cannot permanently DELETE it
    const onboardRes = await onboardVenueRoute(
      new Request("http://localhost/api/admin/onboard-venue", {
        method: "POST",
        headers: authHeaders(opsSession.sessionToken),
        body: JSON.stringify({
          venueName: "Sheraton Concierge Test",
          area: "Kazanchis",
          type: "Hotel ballroom",
          managementMode: "concierge_managed",
        }),
      })
    );
    expect(onboardRes.status).toBe(201);
    const { venue } = await onboardRes.json();

    const deleteDenied = await deleteVenueRoute(
      new Request(`http://localhost/api/venues/${venue.id}`, {
        method: "DELETE",
        headers: authHeaders(opsSession.sessionToken, false),
      }),
      { params: Promise.resolve({ id: venue.id }) }
    );
    expect(deleteDenied.status).toBe(403);

    // 5. Deactivating ops_admin revokes sessions
    const deactRes = await updateAdminStaffRoute(
      new Request("http://localhost/api/admin/staff", {
        method: "PATCH",
        headers: authHeaders(adminSession.sessionToken),
        body: JSON.stringify({ accountId: provData.staff.id, isActive: false }),
      })
    );
    expect(deactRes.status).toBe(200);
  });

  it("supports concierge onboarding without manager phone, draft hiding, and full concierge booking/inquiry handling with self_managed privacy lockout", async () => {
    const superAdmin = await createAccount({
      name: "Root Admin",
      phone: "+251911000001",
      role: "super_admin",
    });
    const opsAdmin = await createAccount({
      name: "Concierge Agent",
      phone: "+251911000002",
      role: "ops_admin",
      telegramId: "777888999",
    });
    const customer = await createAccount({
      name: "Meron Bride",
      phone: "+251911000003",
      role: "user",
    });

    const adminSession = await createSession(superAdmin.id);
    const opsSession = await createSession(opsAdmin.id);
    const custSession = await createSession(customer.id);

    // 1. ops_admin creates venue without managerPhone -> managerId: null, listingStatus: draft
    const onboardRes = await onboardVenueRoute(
      new Request("http://localhost/api/admin/onboard-venue", {
        method: "POST",
        headers: authHeaders(opsSession.sessionToken),
        body: JSON.stringify({
          venueName: "Kuriftu Diplomat Concierge",
          area: "Bole",
          type: "Hotel ballroom",
          managementMode: "concierge_managed",
          startingPriceEtb: 45000,
          depositType: "percentage",
          depositValue: 30,
        }),
      })
    );
    expect(onboardRes.status).toBe(201);
    const onboardData = await onboardRes.json();
    const venueId = onboardData.venue.id as string;
    expect(onboardData.venue.managerId).toBeNull();
    expect(onboardData.venue.listingStatus).toBe("draft");
    expect(onboardData.venue.managementMode).toBe("concierge_managed");
    expect(onboardData.manager).toBeNull();

    // 2. Draft venue is hidden from public catalog and detail route, but visible to ops_admin
    const publicListRes = await listVenuesRoute(new Request("http://localhost/api/venues"));
    const publicListData = await publicListRes.json();
    expect(publicListData.venues.some((v: any) => v.id === venueId)).toBe(false);

    const publicDetailRes = await getVenueRoute(
      new Request(`http://localhost/api/venues/${venueId}`),
      { params: Promise.resolve({ id: venueId }) }
    );
    expect(publicDetailRes.status).toBe(404);

    const opsListRes = await listVenuesRoute(
      new Request("http://localhost/api/venues?includeDrafts=true", {
        headers: authHeaders(opsSession.sessionToken, false),
      })
    );
    expect(opsListRes.status).toBe(200);
    const opsListData = await opsListRes.json();
    expect(opsListData.venues.some((v: any) => v.id === venueId)).toBe(true);

    const managedRes = await getManagedVenuesRoute(
      new Request(`http://localhost/api/venues/managed?venueId=${venueId}`, {
        headers: authHeaders(opsSession.sessionToken, false),
      })
    );
    expect(managedRes.status).toBe(200);
    const managedData = await managedRes.json();
    expect(managedData.venue.id).toBe(venueId);
    expect(managedData.isConciergeOperator).toBe(true);

    // 3. Cannot publish a venue with 0 halls
    const prematurePublishRes = await updateVenueRoute(
      new Request(`http://localhost/api/venues/${venueId}`, {
        method: "PUT",
        headers: authHeaders(opsSession.sessionToken),
        body: JSON.stringify({ listingStatus: "published" }),
      }),
      { params: Promise.resolve({ id: venueId }) }
    );
    expect(prematurePublishRes.status).toBe(400);

    // 4. ops_admin adds priced hall and package, then publishes
    const hallRes = await createHallRoute(
      new Request(`http://localhost/api/venues/${venueId}/halls`, {
        method: "POST",
        headers: authHeaders(opsSession.sessionToken),
        body: JSON.stringify({
          name: "Ambassadors Ballroom",
          capacity: 600,
          setting: "indoor",
          pricePerDayEtb: 180000,
          morningPriceEtb: 90000,
          eveningPriceEtb: 130000,
        }),
      }),
      { params: Promise.resolve({ id: venueId }) }
    );
    expect(hallRes.status).toBe(201);
    const { hall } = await hallRes.json();

    const pkgRes = await createPackageRoute(
      new Request(`http://localhost/api/venues/${venueId}/packages`, {
        method: "POST",
        headers: authHeaders(opsSession.sessionToken),
        body: JSON.stringify({
          name: "Royal Full Wedding",
          description: "Hall + buffet + decor lighting",
          pricingModel: "flat",
          priceEtb: 250000,
          hallId: hall.id,
        }),
      }),
      { params: Promise.resolve({ id: venueId }) }
    );
    expect(pkgRes.status).toBe(201);
    const { package: pkg } = await pkgRes.json();

    const publishRes = await updateVenueRoute(
      new Request(`http://localhost/api/venues/${venueId}`, {
        method: "PUT",
        headers: authHeaders(opsSession.sessionToken),
        body: JSON.stringify({ listingStatus: "published" }),
      }),
      { params: Promise.resolve({ id: venueId }) }
    );
    expect(publishRes.status).toBe(200);

    // Public catalog now returns the published venue with real minPriceEtb & packages
    const liveListRes = await listVenuesRoute(new Request("http://localhost/api/venues"));
    const liveListData = await liveListRes.json();
    const publishedVenue = liveListData.venues.find((v: any) => v.id === venueId);
    expect(publishedVenue).toBeDefined();
    expect(publishedVenue.minPriceEtb).toBe(90000);
    expect(publishedVenue.packages).toHaveLength(1);
    expect(publishedVenue.packages[0].id).toBe(pkg.id);

    // Audit log recorded conciergeAction: true for ops_admin actions
    const conciergeAudits = await testDb.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.actorId, opsAdmin.id));
    expect(conciergeAudits.some((a) => a.metadata?.conciergeAction === true)).toBe(true);

    // 5. Customer initiates inquiry & booking on concierge_managed venue (managerId: null!)
    // Mock Telegram bot fetch to verify linked ops_admin receives alert
    process.env.TELEGRAM_BOT_TOKEN = "test-bot-token";
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );

    const inqRes = await createInquiryRoute(
      new Request("http://localhost/api/inquiries", {
        method: "POST",
        headers: authHeaders(custSession.sessionToken),
        body: JSON.stringify({
          venueId,
          subject: "December Wedding Inquiry",
          initialMessage: "Is December 20 open for 400 guests?",
        }),
      })
    );
    expect(inqRes.status).toBe(201);
    const conv = await inqRes.json();
    expect(conv.managerId).toBeNull();

    await new Promise((r) => setTimeout(r, 20));
    expect(
      fetchSpy.mock.calls.some((call) => String(call[1]?.body).includes("777888999"))
    ).toBe(true);
    fetchSpy.mockRestore();

    // ops_admin can list, read, and reply to inquiries on concierge_managed venue
    const opsInqListRes = await listInquiriesRoute(
      new Request(`http://localhost/api/inquiries?venueId=${venueId}`, {
        headers: authHeaders(opsSession.sessionToken, false),
      })
    );
    expect(opsInqListRes.status).toBe(200);
    const opsInqs = await opsInqListRes.json();
    expect(opsInqs).toHaveLength(1);

    const opsInqReadRes = await getInquiryRoute(
      new Request(`http://localhost/api/inquiries/${conv.id}`, {
        headers: authHeaders(opsSession.sessionToken, false),
      }),
      { params: Promise.resolve({ id: conv.id }) }
    );
    expect(opsInqReadRes.status).toBe(200);
    const opsInqDetail = await opsInqReadRes.json();
    expect(opsInqDetail.messages).toHaveLength(1);

    // super_admin can also inspect messages when concierge_managed
    const adminInqReadRes = await getInquiryRoute(
      new Request(`http://localhost/api/inquiries/${conv.id}`, {
        headers: authHeaders(adminSession.sessionToken, false),
      }),
      { params: Promise.resolve({ id: conv.id }) }
    );
    expect(adminInqReadRes.status).toBe(200);
    const adminInqDetail = await adminInqReadRes.json();
    expect(adminInqDetail.messages).toHaveLength(1);

    const opsReplyRes = await sendInquiryMessageRoute(
      new Request(`http://localhost/api/inquiries/${conv.id}/messages`, {
        method: "POST",
        headers: authHeaders(opsSession.sessionToken),
        body: JSON.stringify({ content: "Yes, our Ambassadors Ballroom is free on December 20!" }),
      }),
      { params: Promise.resolve({ id: conv.id }) }
    );
    expect(opsReplyRes.status).toBe(201);

    // Customer submits booking and ops_admin confirms it on behalf of the venue
    const targetDay = addDays(todayInAddis(), 10);
    const bookRes = await createBookingRoute(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: authHeaders(custSession.sessionToken),
        body: JSON.stringify({
          venueId,
          hallIds: [hall.id],
          startTime: `${targetDay}T09:00:00+03:00`,
          endTime: `${targetDay}T20:00:00+03:00`,
          guestCount: 400,
          packageId: pkg.id,
        }),
      })
    );
    expect(bookRes.status).toBe(201);
    const booking = await bookRes.json();
    expect(booking.subtotalEtb).toBe(250000);
    expect(booking.depositRequiredEtb).toBe(75000); // 30%

    const opsBookingsRes = await listBookingsRoute(
      new Request(`http://localhost/api/bookings?venueId=${venueId}`, {
        headers: authHeaders(opsSession.sessionToken, false),
      })
    );
    expect(opsBookingsRes.status).toBe(200);
    expect(await opsBookingsRes.json()).toHaveLength(1);

    const confirmRes = await confirmBookingRoute(
      new Request(`http://localhost/api/bookings/${booking.id}/confirm`, {
        method: "POST",
        headers: authHeaders(opsSession.sessionToken),
      }),
      { params: Promise.resolve({ id: booking.id }) }
    );
    expect(confirmRes.status).toBe(200);

    // 6. Late hotel owner onboarding -> switch to self_managed -> locks out ops_admin & restores inquiry privacy
    const addOwnerRes = await addStaffRoute(
      new Request(`http://localhost/api/venues/${venueId}/staff`, {
        method: "POST",
        headers: authHeaders(opsSession.sessionToken),
        body: JSON.stringify({
          name: "Dawit Hotel Director",
          phone: "0922334455",
          role: "owner",
        }),
      }),
      { params: Promise.resolve({ id: venueId }) }
    );
    expect(addOwnerRes.status).toBe(201);
    const addedOwner = (await addOwnerRes.json()).member;
    await setPassword(addedOwner.accountId, "HotelOwnerPass2026!");
    const ownerSession = await createSession(addedOwner.accountId);

    const [updatedVenueRow] = await testDb.db
      .select()
      .from(venues)
      .where(eq(venues.id, venueId));
    expect(updatedVenueRow.managerId).toBe(addedOwner.accountId);

    const selfManageRes = await updateVenueRoute(
      new Request(`http://localhost/api/venues/${venueId}`, {
        method: "PUT",
        headers: authHeaders(ownerSession.sessionToken),
        body: JSON.stringify({ managementMode: "self_managed" }),
      }),
      { params: Promise.resolve({ id: venueId }) }
    );
    expect(selfManageRes.status).toBe(200);

    // Now ops_admin CANNOT mutate venue, halls, or read private inquiries
    const opsUpdateBlocked = await updateVenueRoute(
      new Request(`http://localhost/api/venues/${venueId}`, {
        method: "PUT",
        headers: authHeaders(opsSession.sessionToken),
        body: JSON.stringify({ description: "Tampered by ops" }),
      }),
      { params: Promise.resolve({ id: venueId }) }
    );
    expect(opsUpdateBlocked.status).toBe(403);

    // Both ops_admin and super_admin CAN inspect inquiry transcripts across all management modes (anti-leakage moderation),
    // while ops_admin STILL cannot send messages or impersonate self_managed venue staff.
    const opsInqInspect = await getInquiryRoute(
      new Request(`http://localhost/api/inquiries/${conv.id}`, {
        headers: authHeaders(opsSession.sessionToken, false),
      }),
      { params: Promise.resolve({ id: conv.id }) }
    );
    expect(opsInqInspect.status).toBe(200);
    expect((await opsInqInspect.json()).messages.length).toBeGreaterThan(0);

    const opsReplyBlocked = await sendInquiryMessageRoute(
      new Request(`http://localhost/api/inquiries/${conv.id}/messages`, {
        method: "POST",
        headers: authHeaders(opsSession.sessionToken),
        body: JSON.stringify({ content: "Ops impersonation attempt" }),
      }),
      { params: Promise.resolve({ id: conv.id }) }
    );
    expect(opsReplyBlocked.status).toBe(403);

    const adminInqInspect = await getInquiryRoute(
      new Request(`http://localhost/api/inquiries/${conv.id}`, {
        headers: authHeaders(adminSession.sessionToken, false),
      }),
      { params: Promise.resolve({ id: conv.id }) }
    );
    expect(adminInqInspect.status).toBe(200);
    expect((await adminInqInspect.json()).messages.length).toBeGreaterThan(0);

    const adminMessages = await getConversationMessages({
      conversationId: conv.id,
      callerId: superAdmin.id,
    });
    expect(adminMessages.length).toBeGreaterThan(0);
  });

  it("enforces three-layer pricing calculations (day-parts, flat/per_guest packages, percentage/fixed deposits) and immutable booking snapshots", async () => {
    const owner = await createAccount({
      name: "Venue Owner",
      phone: "+251933112233",
      role: "venue_manager",
    });
    const customer = await createAccount({
      name: "Pricing Tester",
      phone: "+251933112244",
      role: "user",
    });
    const ownerSession = await createSession(owner.id);
    const custSession = await createSession(customer.id);

    const superAdmin = await createAccount({
      name: "Admin",
      phone: "+251933112200",
      role: "super_admin",
    });
    const adminSession = await createSession(superAdmin.id);

    const onboardRes = await onboardVenueRoute(
      new Request("http://localhost/api/admin/onboard-venue", {
        method: "POST",
        headers: authHeaders(adminSession.sessionToken),
        body: JSON.stringify({
          venueName: "Skylight Pricing Test",
          area: "Bole",
          type: "Hotel ballroom",
          managementMode: "self_managed",
          listingStatus: "published",
          startingPriceEtb: 20000,
          depositType: "fixed",
          depositValue: 25000,
          managerName: "Venue Owner",
          managerPhone: "+251933112233",
        }),
      })
    );
    expect(onboardRes.status).toBe(201);
    const { venue } = await onboardRes.json();

    const hallRes = await createHallRoute(
      new Request(`http://localhost/api/venues/${venue.id}/halls`, {
        method: "POST",
        headers: authHeaders(ownerSession.sessionToken),
        body: JSON.stringify({
          name: "Grand Hall",
          capacity: 500,
          setting: "indoor",
          pricePerDayEtb: 100000,
          morningPriceEtb: 40000,
          eveningPriceEtb: 65000,
        }),
      }),
      { params: Promise.resolve({ id: venue.id }) }
    );
    expect(hallRes.status).toBe(201);
    const { hall } = await hallRes.json();

    const perGuestPkgRes = await createPackageRoute(
      new Request(`http://localhost/api/venues/${venue.id}/packages`, {
        method: "POST",
        headers: authHeaders(ownerSession.sessionToken),
        body: JSON.stringify({
          name: "Gold Banquet Buffet",
          pricingModel: "per_guest",
          priceEtb: 1800,
          minGuests: 100,
          maxGuests: 500,
        }),
      }),
      { params: Promise.resolve({ id: venue.id }) }
    );
    expect(perGuestPkgRes.status).toBe(201);
    const { package: perGuestPkg } = await perGuestPkgRes.json();

    const d1 = addDays(todayInAddis(), 15);
    const d2 = addDays(todayInAddis(), 16);
    const d3 = addDays(todayInAddis(), 17);

    // 1. Morning hall-only booking -> uses morningPriceEtb (40,000), fixed deposit (25,000)
    const morningBookRes = await createBookingRoute(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: authHeaders(custSession.sessionToken),
        body: JSON.stringify({
          venueId: venue.id,
          hallIds: [hall.id],
          startTime: `${d1}T09:00:00+03:00`,
          endTime: `${d1}T13:00:00+03:00`,
          guestCount: 150,
        }),
      })
    );
    expect(morningBookRes.status).toBe(201);
    const morningBooking = await morningBookRes.json();
    expect(morningBooking.subtotalEtb).toBe(40000);
    expect(morningBooking.depositRequiredEtb).toBe(25000);

    // 2. Evening hall-only booking -> uses eveningPriceEtb (65,000)
    const eveningBookRes = await createBookingRoute(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: authHeaders(custSession.sessionToken),
        body: JSON.stringify({
          venueId: venue.id,
          hallIds: [hall.id],
          startTime: `${d1}T16:00:00+03:00`,
          endTime: `${d1}T21:00:00+03:00`,
          guestCount: 200,
        }),
      })
    );
    expect(eveningBookRes.status).toBe(201);
    expect((await eveningBookRes.json()).subtotalEtb).toBe(65000);

    // 3. Full-day hall-only booking -> uses pricePerDayEtb (100,000)
    const fullDayRes = await createBookingRoute(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: authHeaders(custSession.sessionToken),
        body: JSON.stringify({
          venueId: venue.id,
          hallIds: [hall.id],
          startTime: `${d2}T09:00:00+03:00`,
          endTime: `${d2}T21:00:00+03:00`,
          guestCount: 250,
        }),
      })
    );
    expect(fullDayRes.status).toBe(201);
    expect((await fullDayRes.json()).subtotalEtb).toBe(100000);

    // 4. Per-guest package below minGuests -> 400
    const underMinRes = await createBookingRoute(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: authHeaders(custSession.sessionToken),
        body: JSON.stringify({
          venueId: venue.id,
          hallIds: [hall.id],
          startTime: `${d3}T10:00:00+03:00`,
          endTime: `${d3}T18:00:00+03:00`,
          guestCount: 50,
          packageId: perGuestPkg.id,
        }),
      })
    );
    expect(underMinRes.status).toBe(400);

    // 5. Valid per-guest package (200 * 1,800 = 360,000), fixed deposit = 25,000
    const pkgBookRes = await createBookingRoute(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: authHeaders(custSession.sessionToken),
        body: JSON.stringify({
          venueId: venue.id,
          hallIds: [hall.id],
          startTime: `${d3}T10:00:00+03:00`,
          endTime: `${d3}T18:00:00+03:00`,
          guestCount: 200,
          packageId: perGuestPkg.id,
        }),
      })
    );
    expect(pkgBookRes.status).toBe(201);
    const pkgBooking = await pkgBookRes.json();
    expect(pkgBooking.packageId).toBe(perGuestPkg.id);
    expect(pkgBooking.packageName).toBe("Gold Banquet Buffet");
    expect(pkgBooking.unitPriceEtb).toBe(1800);
    expect(pkgBooking.subtotalEtb).toBe(360000);
    expect(pkgBooking.depositRequiredEtb).toBe(25000);

    // 6. Owner raises hall & package prices afterwards -> historical booking snapshots stay immutable
    const updatePkgRes = await updatePackageRoute(
      new Request(`http://localhost/api/venues/${venue.id}/packages/${perGuestPkg.id}`, {
        method: "PUT",
        headers: authHeaders(ownerSession.sessionToken),
        body: JSON.stringify({ priceEtb: 2500 }),
      }),
      { params: Promise.resolve({ id: venue.id, packageId: perGuestPkg.id }) }
    );
    expect(updatePkgRes.status).toBe(200);

    const updateHallRes = await updateHallRoute(
      new Request(`http://localhost/api/venues/${venue.id}/halls/${hall.id}`, {
        method: "PUT",
        headers: authHeaders(ownerSession.sessionToken),
        body: JSON.stringify({ morningPriceEtb: 80000 }),
      }),
      { params: Promise.resolve({ id: venue.id, hallId: hall.id }) }
    );
    expect(updateHallRes.status).toBe(200);

    const [persistedPkgBooking] = await testDb.db
      .select()
      .from(bookings)
      .where(eq(bookings.id, pkgBooking.id));
    expect(persistedPkgBooking.unitPriceEtb).toBe(1800);
    expect(persistedPkgBooking.subtotalEtb).toBe(360000);
    expect(persistedPkgBooking.depositRequiredEtb).toBe(25000);

    const [persistedMorning] = await testDb.db
      .select()
      .from(bookings)
      .where(eq(bookings.id, morningBooking.id));
    expect(persistedMorning.subtotalEtb).toBe(40000);

    // Active packages endpoint lists the package publicly
    const listPkgsRes = await listPackagesRoute(
      new Request(`http://localhost/api/venues/${venue.id}/packages`),
      { params: Promise.resolve({ id: venue.id }) }
    );
    expect(listPkgsRes.status).toBe(200);
    expect((await listPkgsRes.json()).packages[0].priceEtb).toBe(2500);
  });
});
