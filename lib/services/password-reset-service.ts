import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { and, desc, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  accounts,
  credentials,
  passwordResetTokens,
  type Account,
  type PasswordResetChannel,
} from "@/lib/db/schema";
import { HttpError } from "@/lib/auth/http-error";
import { deliverPasswordResetOtp } from "@/lib/auth/otp-delivery";
import { verifyPassword } from "@/lib/auth/password";
import { signTokenPayload, verifyTokenSignature } from "@/lib/auth/secret";
import { revokeAllAccountSessions } from "@/lib/auth/session";
import { verifyTelegramInitData } from "@/lib/auth/telegram";
import { normalizeEthiopianPhone } from "@/lib/phone";
import {
  getAccountById,
  getAccountByPhone,
  getAccountByTelegramId,
  setPassword,
} from "@/lib/services/account-service";
import { logAuditEvent } from "@/lib/services/audit-service";

export const OTP_TTL_MINUTES = 10;
export const ADMIN_LINK_TTL_MINUTES = 15;
export const OTP_MAX_ATTEMPTS = 5;

function validateNewPassword(rawPassword: unknown): string {
  if (typeof rawPassword !== "string" || rawPassword.length < 8) {
    throw new HttpError(400, "Password must be at least 8 characters");
  }
  return rawPassword;
}

function buildOtpHash(tokenId: string, code: string): string {
  return signTokenPayload(`otp:${tokenId}:${code}`);
}

function verifyOtpHash(tokenId: string, code: string, codeHash: string): boolean {
  return verifyTokenSignature(`otp:${tokenId}:${code}`, codeHash);
}

/**
 * Self-service Forgot Password (Step 1): generates a 6-digit single-use OTP
 * and delivers it via Telegram Gateway (when configured) or Telegram Bot DM.
 * Always returns `{ accepted: true }` to avoid leaking which phones exist.
 */
export async function requestPasswordResetOtp(
  rawPhone: string
): Promise<{ accepted: true; delivered: boolean; channel?: PasswordResetChannel }> {
  const normalizedPhone = normalizeEthiopianPhone(rawPhone);
  if (!normalizedPhone) {
    return { accepted: true, delivered: false };
  }

  const account = await getAccountByPhone(normalizedPhone);
  if (!account || !account.isActive) {
    return { accepted: true, delivered: false };
  }

  const gatewayConfigured = Boolean(process.env.TELEGRAM_GATEWAY_TOKEN?.trim());
  if (!gatewayConfigured && !account.telegramId) {
    return { accepted: true, delivered: false };
  }

  const db = getDb();
  const now = new Date();
  const tokenId = randomUUID();
  const code = String(randomInt(100000, 1000000));
  const codeHash = buildOtpHash(tokenId, code);
  const expiresAt = new Date(now.getTime() + OTP_TTL_MINUTES * 60_000);
  const initialChannel: PasswordResetChannel = gatewayConfigured
    ? "telegram_gateway"
    : "telegram_bot";

  await db.transaction(async (tx) => {
    await tx
      .update(passwordResetTokens)
      .set({ invalidatedAt: now })
      .where(
        and(
          eq(passwordResetTokens.accountId, account.id),
          isNull(passwordResetTokens.usedAt),
          isNull(passwordResetTokens.invalidatedAt)
        )
      );

    await tx.insert(passwordResetTokens).values({
      id: tokenId,
      accountId: account.id,
      channel: initialChannel,
      codeHash,
      attemptCount: 0,
      maxAttempts: OTP_MAX_ATTEMPTS,
      expiresAt,
    });
  });

  const delivery = await deliverPasswordResetOtp({
    phone: account.phone,
    telegramId: account.telegramId,
    code,
    expiresMinutes: OTP_TTL_MINUTES,
    accountName: account.name,
  });

  if (!delivery.delivered) {
    await db
      .update(passwordResetTokens)
      .set({ invalidatedAt: new Date() })
      .where(eq(passwordResetTokens.id, tokenId));
    return { accepted: true, delivered: false };
  }

  if (delivery.channel !== initialChannel) {
    await db
      .update(passwordResetTokens)
      .set({ channel: delivery.channel })
      .where(eq(passwordResetTokens.id, tokenId));
  }

  await logAuditEvent({
    actorId: account.id,
    action: "password_reset_otp_requested",
    targetType: "account",
    targetId: account.id,
    metadata: { channel: delivery.channel },
  });

  return { accepted: true, delivered: true, channel: delivery.channel };
}

