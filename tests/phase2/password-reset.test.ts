import { createHmac } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { desc, eq } from "drizzle-orm";
import { setupTestDatabase, type TestDbInstance } from "../helpers/db";
import {
  setOtpDeliveryAdapterForTests,
  type OtpDeliveryInput,
} from "@/lib/auth/otp-delivery";
import { resetRateLimits } from "@/lib/auth/rate-limit";
import { createSession, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import {
  accounts,
  auditLogs,
  passwordResetTokens,
  vendors,
  vendorInquiries,
  vendorInquiryMessages,
} from "@/lib/db/schema";
import { createAccountWithPassword, createAccount } from "@/lib/services/account-service";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { GET as meRoute } from "@/app/api/auth/me/route";
import { POST as forgotPasswordRoute } from "@/app/api/auth/forgot-password/route";
import {
  GET as validateResetLinkRoute,
  POST as resetPasswordRoute,
} from "@/app/api/auth/reset-password/route";
import { POST as changePasswordRoute } from "@/app/api/auth/change-password/route";
import { POST as tgResetPasswordRoute } from "@/app/api/auth/telegram/reset-password/route";
import { POST as issueResetLinkByIdRoute } from "@/app/api/admin/accounts/[id]/reset-link/route";
import { POST as issueResetLinkByPhoneRoute } from "@/app/api/admin/accounts/reset-link/route";
import { GET as listAdminChatsRoute } from "@/app/api/admin/moderation/chats/route";

function signTelegramInitData(
  botToken: string,
  user: { id: number; first_name: string; last_name?: string }
): string {
  const authDate = Math.floor(Date.now() / 1000);
  const params = new URLSearchParams({
    auth_date: String(authDate),
    user: JSON.stringify(user),
  });
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

function extractSessionCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return "";
  const part = setCookieHeader.split(";")[0] ?? "";
  return part;
}

describe("Phase 2 — Forgot Password, Telegram OTP, Admin Reset Links, Change Password & /tg Reset", () => {
  let testDb: TestDbInstance;

  beforeAll(async () => {
    testDb = await setupTestDatabase();
  });

  afterAll(async () => {
    await testDb.cleanup();
  });

  beforeEach(async () => {
    await resetRateLimits();
  });

  afterEach(() => {
    setOtpDeliveryAdapterForTests(null);
    vi.unstubAllEnvs();
  });

  it("resets password via 6-digit Telegram OTP, revokes prior web+mobile sessions, and rejects OTP reuse", async () => {
    const sent: OtpDeliveryInput[] = [];
    setOtpDeliveryAdapterForTests({
      async sendPasswordResetOtp(input) {
        sent.push(input);
        return { delivered: true, channel: "telegram_bot" };
      },
    });

    const user = await createAccountWithPassword({
      name: "Abebe Customer",
      phone: "+251911770001",
      role: "user",
      telegramId: "900001",
      password: "OldPassword123!",
    });

    // Sign in on both Web (cookie) and Mobile (Bearer)
    const webLogin = await loginRoute(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
        body: JSON.stringify({ phone: "+251911770001", password: "OldPassword123!" }),
      })
    );
    expect(webLogin.status).toBe(200);
    const oldCookie = extractSessionCookie(webLogin.headers.get("set-cookie"));
    expect(oldCookie).toContain(`${SESSION_COOKIE_NAME}=`);

    const mobLogin = await loginRoute(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-addisvenue-client": "mobile",
          "x-forwarded-for": "10.0.0.2",
        },
        body: JSON.stringify({ phone: "0911770001", password: "OldPassword123!" }),
      })
    );
    expect(mobLogin.status).toBe(200);
    const oldMobileToken = (await mobLogin.json()).sessionToken as string;

    // Request 6-digit OTP
    const forgotRes = await forgotPasswordRoute(
      new Request("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.3" },
        body: JSON.stringify({ phone: "0911770001" }),
      })
    );
    expect(forgotRes.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0].code).toMatch(/^\d{6}$/);
    expect(sent[0].telegramId).toBe("900001");

    // Reset password using 6-digit code (testing mobile header too)
    const resetRes = await resetPasswordRoute(
      new Request("http://localhost/api/auth/reset-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-addisvenue-client": "mobile",
          "x-forwarded-for": "10.0.0.3",
        },
        body: JSON.stringify({
          phone: "+251911770001",
          code: sent[0].code,
          newPassword: "NewSecurePassword456!",
        }),
      })
    );
    expect(resetRes.status).toBe(200);
    const resetBody = await resetRes.json();
    expect(resetBody.status).toBe("ok");
    expect(resetBody.account.id).toBe(user.id);
    expect(resetBody.sessionToken).toBeTruthy();

    // Prior Web cookie and Mobile Bearer token are now revoked (401)
    const oldWebMe = await meRoute(
      new Request("http://localhost/api/auth/me", { headers: { Cookie: oldCookie } })
    );
    expect(oldWebMe.status).toBe(401);

    const oldMobMe = await meRoute(
      new Request("http://localhost/api/auth/me", {
        headers: { Authorization: `Bearer ${oldMobileToken}` },
      })
    );
    expect(oldMobMe.status).toBe(401);

    // Fresh session issued by reset works (200)
    const newMobMe = await meRoute(
      new Request("http://localhost/api/auth/me", {
        headers: { Authorization: `Bearer ${resetBody.sessionToken}` },
      })
    );
    expect(newMobMe.status).toBe(200);

    // Old password rejected, new password accepted
    const oldPassLogin = await loginRoute(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.4" },
        body: JSON.stringify({ phone: "+251911770001", password: "OldPassword123!" }),
      })
    );
    expect(oldPassLogin.status).toBe(401);

    const newPassLogin = await loginRoute(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.5" },
        body: JSON.stringify({ phone: "+251911770001", password: "NewSecurePassword456!" }),
      })
    );
    expect(newPassLogin.status).toBe(200);

    // OTP cannot be reused
    const reuseRes = await resetPasswordRoute(
      new Request("http://localhost/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.6" },
        body: JSON.stringify({
          phone: "+251911770001",
          code: sent[0].code,
          newPassword: "AnotherPassword789!",
        }),
      })
    );
    expect(reuseRes.status).toBe(400);
  });

  it("prevents phone enumeration, locks OTP after 5 wrong guesses, and supersedes prior OTP on resend", async () => {
    const sent: OtpDeliveryInput[] = [];
    setOtpDeliveryAdapterForTests({
      async sendPasswordResetOtp(input) {
        sent.push(input);
        return { delivered: true, channel: "telegram_bot" };
      },
    });

    await createAccountWithPassword({
      name: "Unlinked Vendor",
      phone: "+251911770002",
      role: "vendor",
      telegramId: null,
      password: "VendorPassword123!",
    });

    await createAccountWithPassword({
      name: "Linked User",
      phone: "+251911770003",
      role: "user",
      telegramId: "900003",
      password: "UserPassword123!",
    });

    // Unknown phone & unlinked phone return identical generic 200 and do not deliver codes
    const rUnknown = await forgotPasswordRoute(
      new Request("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.1.1" },
        body: JSON.stringify({ phone: "+251911999999" }),
      })
    );
    const bUnknown = await rUnknown.json();

    const rUnlinked = await forgotPasswordRoute(
      new Request("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.1.2" },
        body: JSON.stringify({ phone: "+251911770002" }),
      })
    );
    const bUnlinked = await rUnlinked.json();

    expect(rUnknown.status).toBe(200);
    expect(rUnlinked.status).toBe(200);
    expect(bUnknown).toEqual(bUnlinked);
    expect(sent).toHaveLength(0);

    // Request OTP #1, then resend OTP #2 -> OTP #1 is invalidated
    await forgotPasswordRoute(
      new Request("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.1.3" },
        body: JSON.stringify({ phone: "+251911770003" }),
      })
    );
    await forgotPasswordRoute(
      new Request("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.1.4" },
        body: JSON.stringify({ phone: "+251911770003" }),
      })
    );
    expect(sent).toHaveLength(2);
    const firstCode = sent[0].code;
    const secondCode = sent[1].code;

    // Superseded first code fails (counts as attempt 1 of 5 unless equal by 1e-6 chance)
    const wrongCode = firstCode === secondCode ? "000000" : firstCode;
    for (let i = 0; i < 5; i += 1) {
      const failRes = await resetPasswordRoute(
        new Request("http://localhost/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": `10.0.2.${i + 1}` },
          body: JSON.stringify({
            phone: "+251911770003",
            code: wrongCode === secondCode ? "111111" : wrongCode,
            newPassword: "LockedOutPassword99!",
          }),
        })
      );
      expect(failRes.status).toBe(400);
    }

    // Even the real secondCode is now locked out after 5 bad guesses
    const lockedRes = await resetPasswordRoute(
      new Request("http://localhost/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.2.99" },
        body: JSON.stringify({
          phone: "+251911770003",
          code: secondCode,
          newPassword: "ShouldFailLocked99!",
        }),
      })
    );
    expect(lockedRes.status).toBe(400);
    expect((await lockedRes.json()).error).toMatch(/locked/i);
  });

  it("keeps the 5-attempt OTP cap when wrong guesses arrive in parallel", async () => {
    const sent: OtpDeliveryInput[] = [];
    setOtpDeliveryAdapterForTests({
      async sendPasswordResetOtp(input) {
        sent.push(input);
        return { delivered: true, channel: "telegram_bot" };
      },
    });
    await createAccountWithPassword({
      name: "Parallel Guess User",
      phone: "+251911770009",
      role: "user",
      telegramId: "900009",
      password: "UserPassword123!",
    });
    await forgotPasswordRoute(
      new Request("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.9.1" },
        body: JSON.stringify({ phone: "+251911770009" }),
      })
    );
    const realCode = sent[0].code;
    const wrong = realCode === "000000" ? "111111" : "000000";

    // 20 concurrent wrong guesses from different IPs.
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        resetPasswordRoute(
          new Request("http://localhost/api/auth/reset-password", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-forwarded-for": `10.0.10.${i + 1}` },
            body: JSON.stringify({ phone: "+251911770009", code: wrong, newPassword: "Nope12345678!" }),
          })
        )
      )
    );

    const [owner] = await testDb.db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.phone, "+251911770009"))
      .limit(1);
    const [row] = await testDb.db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.accountId, owner.id))
      .orderBy(desc(passwordResetTokens.createdAt))
      .limit(1);
    expect(row.attemptCount).toBeLessThanOrEqual(row.maxAttempts);
    expect(row.invalidatedAt).not.toBeNull();

    // The real code no longer works once the cap is reached.
    const realRes = await resetPasswordRoute(
      new Request("http://localhost/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.9.99" },
        body: JSON.stringify({ phone: "+251911770009", code: realCode, newPassword: "Nope12345678!" }),
      })
    );
    expect(realRes.status).toBe(400);
  });

  it("issues Admin-assisted 15-min reset links with strict RBAC, consumes once, and preserves ops/super admin chat visibility", async () => {
    const db = testDb.db;
    const superAdmin = await createAccountWithPassword({
      name: "Super Admin",
      phone: "+251911770010",
      role: "super_admin",
      password: "SuperPassword123!",
    });
    const opsAdmin = await createAccountWithPassword({
      name: "Ops Concierge",
      phone: "+251911770011",
      role: "ops_admin",
      password: "OpsPassword123!",
    });
    const manager = await createAccountWithPassword({
      name: "Venue Owner",
      phone: "+251911770012",
      role: "venue_manager",
      password: "ManagerPassword123!",
    });
    const vendorOwner = await createAccountWithPassword({
      name: "Decor Vendor",
      phone: "+251911770013",
      role: "vendor",
      password: "VendorPassword123!",
    });
    const customer = await createAccountWithPassword({
      name: "Chat Customer",
      phone: "+251911770014",
      role: "user",
      password: "CustomerPassword123!",
    });

    const superSession = await createSession(superAdmin.id);
    const opsSession = await createSession(opsAdmin.id);
    const customerSession = await createSession(customer.id);

    // Seed a vendor inquiry + message to confirm chat moderation visibility stays intact
    const [vendor] = await db
      .insert(vendors)
      .values({
        ownerId: vendorOwner.id,
        name: "Zema Decor",
        category: "decor",
        status: "active",
        applicationStatus: "approved",
        verified: true,
      })
      .returning();

    const [inquiry] = await db
      .insert(vendorInquiries)
      .values({
        vendorId: vendor.id,
        customerId: customer.id,
        detail: "Can we discuss setup pricing?",
      })
      .returning();

    await db.insert(vendorInquiryMessages).values({
      inquiryId: inquiry.id,
      senderId: vendorOwner.id,
      content: "Sure, full setup package is 85,000 ETB.",
    });

    // ops_admin CANNOT issue link for ops_admin or super_admin
    const opsToOps = await issueResetLinkByIdRoute(
      new Request(`http://localhost/api/admin/accounts/${opsAdmin.id}/reset-link`, {
        method: "POST",
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${opsSession.sessionToken}` },
      }),
      { params: Promise.resolve({ id: opsAdmin.id }) }
    );
    expect(opsToOps.status).toBe(403);

    const opsToSuper = await issueResetLinkByIdRoute(
      new Request(`http://localhost/api/admin/accounts/${superAdmin.id}/reset-link`, {
        method: "POST",
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${opsSession.sessionToken}` },
      }),
      { params: Promise.resolve({ id: superAdmin.id }) }
    );
    expect(opsToSuper.status).toBe(403);

    // Customer CANNOT issue reset link
    const custTry = await issueResetLinkByIdRoute(
      new Request(`http://localhost/api/admin/accounts/${manager.id}/reset-link`, {
        method: "POST",
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${customerSession.sessionToken}` },
      }),
      { params: Promise.resolve({ id: manager.id }) }
    );
    expect(custTry.status).toBe(403);

    // ops_admin CAN issue link for vendorOwner by ID and venue_manager by phone
    const opsToVendorRes = await issueResetLinkByIdRoute(
      new Request(`http://localhost/api/admin/accounts/${vendorOwner.id}/reset-link`, {
        method: "POST",
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${opsSession.sessionToken}` },
      }),
      { params: Promise.resolve({ id: vendorOwner.id }) }
    );
    expect(opsToVendorRes.status).toBe(201);
    const linkData = await opsToVendorRes.json();
    expect(linkData.token).toBeTruthy();
    expect(linkData.resetUrl).toContain(`/reset-password?token=${encodeURIComponent(linkData.token)}`);

    const opsToMgrPhone = await issueResetLinkByPhoneRoute(
      new Request("http://localhost/api/admin/accounts/reset-link", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: `${SESSION_COOKIE_NAME}=${opsSession.sessionToken}`,
        },
        body: JSON.stringify({ phone: "0911770012" }),
      })
    );
    expect(opsToMgrPhone.status).toBe(201);

    // super_admin CAN issue reset link for ops_admin
    const superToOps = await issueResetLinkByIdRoute(
      new Request(`http://localhost/api/admin/accounts/${opsAdmin.id}/reset-link`, {
        method: "POST",
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${superSession.sessionToken}` },
      }),
      { params: Promise.resolve({ id: opsAdmin.id }) }
    );
    expect(superToOps.status).toBe(201);

    // Validate GET /api/auth/reset-password?token=...
    const checkLink = await validateResetLinkRoute(
      new Request(`http://localhost/api/auth/reset-password?token=${encodeURIComponent(linkData.token)}`)
    );
    expect(checkLink.status).toBe(200);
    expect((await checkLink.json()).account.id).toBe(vendorOwner.id);

    // Reset vendorOwner password via link token
    const completeLink = await resetPasswordRoute(
      new Request("http://localhost/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.3.1" },
        body: JSON.stringify({ token: linkData.token, newPassword: "VendorUpdated999!" }),
      })
    );
    expect(completeLink.status).toBe(200);

    // Link token cannot be reused
    const recheckLink = await validateResetLinkRoute(
      new Request(`http://localhost/api/auth/reset-password?token=${encodeURIComponent(linkData.token)}`)
    );
    expect(recheckLink.status).toBe(400);

    // Audit log recorded admin_password_reset_link_issued
    const [auditRow] = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.targetId, vendorOwner.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(1);
    expect(auditRow).toBeTruthy();

    // Ops & Super Admin chat inspection still shows full vendor message history after password reset
    const chatsRes = await listAdminChatsRoute(
      new Request(`http://localhost/api/admin/moderation/chats?threadType=vendor`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${opsSession.sessionToken}` },
      })
    );
    expect(chatsRes.status).toBe(200);
    const chatsBody = await chatsRes.json();
    const vendorThread = chatsBody.threads.find((t: any) => t.threadId === inquiry.id);
    expect(vendorThread).toBeTruthy();
    expect(vendorThread.messages.some((m: any) => m.content.includes("85,000 ETB"))).toBe(true);
  });

  it("supports logged-in change-password and /tg Mini App initData password reset", async () => {
    const botToken = "123456:TEST_TELEGRAM_BOT_TOKEN";
    vi.stubEnv("TELEGRAM_BOT_TOKEN", botToken);

    const tgUser = await createAccount({
      name: "Mini App Owner",
      phone: "+251911770015",
      role: "user",
      telegramId: "900015",
    });

    // Reset password passwordlessly using verified /tg initData
    const validInitData = signTelegramInitData(botToken, {
      id: 900015,
      first_name: "Mini",
      last_name: "Owner",
    });

    const staleSession = await createSession(tgUser.id);
    const tgResetRes = await tgResetPasswordRoute(
      new Request("http://localhost/api/auth/telegram/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.4.1" },
        body: JSON.stringify({
          initData: validInitData,
          newPassword: "MiniAppPassword1!",
        }),
      })
    );
    expect(tgResetRes.status).toBe(200);
    const freshCookie = extractSessionCookie(tgResetRes.headers.get("set-cookie"));

    // Stale session is revoked
    const staleMe = await meRoute(
      new Request("http://localhost/api/auth/me", {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${staleSession.sessionToken}` },
      })
    );
    expect(staleMe.status).toBe(401);

    // Tampered initData rejected
    const badInit = await tgResetPasswordRoute(
      new Request("http://localhost/api/auth/telegram/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.4.2" },
        body: JSON.stringify({
          initData: `${validInitData}tampered`,
          newPassword: "EvilPassword999!",
        }),
      })
    );
    expect(badInit.status).toBe(400);

    // Logged-in Change Password rejects wrong currentPassword (400)
    const badChange = await changePasswordRoute(
      new Request("http://localhost/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: freshCookie },
        body: JSON.stringify({
          currentPassword: "WrongCurrentPassword!",
          newPassword: "RotatedPassword2!",
        }),
      })
    );
    expect(badChange.status).toBe(400);

    // Logged-in Change Password succeeds, rotates session, and revokes prior session
    const goodChange = await changePasswordRoute(
      new Request("http://localhost/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: freshCookie },
        body: JSON.stringify({
          currentPassword: "MiniAppPassword1!",
          newPassword: "RotatedPassword2!",
        }),
      })
    );
    expect(goodChange.status).toBe(200);
    const rotatedCookie = extractSessionCookie(goodChange.headers.get("set-cookie"));
    expect(rotatedCookie).not.toBe(freshCookie);

    const oldAfterChange = await meRoute(
      new Request("http://localhost/api/auth/me", { headers: { Cookie: freshCookie } })
    );
    expect(oldAfterChange.status).toBe(401);

    const newAfterChange = await meRoute(
      new Request("http://localhost/api/auth/me", { headers: { Cookie: rotatedCookie } })
    );
    expect(newAfterChange.status).toBe(200);
  });
});
