import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { setupTestDatabase } from "../helpers/db";
import { createAccount } from "../../lib/services/account-service";
import { createVenue } from "../../lib/services/venue-service";
import { createSession, SESSION_COOKIE_NAME } from "../../lib/auth/session";
import { POST as applyVendorRoute } from "../../app/api/vendors/apply/route";
import { GET as listVendorsRoute } from "../../app/api/vendors/route";
import { GET as getVendorRoute, PATCH as patchVendorRoute } from "../../app/api/vendors/[id]/route";
import {
  GET as listVendorInquiriesRoute,
  POST as createVendorInquiryRoute,
} from "../../app/api/vendor-inquiries/route";
import {
  GET as getVendorInquiryRoute,
  PATCH as patchVendorInquiryRoute,
} from "../../app/api/vendor-inquiries/[id]/route";
import { GET as getSavedRoute, POST as postSavedRoute } from "../../app/api/saved/route";
import { GET as getNotificationsRoute } from "../../app/api/notifications/route";
import { POST as markNotificationsReadRoute } from "../../app/api/notifications/read/route";
import { GET as getMeRoute, PATCH as patchMeRoute } from "../../app/api/auth/me/route";
import { POST as postContactRoute } from "../../app/api/contact/route";

function makeReq(url: string, method: string, sessionToken?: string, body?: unknown): NextRequest {
  const headers = new Headers();
  if (sessionToken) {
    headers.set("cookie", `${SESSION_COOKIE_NAME}=${sessionToken}`);
  }
  if (body !== undefined) {
    headers.set("content-type", "application/json");
  }
  return new NextRequest(new URL(url, "http://localhost:3000"), {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe("Real Data Endpoints (Vendor Apply, Inquiries, Saved, Notifications, Profile & Contact)", () => {
  let adminToken: string;
  let customerId: string;
  let customerToken: string;
  let applicantId: string;
  let applicantToken: string;
  let venueId: string;

  beforeEach(async () => {
    await setupTestDatabase();

    const admin = await createAccount({
      phone: "+251911000000",
      name: "Admin User",
      role: "super_admin",
    });
    adminToken = (await createSession(admin.id)).sessionToken;

    const customer = await createAccount({
      phone: "+251911220001",
      name: "Customer User",
      role: "user",
    });
    customerId = customer.id;
    customerToken = (await createSession(customerId)).sessionToken;

    const applicant = await createAccount({
      phone: "+251911220002",
      name: "Vendor Applicant",
      role: "user",
    });
    applicantId = applicant.id;
    applicantToken = (await createSession(applicantId)).sessionToken;

    const manager = await createAccount({
      phone: "+251911220003",
      name: "Venue Manager",
      role: "venue_manager",
    });
    const venue = await createVenue({
      managerId: manager.id,
      name: "Addis Palace Hall",
      area: "Bole",
      type: "Hotel ballroom",
    });
    venueId = venue.id;
  });

  it("handles vendor application, admin approval, and vendor inquiries end-to-end", async () => {
    // 1. User applies to become a vendor -> role becomes vendor, vendor starts pending
    const applyRes = await applyVendorRoute(
      makeReq("http://localhost:3000/api/vendors/apply", "POST", applicantToken, {
        name: "Blue Nile Photography",
        category: "Photography",
        description: "Wedding and corporate photography in Addis Ababa",
        area: "Bole",
        phone: "0911220002",
        email: "hello@bluenile.et",
        startingPriceEtb: 40000,
        services: ["Full Day Shoot", "Drone Coverage"],
      })
    );
    expect(applyRes.status).toBe(201);
    const applyBody = await applyRes.json();
    const vendorId = applyBody.vendor.id as string;
    expect(applyBody.vendor.status).toBe("pending");
    expect(applyBody.vendor.applicationStatus).toBe("pending");

    // 2. Role in /api/auth/me is now 'vendor'
    const meRes = await getMeRoute(makeReq("http://localhost:3000/api/auth/me", "GET", applicantToken));
    expect(meRes.status).toBe(200);
    expect((await meRes.json()).account.role).toBe("vendor");

    // 3. Pending vendor is hidden from public GET /api/vendors and public GET /api/vendors/[id]
    const pubListRes = await listVendorsRoute(makeReq("http://localhost:3000/api/vendors", "GET"));
    expect((await pubListRes.json()).vendors).toHaveLength(0);

    const pubDetailRes = await getVendorRoute(
      makeReq(`http://localhost:3000/api/vendors/${vendorId}`, "GET"),
      { params: Promise.resolve({ id: vendorId }) }
    );
    expect(pubDetailRes.status).toBe(404);

    // Owner CAN view their own pending vendor
    const ownerDetailRes = await getVendorRoute(
      makeReq(`http://localhost:3000/api/vendors/${vendorId}`, "GET", applicantToken),
      { params: Promise.resolve({ id: vendorId }) }
    );
    expect(ownerDetailRes.status).toBe(200);

    // 4. Admin lists all with ?includeAll=true and approves
    const adminListRes = await listVendorsRoute(
      makeReq("http://localhost:3000/api/vendors?includeAll=true", "GET", adminToken)
    );
    expect((await adminListRes.json()).vendors).toHaveLength(1);

    const approveRes = await patchVendorRoute(
      makeReq(`http://localhost:3000/api/vendors/${vendorId}`, "PATCH", adminToken, {
        applicationStatus: "approved",
        status: "active",
      }),
      { params: Promise.resolve({ id: vendorId }) }
    );
    expect(approveRes.status).toBe(200);

    // 5. Public directory now lists the approved vendor
    const pubListAfter = await listVendorsRoute(makeReq("http://localhost:3000/api/vendors", "GET"));
    expect((await pubListAfter.json()).vendors).toHaveLength(1);

    // 6. Customer sends a vendor inquiry -> vendor sees it -> vendor responds -> customer receives notification
    const createInqRes = await createVendorInquiryRoute(
      makeReq("http://localhost:3000/api/vendor-inquiries", "POST", customerToken, {
        vendorId,
        eventDate: "2026-12-20",
        detail: "Looking for full-day wedding photography package.",
      })
    );
    expect(createInqRes.status).toBe(201);
    const createdInq = (await createInqRes.json()).inquiry;
    expect(createdInq.status).toBe("new");

    const vendorListRes = await listVendorInquiriesRoute(
      makeReq("http://localhost:3000/api/vendor-inquiries", "GET", applicantToken)
    );
    expect((await vendorListRes.json()).inquiries).toHaveLength(1);

    const respondRes = await patchVendorInquiryRoute(
      makeReq(`http://localhost:3000/api/vendor-inquiries/${createdInq.id}`, "PATCH", applicantToken, {
        status: "confirmed",
        response: "We are available on Dec 20 and have reserved the date for a consultation.",
      }),
      { params: Promise.resolve({ id: createdInq.id }) }
    );
    expect(respondRes.status).toBe(200);
    const updatedInq = (await respondRes.json()).inquiry;
    expect(updatedInq.status).toBe("confirmed");

    const custGetRes = await getVendorInquiryRoute(
      makeReq(`http://localhost:3000/api/vendor-inquiries/${createdInq.id}`, "GET", customerToken),
      { params: Promise.resolve({ id: createdInq.id }) }
    );
    expect(custGetRes.status).toBe(200);

    // Notifications created for customer
    const notifRes = await getNotificationsRoute(
      makeReq("http://localhost:3000/api/notifications", "GET", customerToken)
    );
    const notifData = await notifRes.json();
    expect(notifData.unread).toBeGreaterThanOrEqual(1);

    const readRes = await markNotificationsReadRoute(
      makeReq("http://localhost:3000/api/notifications/read", "POST", customerToken, {})
    );
    expect((await readRes.json()).unread).toBe(0);
  });

  it("persists saved venues/vendors, account email/preferences, and contact messages", async () => {
    const saveVenueRes = await postSavedRoute(
      makeReq("http://localhost:3000/api/saved", "POST", customerToken, {
        type: "venue",
        id: venueId,
        saved: true,
      })
    );
    expect(saveVenueRes.status).toBe(200);
    const savedBody = await saveVenueRes.json();
    expect(savedBody.venues).toContain(venueId);

    const getSavedRes = await getSavedRoute(makeReq("http://localhost:3000/api/saved", "GET", customerToken));
    expect((await getSavedRes.json()).venueItems).toHaveLength(1);

    const unsaveRes = await postSavedRoute(
      makeReq("http://localhost:3000/api/saved", "POST", customerToken, {
        type: "venue",
        id: venueId,
        saved: false,
      })
    );
    expect((await unsaveRes.json()).venues).toHaveLength(0);

    const patchRes = await patchMeRoute(
      makeReq("http://localhost:3000/api/auth/me", "PATCH", customerToken, {
        name: "Updated Customer",
        email: "customer@example.com",
        notificationPreferences: { booking: true, inquiry: false },
      })
    );
    expect(patchRes.status).toBe(200);
    const updatedMe = (await patchRes.json()).account;
    expect(updatedMe.name).toBe("Updated Customer");
    expect(updatedMe.email).toBe("customer@example.com");
    expect(updatedMe.notificationPreferences.inquiry).toBe(false);

    const contactRes = await postContactRoute(
      makeReq("http://localhost:3000/api/contact", "POST", undefined, {
        name: "Guest Planner",
        email: "guest@example.com",
        message: "Do you support corporate gala bookings?",
      })
    );
    expect(contactRes.status).toBe(201);
  });
});