/**
 * Self-service Forgot Password (Step 2): verifies the 6-digit OTP and resets the password.
 * Locks the code after 5 wrong guesses and revokes all existing sessions upon success.
 */
export async function resetPasswordWithOtp(input: {
  phone: string;
  code: string;
  newPassword: string;
}): Promise<Account> {
  const newPassword = validateNewPassword(input.newPassword);
  const normalizedPhone = normalizeEthiopianPhone(input.phone);
  const trimmedCode = typeof input.code === "string" ? input.code.trim() : "";

  if (!normalizedPhone || !/^\d{6}$/.test(trimmedCode)) {
    throw new HttpError(400, "Invalid or expired reset code.");
  }

  const account = await getAccountByPhone(normalizedPhone);
  if (!account || !account.isActive) {
    throw new HttpError(400, "Invalid or expired reset code.");
  }

  const db = getDb();
  const now = new Date();

  const [row] = await db
    .select()
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.accountId, account.id),
        isNotNull(passwordResetTokens.codeHash),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, now)
      )
    )
    .orderBy(desc(passwordResetTokens.createdAt))
    .limit(1);

  if (!row || !row.codeHash) {
    throw new HttpError(400, "Invalid or expired reset code.");
  }

  if (row.attemptCount >= row.maxAttempts) {
    if (!row.invalidatedAt) {
      await db
        .update(passwordResetTokens)
        .set({ invalidatedAt: now })
        .where(eq(passwordResetTokens.id, row.id));
    }
    throw new HttpError(
      400,
      "Reset code locked after too many failed attempts. Please request a new code."
    );
  }

  if (row.invalidatedAt) {
    throw new HttpError(400, "Invalid or expired reset code.");
  }

  // Reserve one attempt atomically before checking the code. Concurrent guesses
  // each take their own slot, so the attempt cap holds even under parallel requests.
  const [reserved] = await db
    .update(passwordResetTokens)
    .set({ attemptCount: sql`${passwordResetTokens.attemptCount} + 1` })
    .where(
      and(
        eq(passwordResetTokens.id, row.id),
        sql`${passwordResetTokens.attemptCount} < ${passwordResetTokens.maxAttempts}`,
        isNull(passwordResetTokens.usedAt),
        isNull(passwordResetTokens.invalidatedAt)
      )
    )
    .returning({
      attemptCount: passwordResetTokens.attemptCount,
      maxAttempts: passwordResetTokens.maxAttempts,
    });

  if (!reserved) {
    throw new HttpError(
      400,
      "Reset code locked after too many failed attempts. Please request a new code."
    );
  }

  if (!verifyOtpHash(row.id, trimmedCode, row.codeHash)) {
    const locked = reserved.attemptCount >= reserved.maxAttempts;
    if (locked) {
      await db
        .update(passwordResetTokens)
        .set({ invalidatedAt: now })
        .where(eq(passwordResetTokens.id, row.id));
    }

    throw new HttpError(
      400,
      locked
        ? "Reset code locked after too many failed attempts. Please request a new code."
        : "Invalid or expired reset code."
    );
  }

  const [consumed] = await db
    .update(passwordResetTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(passwordResetTokens.id, row.id),
        isNull(passwordResetTokens.usedAt),
        isNull(passwordResetTokens.invalidatedAt),
        gt(passwordResetTokens.expiresAt, now)
      )
    )
    .returning();

  if (!consumed) {
    throw new HttpError(400, "Reset code has already been used or expired.");
  }

  await setPassword(account.id, newPassword);
  await revokeAllAccountSessions(account.id);

  await logAuditEvent({
    actorId: account.id,
    action: "password_reset_completed",
    targetType: "account",
    targetId: account.id,
    metadata: { channel: row.channel },
  });

  return account;
}

export interface ValidateResetLinkResult {
  valid: boolean;
  account?: { id: string; name: string; phone: string; role: Account["role"] };
  reason?: string;
}

/**
 * Validates an Admin-issued one-time password reset link token without consuming it.
 */
