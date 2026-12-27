import { describe, it, expect, beforeEach, vi } from "vitest";
import { eq, and } from "drizzle-orm";
import { setupTestDatabase, type TestDbInstance } from "../helpers/db";
import { accounts, auditLogs, slotClaims } from "@/lib/db/schema";
import { createAccount, setPassword } from "@/lib/services/account-service";
import { createVenue } from "@/lib/services/venue-service";
import { createHall } from "@/lib/services/hall-service";
import { createBooking } from "@/lib/services/booking-service";
import { createSlotBlock } from "@/lib/services/slot-block-service";
import {
  addStaffMember,
  transferVenueOwnership,
  removeStaffMember,
} from "@/lib/services/venue-staff-service";
import { createConversation } from "@/lib/services/inquiry-service";
import { createSession, validateSession, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { issueOnboardingToken } from "@/lib/auth/tokens";
import { resetRateLimits } from "@/lib/auth/rate-limit";
import { escapeTelegramHtml, notifyVenueStaff } from "@/lib/telegram-bot";
import { addDays, addisTime, todayInAddis } from "@/lib/services/venue-calendar-service";

import { POST as registerRoute } from "@/app/api/auth/register/route";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as setPasswordRoute } from "@/app/api/auth/onboard/set-password/route";
import { POST as inviteStaffRoute } from "@/app/api/venues/[id]/staff/invite/route";
import { POST as addStaffRoute } from "@/app/api/venues/[id]/staff/route";
import { PUT as updateVenueRoute } from "@/app/api/venues/[id]/route";
import { POST as createHallRoute } from "@/app/api/venues/[id]/halls/route";
import { PUT as updateHallRoute } from "@/app/api/venues/[id]/halls/[hallId]/route";
import {
  GET as listBlocksRoute,
  POST as createBlockRoute,
} from "@/app/api/venues/[id]/halls/[hallId]/blocks/route";
import { DELETE as deleteBlockRoute } from "@/app/api/venues/[id]/halls/[hallId]/blocks/[blockId]/route";
import { GET as venueAvailabilityRoute } from "@/app/api/venues/[id]/availability/route";
import {
  POST as uploadVenuePhotoRoute,
  DELETE as deleteVenuePhotoRoute,
} from "@/app/api/venues/[id]/photos/route";
import { GET as listBookingsRoute } from "@/app/api/bookings/route";
import { GET as getBookingRoute } from "@/app/api/bookings/[id]/route";
import { GET as listInquiriesRoute } from "@/app/api/inquiries/route";
import { GET as getInquiryRoute } from "@/app/api/inquiries/[id]/route";
import { POST as sendMessageRoute } from "@/app/api/inquiries/[id]/messages/route";

function authHeaders(token: string, json = true): Record<string, string> {
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    Cookie: `${SESSION_COOKIE_NAME}=${token}`,
  };
}

