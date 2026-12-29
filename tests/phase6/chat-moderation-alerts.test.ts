import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupTestDatabase, type TestDbInstance } from "../helpers/db";
import { bookings, notifications } from "../../lib/db/schema";
import { createAccount } from "../../lib/services/account-service";
import { createSession, SESSION_COOKIE_NAME } from "../../lib/auth/session";
import { createVenue } from "../../lib/services/venue-service";
import { createHall } from "../../lib/services/hall-service";
import { evaluateChatMessage } from "../../lib/services/chat-moderation-service";
import { createConversation, sendMessage } from "../../lib/services/inquiry-service";
import { GET as listInquiriesRoute } from "../../app/api/inquiries/route";
import { GET as getInquiryDetailRoute } from "../../app/api/inquiries/[id]/route";

describe("Chat Moderation Keywords, Admin Alerts & Per-Event Thread Scoping", () => {
  let testDb: TestDbInstance;

  beforeAll(async () => {
    testDb = await setupTestDatabase();
  });

  afterAll(async () => {
    await testDb.cleanup();
  });

  it("flags cbe / tele birr / bank account numbers and alerts admins", async () => {
    for (const sample of [
      "Brother cbe and tele birr dek argia",
      "cbe or tele birr lakia wendmu",
      "1000644626451",
      "ቴሌ ብር ወይም ንግድ ባንክ ላክልኝ",
    ]) {
      const res = await evaluateChatMessage({
        content: sample,
        isDealConfirmedPaid: false,
        rulesOverride: [],
      });
      expect(res.flagged).toBe(true);
      expect(res.matchedReasons.length).toBeGreaterThan(0);
    }

    const admin = await createAccount({
      name: "Moderation Ops Admin",
      phone: "+251911880001",
      role: "ops_admin",
    });
    const manager = await createAccount({
      name: "Venue Owner Mod",
      phone: "+251911880002",
      role: "venue_manager",
    });
    const customer = await createAccount({
      name: "Repeat Customer Mod",
      phone: "+251911880003",
      role: "user",
    });
    const customerSession = await createSession(customer.id);

    const venue = await createVenue({
      managerId: manager.id,
      name: "Moderation Test Venue",
      area: "Bole",
      type: "Hotel ballroom",
    });
    await createHall(manager.id, {
      venueId: venue.id,
      name: "Main Hall",
      capacity: 300,
    });

    // Past completed confirmed booking linked to conv1
    const conv1 = await createConversation({
      venueId: venue.id,
      customerId: customer.id,
      subject: "Event #1",
      initialMessage: "Hello, checking availability for event 1.",
    });

    const pastStart = new Date(Date.now() - 10 * 24 * 3600 * 1000);
    const pastEnd = new Date(Date.now() - 9 * 24 * 3600 * 1000);
    await testDb.db.insert(bookings).values({
      venueId: venue.id,
      customerId: customer.id,
      inquiryConversationId: conv1.id,
      status: "confirmed",
      amountPaidEtb: 10000,
      startTime: pastStart,
      endTime: pastEnd,
      guestCount: 150,
    });

    // Even with a past confirmed booking, a new inquiry & message on conv1 must STILL flag CBE/Telebirr/account
    const conv2 = await createConversation({
      venueId: venue.id,
      customerId: customer.id,
      subject: "Event #2",
      initialMessage: "Brother cbe and tele birr dek argia",
    });
    expect(conv2.moderationWarning).toBeTruthy();

    const venueReply = await sendMessage({
      conversationId: conv2.id,
      senderId: manager.id,
      content: "1000644626451",
    });
    expect(venueReply.moderationFlagged).toBe(true);
    expect(venueReply.moderationWarning).toBeTruthy();

    const pastThreadReply = await sendMessage({
      conversationId: conv1.id,
      senderId: manager.id,
      content: "cbe or tele birr lakia wendmu",
    });
    expect(pastThreadReply.moderationFlagged).toBe(true);

    // Admin received in-app moderation_flag alerts
    const adminAlerts = await testDb.db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.accountId, admin.id),
          eq(notifications.kind, "moderation_flag")
        )
      );
    expect(adminAlerts.length).toBeGreaterThanOrEqual(3);

    // List & detail endpoints mark conv1 as eventCompleted=true and conv2 as eventCompleted=false
    const cookieHeader = { cookie: `${SESSION_COOKIE_NAME}=${customerSession.sessionToken}` };
    const listRes = await listInquiriesRoute(
      new Request(`http://localhost/api/inquiries?venueId=${venue.id}`, {
        headers: cookieHeader,
      })
    );
    expect(listRes.status).toBe(200);
    const listData = await listRes.json();
    const listed1 = listData.find((c: any) => c.id === conv1.id);
    const listed2 = listData.find((c: any) => c.id === conv2.id);
    expect(listed1.eventCompleted).toBe(true);
    expect(listed2.eventCompleted).toBe(false);

    const detailRes1 = await getInquiryDetailRoute(
      new Request(`http://localhost/api/inquiries/${conv1.id}`, { headers: cookieHeader }),
      { params: Promise.resolve({ id: conv1.id }) }
    );
    expect(detailRes1.status).toBe(200);
    const detail1 = await detailRes1.json();
    expect(detail1.eventCompleted).toBe(true);
    expect(detail1.venueContact).toBeNull();

    // Active upcoming confirmed booking on conv2 unlocks ONLY conv2 (not conv1)
    const futureStart = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    const futureEnd = new Date(Date.now() + 7 * 24 * 3600 * 1000 + 6 * 3600 * 1000);
    await testDb.db.insert(bookings).values({
      venueId: venue.id,
      customerId: customer.id,
      inquiryConversationId: conv2.id,
      status: "confirmed",
      amountPaidEtb: 10000,
      startTime: futureStart,
      endTime: futureEnd,
      guestCount: 200,
    });

    const unflaggedActive = await sendMessage({
      conversationId: conv2.id,
      senderId: manager.id,
      content: "1000644626451",
    });
    expect(unflaggedActive.moderationFlagged).toBe(false);
  });
});
