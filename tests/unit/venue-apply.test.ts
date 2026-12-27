import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  getClientIp: vi.fn(() => "127.0.0.1"),
  getSessionTokenFromRequest: vi.fn(),
  authenticateSession: vi.fn(),
  logAuditEvent: vi.fn(),
  createTicket: vi.fn(),
  createNotification: vi.fn(),
  publishDataChanged: vi.fn(() => Promise.resolve()),
  adminRows: [
    { id: "admin-super-1" },
    { id: "admin-ops-1" },
  ],
}));

vi.mock("@/lib/auth/rate-limit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIp: mocks.getClientIp,
}));

vi.mock("@/lib/auth/session", () => ({
  getSessionTokenFromRequest: mocks.getSessionTokenFromRequest,
}));

vi.mock("@/lib/auth/require-auth", () => ({
  authenticateSession: mocks.authenticateSession,
}));

vi.mock("@/lib/services/audit-service", () => ({
  logAuditEvent: mocks.logAuditEvent,
}));

vi.mock("@/lib/services/ticket-service", () => ({
  createTicket: mocks.createTicket,
}));

vi.mock("@/lib/services/notification-service", () => ({
  createNotification: mocks.createNotification,
}));

vi.mock("@/lib/realtime/notify", () => ({
  publishDataChanged: mocks.publishDataChanged,
}));

vi.mock("@/lib/db/client", () => ({
  getDb: () => ({
    select: () => ({
      from: () => ({
        where: () => Promise.resolve(mocks.adminRows),
      }),
    }),
  }),
}));

import { POST } from "@/app/api/venues/apply/route";

function makeReq(body: Record<string, unknown>) {
  return new NextRequest("http://localhost:17690/api/venues/apply", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/venues/apply", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    mocks.getSessionTokenFromRequest.mockReturnValue(null);
    mocks.createTicket.mockResolvedValue({ id: "ticket-123" });
    mocks.logAuditEvent.mockResolvedValue(undefined);
    mocks.createNotification.mockResolvedValue(null);
  });

  it("rejects missing required fields with 400", async () => {
    const res = await POST(makeReq({ venueName: "Test Hall" }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBeTruthy();
    expect(mocks.logAuditEvent).not.toHaveBeenCalled();
  });

  it("rejects invalid Ethiopian phone numbers with 400", async () => {
    const res = await POST(
      makeReq({
        venueName: "Skylight Hall",
        area: "Bole / Edna Mall",
        type: "Hotel ballroom",
        managerName: "Abebe Bikila",
        phone: "12345",
      })
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toMatch(/phone/i);
  });

  it("rejects invalid email format with 400", async () => {
    const res = await POST(
      makeReq({
        venueName: "Skylight Hall",
        area: "Bole / Edna Mall",
        type: "Hotel ballroom",
        managerName: "Abebe Bikila",
        phone: "0911223344",
        email: "not-an-email",
      })
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toMatch(/email/i);
  });

  it("accepts a valid guest application, logs audit, notifies admins, and skips ticket creation", async () => {
    const res = await POST(
      makeReq({
        venueName: "Addis Garden Pavilion",
        area: "Kazanchis",
        type: "Garden venue",
        managerName: "Tigist Alemu",
        phone: "0911 223 344",
        email: "tigist@example.com",
        capacity: 400,
        startingPriceEtb: 120000,
        description: "Covered outdoor tent with parking.",
      })
    );

    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.status).toBe("ok");
    expect(data.application.ticketId).toBeNull();
    expect(mocks.createTicket).not.toHaveBeenCalled();
    expect(mocks.logAuditEvent).toHaveBeenCalledTimes(1);
    expect(mocks.createNotification).toHaveBeenCalledTimes(2);
    expect(mocks.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: "admin-super-1",
        title: "New venue manager application",
        href: "/admin?tab=onboard",
      })
    );
    expect(mocks.publishDataChanged).toHaveBeenCalledTimes(1);
  });

  it("creates a support ticket and links notifications to tickets when authenticated", async () => {
    mocks.getSessionTokenFromRequest.mockReturnValue("session-token");
    mocks.authenticateSession.mockResolvedValue({
      account: { id: "user-42", role: "user" },
      status: 200,
    });

    const res = await POST(
      makeReq({
        venueName: "Atlas Ballroom",
        area: "Atlas",
        type: "Hotel ballroom",
        managerName: "Dawit Tesfaye",
        phone: "+251911223344",
      })
    );

    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.application.ticketId).toBe("ticket-123");
    expect(mocks.createTicket).toHaveBeenCalledWith(
      expect.objectContaining({
        authorId: "user-42",
        category: "venue_application",
      })
    );
    expect(mocks.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: "admin-ops-1",
        href: "/admin?tab=tickets",
      })
    );
  });
});