describe("Phase A — Backend Security, Integrity & Multi-Staff Hardening", () => {
  let testDb: TestDbInstance;

  beforeEach(async () => {
    testDb = await setupTestDatabase();
    await resetRateLimits();
  });

  it("blocks staff invite token takeover of super_admin or foreign venue staff and rejects inactive accounts", async () => {
    const admin = await createAccount({
      name: "Root Admin",
      phone: "+251911000001",
      role: "super_admin",
    });
    const ownerA = await createAccount({
      name: "Owner A",
      phone: "+251911000002",
      role: "venue_manager",
    });
    const ownerB = await createAccount({
      name: "Owner B",
      phone: "+251911000003",
      role: "venue_manager",
    });
    const sessionA = await createSession(ownerA.id);

    const venueA = await createVenue({
      managerId: ownerA.id,
      name: "Venue A",
      area: "Bole",
      type: "Hotel ballroom",
    });
    await createVenue({
      managerId: ownerB.id,
      name: "Venue B",
      area: "Kazanchis",
      type: "Hotel ballroom",
    });

    // 1. Owner A tries to issue invite token for super_admin -> 403
    const attackAdminRes = await inviteStaffRoute(
      new Request(`http://localhost/api/venues/${venueA.id}/staff/invite`, {
        method: "POST",
        headers: authHeaders(sessionA.sessionToken),
        body: JSON.stringify({ staffAccountId: admin.id }),
      }),
      { params: Promise.resolve({ id: venueA.id }) }
    );
    expect(attackAdminRes.status).toBe(403);

    // 2. Owner A tries to issue invite token for Owner B -> 403
    const attackForeignRes = await inviteStaffRoute(
      new Request(`http://localhost/api/venues/${venueA.id}/staff/invite`, {
        method: "POST",
        headers: authHeaders(sessionA.sessionToken),
        body: JSON.stringify({ staffAccountId: ownerB.id }),
      }),
      { params: Promise.resolve({ id: venueA.id }) }
    );
    expect(attackForeignRes.status).toBe(403);

    // 3. Inactive account token rejected on /api/auth/onboard/set-password -> 403
    const staff = await addStaffMember({
      venueId: venueA.id,
      phone: "0911445566",
      name: "Suspended Staff",
      role: "manager",
      callerId: ownerA.id,
    });
    const { token } = await issueOnboardingToken(staff.accountId);
    await testDb.db
      .update(accounts)
      .set({ isActive: false })
      .where(eq(accounts.id, staff.accountId));

    const inactiveRes = await setPasswordRoute(
      new Request("http://localhost/api/auth/onboard/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password: "ValidPassword123!" }),
      })
    );
    expect(inactiveRes.status).toBe(403);
  });

  it("blocks C1 account takeover: venue owner cannot add a credentialed account as staff and set its password via invite token", async () => {
    const ownerA = await createAccount({
      name: "Attacker Owner A",
      phone: "+251911000101",
      role: "venue_manager",
    });
    const customer = await createAccount({
      name: "Victim Customer",
      phone: "+251911000102",
      role: "user",
    });
    const ownerB = await createAccount({
      name: "Victim Owner B",
      phone: "+251911000103",
      role: "venue_manager",
    });
    await setPassword(customer.id, "CustomerOriginal#1");
    await setPassword(ownerB.id, "OwnerBOriginal#1");
    const sessionA = await createSession(ownerA.id);
    const customerSession = await createSession(customer.id);
    const ownerBSession = await createSession(ownerB.id);

    const venueA = await createVenue({
      managerId: ownerA.id,
      name: "Attacker Venue",
      area: "Bole",
      type: "Hotel ballroom",
    });
    await createVenue({
      managerId: ownerB.id,
      name: "Victim Venue B",
      area: "Kazanchis",
      type: "Hotel ballroom",
    });

    const victims = [
      { account: customer, phone: "0911000102", password: "CustomerOriginal#1", session: customerSession },
      { account: ownerB, phone: "0911000103", password: "OwnerBOriginal#1", session: ownerBSession },
    ];

    for (const victim of victims) {
      // 1. Owner A adds the victim as staff by phone (allowed; no token is returned for credentialed accounts)
      const addRes = await addStaffRoute(
        new Request(`http://localhost/api/venues/${venueA.id}/staff`, {
          method: "POST",
          headers: authHeaders(sessionA.sessionToken),
          body: JSON.stringify({ phone: victim.phone, name: "Hijack", role: "manager" }),
        }),
        { params: Promise.resolve({ id: venueA.id }) }
      );
      expect(addRes.status).toBe(201);
      const { member } = await addRes.json();
      expect(member.accountId).toBe(victim.account.id);
      expect(member.onboardingToken).toBeUndefined();

      // 2. Owner A requests a set-password invite token for the victim -> refused
      const inviteRes = await inviteStaffRoute(
        new Request(`http://localhost/api/venues/${venueA.id}/staff/invite`, {
          method: "POST",
          headers: authHeaders(sessionA.sessionToken),
          body: JSON.stringify({ staffAccountId: victim.account.id }),
        }),
        { params: Promise.resolve({ id: venueA.id }) }
      );
      expect(inviteRes.status).toBe(403);
      const inviteData = await inviteRes.json();
      expect(inviteData.token).toBeUndefined();
      expect(inviteData.error).toMatch(/already has a password/i);

      // 3. Defense in depth: even a raw onboarding token cannot overwrite an existing password
      const { token } = await issueOnboardingToken(victim.account.id);
      const setRes = await setPasswordRoute(
        new Request("http://localhost/api/auth/onboard/set-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, password: "AttackerChosen#1" }),
        })
      );
      expect(setRes.status).toBe(409);
      expect(setRes.headers.get("set-cookie")).toBeNull();

      // 4. Victim's original password still works, attacker's does not, and sessions survive
      const loginOk = await loginRoute(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: victim.phone, password: victim.password }),
        })
      );
      expect(loginOk.status).toBe(200);
      const loginAttacker = await loginRoute(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: victim.phone, password: "AttackerChosen#1" }),
        })
      );
      expect(loginAttacker.status).toBe(401);
      expect((await validateSession(victim.session.sessionToken)).valid).toBe(true);
    }

    // 5. Staff additions and refused invites by a non-platform owner are audit-logged
    const staffLogs = await testDb.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.actorId, ownerA.id), eq(auditLogs.action, "venue.staff_added")));
    expect(staffLogs.map((l) => (l.metadata as Record<string, unknown>).staffAccountId).sort()).toEqual(
      [customer.id, ownerB.id].sort()
    );
    const refusedLogs = await testDb.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.actorId, ownerA.id), eq(auditLogs.action, "venue.staff_invite_refused")));
    expect(refusedLogs).toHaveLength(2);

    // 6. Legitimate flow still works: brand-new staff without a password gets an invite and sets it
    const fresh = await addStaffMember({
      venueId: venueA.id,
      phone: "0911000104",
      name: "Fresh Staff",
      role: "manager",
      callerId: ownerA.id,
    });
    expect(fresh.needsPasswordSetup).toBe(true);
    const freshInviteRes = await inviteStaffRoute(
      new Request(`http://localhost/api/venues/${venueA.id}/staff/invite`, {
        method: "POST",
        headers: authHeaders(sessionA.sessionToken),
        body: JSON.stringify({ staffAccountId: fresh.accountId }),
      }),
      { params: Promise.resolve({ id: venueA.id }) }
    );
    expect(freshInviteRes.status).toBe(200);
    const freshInvite = await freshInviteRes.json();
    const freshSetRes = await setPasswordRoute(
      new Request("http://localhost/api/auth/onboard/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: freshInvite.token, password: "FreshStaffPass#1" }),
      })
    );
    expect(freshSetRes.status).toBe(200);
    const issuedLogs = await testDb.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.actorId, ownerA.id), eq(auditLogs.action, "venue.staff_invite_issued")));
    expect(issuedLogs).toHaveLength(1);
    expect(issuedLogs[0].targetId).toBe(fresh.accountId);
  });

  it("blocks mass-assignment ownership hijack on PUT /api/venues/[id]", async () => {
    const owner = await createAccount({
      name: "Legit Owner",
      phone: "+251912000001",
      role: "venue_manager",
    });
    const venue = await createVenue({
      managerId: owner.id,
      name: "Original Venue",
      area: "Bole",
      type: "Hotel ballroom",
    });

    const staff = await addStaffMember({
      venueId: venue.id,
      phone: "0912000002",
      name: "Staff Manager",
      role: "manager",
      callerId: owner.id,
    });
    const staffSession = await createSession(staff.accountId);

    const res = await updateVenueRoute(
      new Request(`http://localhost/api/venues/${venue.id}`, {
        method: "PUT",
        headers: authHeaders(staffSession.sessionToken),
        body: JSON.stringify({
          managerId: staff.accountId,
          name: "Updated Name Only",
        }),
      }),
      { params: Promise.resolve({ id: venue.id }) }
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.venue.name).toBe("Updated Name Only");
    expect(data.venue.managerId).toBe(owner.id);
  });

  it("blocks releasing a customer booking's slot_claim via DELETE /blocks/[blockId]", async () => {
    const manager = await createAccount({
      name: "Block Guard Manager",
      phone: "+251913000001",
      role: "venue_manager",
    });
    const customer = await createAccount({
      name: "Block Guard Customer",
      phone: "+251913000002",
      role: "user",
    });
    const managerSession = await createSession(manager.id);

    const venue = await createVenue({
      managerId: manager.id,
      name: "Guard Venue",
      area: "Bole",
      type: "Wedding hall",
    });
    const hall = await createHall(manager.id, {
      venueId: venue.id,
      name: "Main Hall",
      capacity: 200,
    });

    const booking = await createBooking({
      venueId: venue.id,
      customerId: customer.id,
      hallIds: [hall.id],
      startTime: new Date("2027-01-10T10:00:00Z"),
      endTime: new Date("2027-01-10T14:00:00Z"),
      notes: "Confidential VIP guest list",
    });

    const claimId = booking.halls[0].slotClaimId;

    const delRes = await deleteBlockRoute(
      new Request(
        `http://localhost/api/venues/${venue.id}/halls/${hall.id}/blocks/${claimId}`,
        {
          method: "DELETE",
          headers: authHeaders(managerSession.sessionToken),
        }
      ),
      { params: Promise.resolve({ id: venue.id, hallId: hall.id, blockId: claimId }) }
    );
    expect(delRes.status).toBe(400);

    const [claimAfter] = await testDb.db
      .select()
      .from(slotClaims)
      .where(eq(slotClaims.id, claimId));
    expect(claimAfter.status).toBe("active");
    expect(claimAfter.reason).toBe("Reserved");
  });

  it("enforces S3 photo MIME whitelist, 10MB cap, and prevents cross-venue photo deletion", async () => {
    const ownerA = await createAccount({
      name: "Photo Owner A",
      phone: "+251914000001",
      role: "venue_manager",
    });
    const ownerB = await createAccount({
      name: "Photo Owner B",
      phone: "+251914000002",
      role: "venue_manager",
    });
    const sessionA = await createSession(ownerA.id);

    const venueA = await createVenue({
      managerId: ownerA.id,
      name: "Photo Venue A",
      area: "Bole",
      type: "Garden venue",
    });
    const venueB = await createVenue({
      managerId: ownerB.id,
      name: "Photo Venue B",
      area: "Yeka",
      type: "Garden venue",
      photos: [`https://s3.example.com/venues/venues/${"00000000-0000-0000-0000-000000000002"}/secret.jpg`],
    });

    // 1. SVG rejected (400)
    const svgForm = new FormData();
    svgForm.append(
      "file",
      new File(["<svg onload=alert(1)></svg>"], "xss.svg", { type: "image/svg+xml" })
    );
    const svgRes = await uploadVenuePhotoRoute(
      new Request(`http://localhost/api/venues/${venueA.id}/photos`, {
        method: "POST",
        headers: authHeaders(sessionA.sessionToken, false),
        body: svgForm,
      }),
      { params: Promise.resolve({ id: venueA.id }) }
    );
    expect(svgRes.status).toBe(400);

    // 2. Oversized >10MB file rejected (413)
    const hugeForm = new FormData();
    const hugeBuffer = new Uint8Array(10 * 1024 * 1024 + 16);
    hugeForm.append("file", new File([hugeBuffer], "huge.jpg", { type: "image/jpeg" }));
    const hugeRes = await uploadVenuePhotoRoute(
      new Request(`http://localhost/api/venues/${venueA.id}/photos`, {
        method: "POST",
        headers: authHeaders(sessionA.sessionToken, false),
        body: hugeForm,
      }),
      { params: Promise.resolve({ id: venueA.id }) }
    );
    expect(hugeRes.status).toBe(413);

    // 3. Cross-venue photo delete rejected (404) without calling S3
    const delRes = await deleteVenuePhotoRoute(
      new Request(`http://localhost/api/venues/${venueA.id}/photos`, {
        method: "DELETE",
        headers: authHeaders(sessionA.sessionToken),
        body: JSON.stringify({ photoUrl: venueB.photos![0] }),
      }),
      { params: Promise.resolve({ id: venueA.id }) }
    );
    expect(delRes.status).toBe(404);
  });

  it("hides block listing from unauthenticated callers and normalizes Ethiopian phone on login", async () => {
    const manager = await createAccount({
      name: "Privacy Manager",
      phone: "+251915000001",
      role: "venue_manager",
    });
    const venue = await createVenue({
      managerId: manager.id,
      name: "Privacy Venue",
      area: "CMC",
      type: "Conference space",
    });
    const hall = await createHall(manager.id, {
      venueId: venue.id,
      name: "Room 1",
      capacity: 50,
    });

    const anonBlocksRes = await listBlocksRoute(
      new Request(`http://localhost/api/venues/${venue.id}/halls/${hall.id}/blocks`),
      { params: Promise.resolve({ id: venue.id, hallId: hall.id }) }
    );
    expect(anonBlocksRes.status).toBe(401);

    // Register with spaced local phone format and log in with 3 variations
    const regRes = await registerRoute(
      new Request("http://localhost/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Phone Format Tester",
          phone: "0911 22 33 44",
          password: "StrongPassword99!",
        }),
      })
    );
    expect(regRes.status).toBe(201);

    for (const variant of ["0911223344", "911223344", "+251911223344"]) {
      const loginRes = await loginRoute(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: variant, password: "StrongPassword99!" }),
        })
      );
      expect(loginRes.status).toBe(200);
    }
  });

  it("supports super_admin and venue_members across routes, revokes former owner chat access, and lists multi-venue bookings", async () => {
    const admin = await createAccount({
      name: "Ops Super Admin",
      phone: "+251916000000",
      role: "super_admin",
    });
    const owner = await createAccount({
      name: "Multi Venue Owner",
      phone: "+251916000001",
      role: "venue_manager",
    });
    const successor = await createAccount({
      name: "Successor Owner",
      phone: "+251916000002",
      role: "venue_manager",
    });
    const customer = await createAccount({
      name: "Multi Customer",
      phone: "+251916000003",
      role: "user",
    });

    const adminSession = await createSession(admin.id);
    const ownerSession = await createSession(owner.id);
    const successorSession = await createSession(successor.id);
    const customerSession = await createSession(customer.id);

    const venue1 = await createVenue({
      managerId: owner.id,
      name: "Group Hotel One",
      area: "Bole",
      type: "Hotel ballroom",
      allowMultiple: true,
    });
    const venue2 = await createVenue({
      managerId: owner.id,
      name: "Group Hotel Two",
      area: "Piassa",
      type: "Hotel ballroom",
      allowMultiple: true,
    });

    // 1. Super Admin can create/update hall and place/release block via HTTP routes
    const adminHallRes = await createHallRoute(
      new Request(`http://localhost/api/venues/${venue1.id}/halls`, {
        method: "POST",
        headers: authHeaders(adminSession.sessionToken),
        body: JSON.stringify({ name: "Admin Added Hall", capacity: 120 }),
      }),
      { params: Promise.resolve({ id: venue1.id }) }
    );
    expect(adminHallRes.status).toBe(201);
    const { hall: hall1 } = await adminHallRes.json();

    const adminHallPatch = await updateHallRoute(
      new Request(`http://localhost/api/venues/${venue1.id}/halls/${hall1.id}`, {
        method: "PUT",
        headers: authHeaders(adminSession.sessionToken),
        body: JSON.stringify({ notes: null, capacity: 150 }),
      }),
      { params: Promise.resolve({ id: venue1.id, hallId: hall1.id }) }
    );
    expect(adminHallPatch.status).toBe(200);

    const adminBlockRes = await createBlockRoute(
      new Request(`http://localhost/api/venues/${venue1.id}/halls/${hall1.id}/blocks`, {
        method: "POST",
        headers: authHeaders(adminSession.sessionToken),
        body: JSON.stringify({
          startTime: "2027-02-01T08:00:00Z",
          endTime: "2027-02-01T12:00:00Z",
          reason: "Admin maintenance",
        }),
      }),
      { params: Promise.resolve({ id: venue1.id, hallId: hall1.id }) }
    );
    expect(adminBlockRes.status).toBe(201);
    const { block: adminBlock } = await adminBlockRes.json();

    const adminUnblockRes = await deleteBlockRoute(
      new Request(
        `http://localhost/api/venues/${venue1.id}/halls/${hall1.id}/blocks/${adminBlock.id}`,
        {
          method: "DELETE",
          headers: authHeaders(adminSession.sessionToken),
        }
      ),
      { params: Promise.resolve({ id: venue1.id, hallId: hall1.id, blockId: adminBlock.id }) }
    );
    expect(adminUnblockRes.status).toBe(200);

    // 2. Multi-venue bookings & filtering
    const hall2 = await createHall(owner.id, {
      venueId: venue2.id,
      name: "Hotel Two Hall",
      capacity: 100,
    });
    const day = addDays(todayInAddis(), 15);
    const booking1 = await createBooking({
      venueId: venue1.id,
      customerId: customer.id,
      hallIds: [hall1.id],
      startTime: addisTime(day, 8),
      endTime: addisTime(day, 14),
    });
    const booking2 = await createBooking({
      venueId: venue2.id,
      customerId: customer.id,
      hallIds: [hall2.id],
      startTime: addisTime(day, 8),
      endTime: addisTime(day, 14),
    });

    const allBookingsRes = await listBookingsRoute(
      new Request("http://localhost/api/bookings", {
        headers: authHeaders(ownerSession.sessionToken),
      })
    );
    expect(allBookingsRes.status).toBe(200);
    const allBookings = await allBookingsRes.json();
    expect(allBookings.map((b: { id: string }) => b.id)).toContain(booking1.id);
    expect(allBookings.map((b: { id: string }) => b.id)).toContain(booking2.id);

    const filteredRes = await listBookingsRoute(
      new Request(`http://localhost/api/bookings?venueId=${venue2.id}`, {
        headers: authHeaders(ownerSession.sessionToken),
      })
    );
    const filteredBookings = await filteredRes.json();
    expect(filteredBookings).toHaveLength(1);
    expect(filteredBookings[0].id).toBe(booking2.id);

    // 3. Invited staff member sees booking detail, calendar claims, inquiry unreadCount & read clearing
    const staff = await addStaffMember({
      venueId: venue1.id,
      phone: "0916000099",
      name: "Receptionist Sara",
      role: "receptionist",
      callerId: owner.id,
    });
    const staffSession = await createSession(staff.accountId);

    const staffBookingRes = await getBookingRoute(
      new Request(`http://localhost/api/bookings/${booking1.id}`, {
        headers: authHeaders(staffSession.sessionToken),
      }),
      { params: Promise.resolve({ id: booking1.id }) }
    );
    expect(staffBookingRes.status).toBe(200);

    const staffAvailRes = await venueAvailabilityRoute(
      new Request(`http://localhost/api/venues/${venue1.id}/availability?from=${day}&to=${day}`, {
        headers: authHeaders(staffSession.sessionToken),
      }),
      { params: Promise.resolve({ id: venue1.id }) }
    );
    const staffAvail = await staffAvailRes.json();
    expect(staffAvail.days[0].claims).toHaveLength(1);

    const conv = await createConversation({
      venueId: venue1.id,
      customerId: customer.id,
      subject: "Question",
      initialMessage: "Is parking included?",
    });

    const staffInqList = await (
      await listInquiriesRoute(
        new Request("http://localhost/api/inquiries", {
          headers: authHeaders(staffSession.sessionToken),
        })
      )
    ).json();
    expect(staffInqList[0].unreadCount).toBe(1);
    expect(staffInqList[0].lastMessage.content).toBe("Is parking included?");

    await getInquiryRoute(
      new Request(`http://localhost/api/inquiries/${conv.id}`, {
        headers: authHeaders(staffSession.sessionToken),
      }),
      { params: Promise.resolve({ id: conv.id }) }
    );

    const staffInqAfter = await (
      await listInquiriesRoute(
        new Request("http://localhost/api/inquiries", {
          headers: authHeaders(staffSession.sessionToken),
        })
      )
    ).json();
    expect(staffInqAfter[0].unreadCount).toBe(0);

    // 4. Ownership transfer + removal revokes former owner's access to pre-existing inquiry thread
    await transferVenueOwnership({
      venueId: venue1.id,
      newOwnerPhoneOrId: successor.id,
      callerId: owner.id,
    });
    await removeStaffMember({
      venueId: venue1.id,
      staffAccountId: owner.id,
      callerId: successor.id,
    });

    const formerReadRes = await getInquiryRoute(
      new Request(`http://localhost/api/inquiries/${conv.id}`, {
        headers: authHeaders(ownerSession.sessionToken),
      }),
      { params: Promise.resolve({ id: conv.id }) }
    );
    expect(formerReadRes.status).toBe(403);

    const formerSendRes = await sendMessageRoute(
      new Request(`http://localhost/api/inquiries/${conv.id}/messages`, {
        method: "POST",
        headers: authHeaders(ownerSession.sessionToken),
        body: JSON.stringify({ content: "Unauthorized former owner reply" }),
      }),
      { params: Promise.resolve({ id: conv.id }) }
    );
    expect(formerSendRes.status).toBe(403);

    // New owner CAN read & reply
    const successorRead = await getInquiryRoute(
      new Request(`http://localhost/api/inquiries/${conv.id}`, {
        headers: authHeaders(successorSession.sessionToken),
      }),
      { params: Promise.resolve({ id: conv.id }) }
    );
    expect(successorRead.status).toBe(200);
    expect(customerSession.sessionToken).toBeTruthy();
  });

  it("escapes Telegram HTML payloads safely and throttles brute-force logins with 429", async () => {
    expect(escapeTelegramHtml('<script>alert("xss")</script> & <a href="x">bad</a>')).toBe(
      "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &lt;a href=&quot;x&quot;&gt;bad&lt;/a&gt;"
    );

    const manager = await createAccount({
      name: "TG Escaped Manager",
      phone: "+251917000001",
      role: "venue_manager",
      telegramId: "123456789",
    });
    const venue = await createVenue({
      managerId: manager.id,
      name: "TG Safe Venue",
      area: "Bole",
      type: "Hotel ballroom",
    });

    vi.stubEnv("TELEGRAM_BOT_TOKEN", "test_bot_token");
    const sentBodies: string[] = [];
    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation((_url, init) => {
      sentBodies.push(String(init?.body ?? ""));
      return Promise.resolve(new Response(JSON.stringify({ ok: true })));
    });

    const result = await notifyVenueStaff(venue.id, {
      title: "Booking <Alert> & Test",
      body: 'Notes: <a href="https://evil.test">Click</a> & check',
    });
    expect(result.notifiedCount).toBe(1);
    expect(sentBodies[0]).toContain("&lt;Alert&gt; &amp; Test");
    expect(sentBodies[0]).toContain("&lt;a href=&quot;https://evil.test&quot;&gt;Click&lt;/a&gt;");
    fetchSpy.mockRestore();
    vi.unstubAllEnvs();

    // Rate limiting: 11th failed login for same IP+phone returns 429
    const targetUser = await createAccount({
      name: "Rate Limit Target",
      phone: "+251917000002",
      role: "user",
    });
    await setPassword(targetUser.id, "CorrectPass123!");

    for (let i = 0; i < 10; i++) {
      const res = await loginRoute(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "203.0.113.99",
          },
          body: JSON.stringify({ phone: "0917000002", password: "WrongPassword!" }),
        })
      );
      expect(res.status).toBe(401);
    }

    const throttledRes = await loginRoute(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "203.0.113.99",
        },
        body: JSON.stringify({ phone: "+251917000002", password: "CorrectPass123!" }),
      })
    );
    expect(throttledRes.status).toBe(429);
    expect(throttledRes.headers.get("retry-after")).toBeTruthy();
  });
});
