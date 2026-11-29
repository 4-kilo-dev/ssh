/**
 * Phase 9 — Role-Based KPI Endpoints & Security/Isolation Verification
 *
 * Tests:
 * 1. GET /api/admin/overview:
 *    - super_admin gets overview + superAdminMetrics + opsMetrics.
 *    - ops_admin gets overview + opsMetrics + superAdminMetrics: null.
 *    - Private inquiry message bodies never leak in admin overview responses.
 * 2. GET /api/venues/[id]/kpis:
 *    - Owner/manager gets canViewFinancials: true and financials populated.
 *    - Receptionist gets canViewFinancials: false and financials: null.
 *    - ops_admin is forbidden (403) on self_managed venues, allowed (200) on concierge_managed.
 * 3. GET /api/vendors/me/kpis:
 *    - Vendor owner receives deterministic directoryRank, visibility, and billing KPIs.
 * 4. GET /api/my-event/kpis:
 *    - Authenticated customer receives accurate countdown, budget, and planning metrics.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { setupTestDatabase } from "../helpers/db";
import { createAccount } from "../../lib/services/account-service";
import { createSession, SESSION_COOKIE_NAME } from "../../lib/auth/session";
import { createVenue } from "../../lib/services/venue-service";
import { createHall } from "../../lib/services/hall-service";
import { confirmBooking, createBooking } from "../../lib/services/booking-service";
import { addStaffMember } from "../../lib/services/venue-staff-service";
import { createConversation, sendMessage } from "../../lib/services/inquiry-service";
import { createVendor } from "../../lib/services/vendor-service";
import { GET as getAdminOverviewRoute } from "../../app/api/admin/overview/route";
import { GET as getVenueKpisRoute } from "../../app/api/venues/[id]/kpis/route";
import { GET as getVendorKpisRoute } from "../../app/api/vendors/me/kpis/route";
import { GET as getMyEventKpisRoute } from "../../app/api/my-event/kpis/route";

function createMockRequest(url: string, sessionToken?: string): NextRequest {
  const headers = new Headers();
  if (sessionToken) {
    headers.set("cookie", `${SESSION_COOKIE_NAME}=${sessionToken}`);
  }
  return new NextRequest(new URL(url, "http://localhost:3000"), {
    method: "GET",
    headers,
  });
}

describe("Phase 9 — Role-Based KPI Endpoints & Privacy/Access Guards", () => {
  let superAdminToken: string;
  let opsAdminId: string;
  let opsAdminToken: string;
  let managerId: string;
  let managerToken: string;
  let receptionistToken: string;
  let vendorOwnerId: string;
  let vendorOwnerToken: string;
  let customerId: string;
  let customerToken: string;

  let selfManagedVenueId: string;
  let conciergeVenueId: string;
  let selfHallId: string;

  beforeEach(async () => {
    await setupTestDatabase();

    const superAdmin = await createAccount({
      phone: "+251911000010",
      name: "Super Admin KPI",
      role: "super_admin",
    });
    superAdminToken = (await createSession(superAdmin.id)).sessionToken;

    const opsAdmin = await createAccount({
      phone: "+251911000011",
      name: "Ops Concierge KPI",
      role: "ops_admin",
    });
    opsAdminId = opsAdmin.id;
    opsAdminToken = (await createSession(opsAdmin.id)).sessionToken;

    const manager = await createAccount({
      phone: "+251911000012",
      name: "Venue Owner KPI",
      role: "venue_manager",
    });
    managerId = manager.id;
    managerToken = (await createSession(manager.id)).sessionToken;

    const vendorOwner = await createAccount({
      phone: "+251911000013",
      name: "Vendor Owner KPI",
      role: "vendor",
    });
    vendorOwnerId = vendorOwner.id;
    vendorOwnerToken = (await createSession(vendorOwner.id)).sessionToken;

    const customer = await createAccount({
      phone: "+251911000014",
      name: "Customer Planner KPI",
      role: "user",
    });
    customerId = customer.id;
    customerToken = (await createSession(customer.id)).sessionToken;

    const selfVenue = await createVenue({
      managerId,
      name: "Bole Royal Ballroom",
      area: "Bole",
      type: "Hotel ballroom",
      managementMode: "self_managed",
      listingStatus: "published",
      startingPriceEtb: 120000,
    });
    selfManagedVenueId = selfVenue.id;

    const hall = await createHall(managerId, {
      venueId: selfManagedVenueId,
      name: "Grand Sapphire Hall",
      capacity: 450,
      setting: "indoor",
    });
    selfHallId = hall.id;

    // Provision receptionist on self-managed venue
    const receptionist = await addStaffMember({
      venueId: selfManagedVenueId,
      phone: "+251911000015",
      name: "Front Desk Receptionist",
      role: "receptionist",
      title: "Reception Desk",
      callerId: managerId,
      callerRole: "venue_manager",
    });
    receptionistToken = (await createSession(receptionist.accountId)).sessionToken;

    // Also create a concierge_managed venue (created by second manager allowed via ops_admin)
    const conciergeManager = await createAccount({
      phone: "+251911000016",
      name: "Concierge Owner KPI",
      role: "venue_manager",
    });
    const conciergeVenue = await createVenue({
      managerId: conciergeManager.id,
      name: "Yeka Summit Garden",
      area: "Yeka",
      type: "Garden venue",
      managementMode: "concierge_managed",
      listingStatus: "published",
      startingPriceEtb: 80000,
    });
    conciergeVenueId = conciergeVenue.id;

    // Seed future booking + confirm it
    const start = new Date(Date.now() + 10 * 86_400_000);
    const end = new Date(start.getTime() + 4 * 3600 * 1000);
    const booking = await createBooking({
      venueId: selfManagedVenueId,
      customerId,
      hallIds: [selfHallId],
      startTime: start,
      endTime: end,
      guestCount: 220,
      notes: "Wedding reception",
    });
    await confirmBooking({
      bookingId: booking.id,
      callerId: managerId,
    });

    // Seed private inquiry message to test privacy invariant
    const convo = await createConversation({
      venueId: conciergeVenueId,
      customerId,
      subject: "Concierge catering setup",
      initialMessage: "PUBLIC_INITIAL_INQUIRY_SUBJECT",
    });
    await sendMessage({
      conversationId: convo.id,
      senderId: customerId,
      content: "PRIVATE_SECRET_MESSAGE_BODY_XYZ",
    });

    // Seed vendor profile
    await createVendor({
      ownerId: vendorOwnerId,
      name: "Addis Moments Studio",
      category: "Photography",
      area: "Bole",
      description: "Luxury wedding photography",
      priceRange: "45000 - 95000",
    });
  });

  it("returns superAdminMetrics + opsMetrics for super_admin, opsMetrics only for ops_admin, and excludes inquiry message bodies", async () => {
    const adminRes = await getAdminOverviewRoute(
      createMockRequest("http://localhost:3000/api/admin/overview", superAdminToken)
    );
    expect(adminRes.status).toBe(200);
    const adminBody = await adminRes.json();

    expect(adminBody.overview).toBeDefined();
    expect(adminBody.overview.venuesCount).toBe(2);
    expect(adminBody.overview.hallsCount).toBe(1);
    expect(adminBody.overview.bookingsCount).toBe(1);
    expect(adminBody.overview.bookingsByStatus.confirmed).toBe(1);

    expect(adminBody.superAdminMetrics).not.toBeNull();
    expect(adminBody.superAdminMetrics.gmvConfirmedEtb).toBeGreaterThanOrEqual(0);
    expect(adminBody.superAdminMetrics.revenueBySource).toBeDefined();
    expect(adminBody.superAdminMetrics.receivablesRisk).toBeDefined();
    expect(adminBody.superAdminMetrics.supplyHealth.vendorsCount).toBe(1);
    expect(adminBody.superAdminMetrics.funnel.confirmationRatePct).toBe(100);

    expect(adminBody.opsMetrics).toBeDefined();
    expect(adminBody.opsMetrics.conciergeReadiness.conciergeVenuesCount).toBe(1);
    expect(adminBody.opsMetrics.conciergeReadiness.unansweredConciergeInquiriesCount).toBe(1);

    // Privacy invariant check
    expect(JSON.stringify(adminBody)).not.toContain("PRIVATE_SECRET_MESSAGE_BODY_XYZ");

    // ops_admin check: gets opsMetrics, superAdminMetrics is null
    const opsRes = await getAdminOverviewRoute(
      createMockRequest("http://localhost:3000/api/admin/overview", opsAdminToken)
    );
    expect(opsRes.status).toBe(200);
    const opsBody = await opsRes.json();
    expect(opsBody.overview.venuesCount).toBe(2);
    expect(opsBody.superAdminMetrics).toBeNull();
    expect(opsBody.opsMetrics).toBeDefined();
    expect(JSON.stringify(opsBody)).not.toContain("PRIVATE_SECRET_MESSAGE_BODY_XYZ");
  });

  it("scopes GET /api/venues/[id]/kpis financials by staff role and enforces ops_admin self_managed lockout", async () => {
    // 1. Venue Owner -> canViewFinancials: true & financials populated
    const ownerRes = await getVenueKpisRoute(
      createMockRequest(`http://localhost:3000/api/venues/${selfManagedVenueId}/kpis`, managerToken),
      { params: Promise.resolve({ id: selfManagedVenueId }) }
    );
    expect(ownerRes.status).toBe(200);
    const ownerBody = await ownerRes.json();
    expect(ownerBody.kpis.canViewFinancials).toBe(true);
    expect(ownerBody.kpis.financials).not.toBeNull();
    expect(ownerBody.kpis.capacity.upcomingEvents30dCount).toBe(1);
    expect(ownerBody.kpis.capacity.hallUtilization.length).toBe(1);
    expect(ownerBody.kpis.readiness.completenessPct).toBeGreaterThan(0);

    // 2. Receptionist -> canViewFinancials: false & financials: null
    const recepRes = await getVenueKpisRoute(
      createMockRequest(
        `http://localhost:3000/api/venues/${selfManagedVenueId}/kpis`,
        receptionistToken
      ),
      { params: Promise.resolve({ id: selfManagedVenueId }) }
    );
    expect(recepRes.status).toBe(200);
    const recepBody = await recepRes.json();
    expect(recepBody.kpis.memberRole).toBe("receptionist");
    expect(recepBody.kpis.canViewFinancials).toBe(false);
    expect(recepBody.kpis.financials).toBeNull();
    expect(recepBody.kpis.capacity.upcomingEvents30dCount).toBe(1);
    expect(recepBody.kpis.readiness.completenessPct).toBeGreaterThan(0);

    // 3. ops_admin on self_managed venue -> 403
    const opsSelfRes = await getVenueKpisRoute(
      createMockRequest(`http://localhost:3000/api/venues/${selfManagedVenueId}/kpis`, opsAdminToken),
      { params: Promise.resolve({ id: selfManagedVenueId }) }
    );
    expect(opsSelfRes.status).toBe(403);

    // 4. ops_admin on concierge_managed venue -> 200
    const opsConciergeRes = await getVenueKpisRoute(
      createMockRequest(`http://localhost:3000/api/venues/${conciergeVenueId}/kpis`, opsAdminToken),
      { params: Promise.resolve({ id: conciergeVenueId }) }
    );
    expect(opsConciergeRes.status).toBe(200);
    const opsConciergeBody = await opsConciergeRes.json();
    expect(opsConciergeBody.kpis.canViewFinancials).toBe(true);
    expect(opsConciergeBody.kpis.funnel.totalInquiriesCount).toBe(1);

    // Suppress unused variable notice for opsAdminId
    expect(opsAdminId).toBeTruthy();
  });

  it("returns directoryRank, visibility, and billing from GET /api/vendors/me/kpis", async () => {
    const res = await getVendorKpisRoute(
      createMockRequest("http://localhost:3000/api/vendors/me/kpis", vendorOwnerToken)
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.hasProfile).toBe(true);
    expect(body.kpis.vendorName).toBe("Addis Moments Studio");
    expect(body.kpis.directoryRank.overallRank).toBe(1);
    expect(body.kpis.directoryRank.categoryRank).toBe(1);
    expect(body.kpis.directoryRank.category).toBe("Photography");
    expect(body.kpis.visibility).toBeDefined();
    expect(body.kpis.billing.subscriptionStatus).toBeDefined();
  });

  it("returns countdown, budget, and planning from GET /api/my-event/kpis", async () => {
    const res = await getMyEventKpisRoute(
      createMockRequest("http://localhost:3000/api/my-event/kpis", customerToken)
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.kpis.countdown.nextEventDays).toBeGreaterThanOrEqual(8);
    expect(body.kpis.countdown.nextVenueName).toBe("Bole Royal Ballroom");
    expect(body.kpis.countdown.plannedGuests).toBe(220);
    expect(body.kpis.countdown.bookedHallCapacity).toBe(450);
    expect(body.kpis.budget).toBeDefined();
    expect(body.kpis.planning.totalBookingsCount).toBe(1);
    expect(body.kpis.planning.confirmedBookingsCount).toBe(1);
    expect(body.kpis.planning.totalInquiriesCount).toBe(1);
  });
});