export async function validatePasswordResetLinkToken(
  token: string
): Promise<ValidateResetLinkResult> {
  if (!token || typeof token !== "string" || !token.includes("_")) {
    return { valid: false, reason: "Invalid or malformed reset link" };
  }

  const parts = token.split("_");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: "Invalid or malformed reset link" };
  }

  const [rawBytes, signature] = parts;
  if (!verifyTokenSignature(`reset-link:${rawBytes}`, signature)) {
    return { valid: false, reason: "Invalid reset link signature" };
  }

  const db = getDb();
  const [row] = await db
    .select()
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.linkToken, token))
    .limit(1);

  if (!row) {
    return { valid: false, reason: "Reset link not found" };
  }
  if (row.usedAt) {
    return { valid: false, reason: "Reset link has already been used" };
  }
  if (row.invalidatedAt) {
    return { valid: false, reason: "Reset link has been superseded by a newer request" };
  }
  if (new Date() > row.expiresAt) {
    return { valid: false, reason: "Reset link has expired" };
  }

  const account = await getAccountById(row.accountId);
  if (!account || !account.isActive) {
    return { valid: false, reason: "Target account is inactive or unavailable" };
  }

  return {
    valid: true,
    account: {
      id: account.id,
      name: account.name,
      phone: account.phone,
      role: account.role,
    },
  };
}

/**
 * Completes an Admin-assisted one-time link password reset and revokes all prior sessions.
 */
export async function resetPasswordWithLinkToken(input: {
  token: string;
  newPassword: string;
}): Promise<Account> {
  const newPassword = validateNewPassword(input.newPassword);
  const validation = await validatePasswordResetLinkToken(input.token);
  if (!validation.valid || !validation.account) {
    throw new HttpError(400, validation.reason ?? "Invalid or expired reset link");
  }

  const db = getDb();
  const now = new Date();
  const [consumed] = await db
    .update(passwordResetTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(passwordResetTokens.linkToken, input.token),
        isNull(passwordResetTokens.usedAt),
        isNull(passwordResetTokens.invalidatedAt),
        gt(passwordResetTokens.expiresAt, now)
      )
    )
    .returning();

  if (!consumed) {
    throw new HttpError(400, "Reset link has already been used or expired");
  }

  const account = await getAccountById(consumed.accountId);
  if (!account || !account.isActive) {
    throw new HttpError(403, "Account is inactive");
  }

  await setPassword(account.id, newPassword);
  await revokeAllAccountSessions(account.id);

  await logAuditEvent({
    actorId: account.id,
    action: "password_reset_completed",
    targetType: "account",
    targetId: account.id,
    metadata: {
      channel: "admin_assisted",
      issuedByAccountId: consumed.issuedByAccountId ?? null,
    },
  });

  return account;
}

const OPS_ALLOWED_TARGET_ROLES = new Set<Account["role"]>([
  "user",
  "venue_manager",
  "vendor",
]);

/**
 * Issues a single-use 15-minute reset link on behalf of a verified caller (`ops_admin` / `super_admin`).
 * Staff never view or set passwords; the target user sets their own password via the link.
 */
export async function issueAdminPasswordResetLink(input: {
  callerId: string;
  targetAccountId?: string;
  targetPhone?: string;
}): Promise<{
  token: string;
  resetPath: string;
  expiresAt: Date;
  targetAccount: { id: string; name: string; phone: string; role: Account["role"] };
}> {
  const caller = await getAccountById(input.callerId);
  if (!caller || !caller.isActive) {
    throw new HttpError(401, "Unauthorized");
  }
  if (caller.role !== "super_admin" && caller.role !== "ops_admin") {
    throw new HttpError(403, "Forbidden: only platform admins can issue reset links");
  }

  let target: Account | null = null;
  if (input.targetAccountId?.trim()) {
    target = await getAccountById(input.targetAccountId.trim());
  } else if (input.targetPhone?.trim()) {
    target = await getAccountByPhone(input.targetPhone.trim());
  } else {
    throw new HttpError(400, "targetAccountId or phone is required");
  }

  if (!target) {
    throw new HttpError(404, "Target account not found");
  }
  if (!target.isActive) {
    throw new HttpError(400, "Cannot issue a reset link for a deactivated account");
  }

  if (caller.role === "ops_admin" && !OPS_ALLOWED_TARGET_ROLES.has(target.role)) {
    throw new HttpError(
      403,
      "Forbidden: ops_admin can only issue reset links for customers, venue managers, or vendors"
    );
  }
  if (caller.role === "super_admin" && target.role === "super_admin") {
    throw new HttpError(
      403,
      "Forbidden: super_admin accounts must use self-service Telegram OTP reset"
    );
  }

  const db = getDb();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ADMIN_LINK_TTL_MINUTES * 60_000);
  const rawBytes = randomBytes(24).toString("hex");
  const signature = signTokenPayload(`reset-link:${rawBytes}`);
  const linkToken = `${rawBytes}_${signature}`;

  await db.transaction(async (tx) => {
    await tx
      .update(passwordResetTokens)
      .set({ invalidatedAt: now })
      .where(
        and(
          eq(passwordResetTokens.accountId, target.id),
          isNull(passwordResetTokens.usedAt),
          isNull(passwordResetTokens.invalidatedAt)
        )
      );

    await tx.insert(passwordResetTokens).values({
      accountId: target.id,
      channel: "admin_assisted",
      linkToken,
      attemptCount: 0,
      maxAttempts: 1,
      issuedByAccountId: caller.id,
      expiresAt,
    });
  });

  await logAuditEvent({
    actorId: caller.id,
    action: "admin_password_reset_link_issued",
    targetType: "account",
    targetId: target.id,
    metadata: {
      callerRole: caller.role,
      targetRole: target.role,
      expiresAt: expiresAt.toISOString(),
    },
  });

  return {
    token: linkToken,
    resetPath: `/reset-password?token=${encodeURIComponent(linkToken)}`,
    expiresAt,
    targetAccount: {
      id: target.id,
      name: target.name,
      phone: target.phone,
      role: target.role,
    },
  };
}

/**
 * Logged-in password rotation for Web and Mobile sessions.
 */
export async function changeAccountPassword(input: {
  accountId: string;
  currentPassword: string;
  newPassword: string;
}): Promise<Account> {
  if (typeof input.currentPassword !== "string" || !input.currentPassword) {
    throw new HttpError(400, "Current password is required");
  }
  const newPassword = validateNewPassword(input.newPassword);
  if (input.currentPassword === newPassword) {
    throw new HttpError(400, "New password must differ from your current password");
  }

  const account = await getAccountById(input.accountId);
  if (!account) {
    throw new HttpError(404, "Account not found");
  }
  if (!account.isActive) {
    throw new HttpError(403, "Account is inactive");
  }

  const db = getDb();
  const [cred] = await db
    .select()
    .from(credentials)
    .where(eq(credentials.accountId, account.id))
    .limit(1);

  if (!cred || !(await verifyPassword(input.currentPassword, cred.passwordHash))) {
    throw new HttpError(400, "Current password is incorrect");
  }

  await setPassword(account.id, newPassword);
  await revokeAllAccountSessions(account.id);

  await logAuditEvent({
    actorId: account.id,
    action: "password_changed",
    targetType: "account",
    targetId: account.id,
    metadata: {},
  });

  return account;
}

/**
 * Passwordless web+mobile password reset for users authenticated inside `/tg`
 * via cryptographically verified Telegram Mini App initData.
 */
export async function resetPasswordViaTelegramInitData(input: {
  initData: string;
  newPassword: string;
}): Promise<Account> {
  if (!input.initData || typeof input.initData !== "string") {
    throw new HttpError(400, "Telegram verification payload is required");
  }
  const newPassword = validateNewPassword(input.newPassword);

  let tgUser;
  try {
    tgUser = verifyTelegramInitData(input.initData);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid Telegram authentication payload";
    throw new HttpError(msg.includes("not configured") ? 503 : 400, msg);
  }

  const account = await getAccountByTelegramId(String(tgUser.id));
  if (!account) {
    throw new HttpError(404, "No Addis Gathering account linked to this Telegram profile");
  }
  if (!account.isActive) {
    throw new HttpError(403, "Account is inactive");
  }

  await setPassword(account.id, newPassword);
  await revokeAllAccountSessions(account.id);

  await logAuditEvent({
    actorId: account.id,
    action: "telegram_miniapp_password_reset",
    targetType: "account",
    targetId: account.id,
    metadata: { telegramId: String(tgUser.id) },
  });

  return account;
}
