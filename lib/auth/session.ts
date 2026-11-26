/**
 * Server-side session management.
 *
 * Implements database-backed sessions with cryptographic signing and cookie helpers.
 * Designed for resilience:
 * - 30-day default session TTL so users in Telegram Mini Apps don't get logged out
 *   when stepping out of the app and returning.
 * - Tracks `lastSeenAt` to monitor session activity.
 */
import { getDb } from "@/lib/db/client";
import { sessions, accounts, type Session, type Account } from "@/lib/db/schema";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { signTokenPayload, verifyTokenSignature } from "./secret";

export const SESSION_COOKIE_NAME = "addisvenue_session";
const DEFAULT_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const LAST_SEEN_THROTTLE_MS = 60_000; // 60 seconds

export interface CreateSessionOptions {
  expiresInSeconds?: number;
  userAgent?: string;
}

export interface ValidateSessionResult {
  valid: boolean;
  account?: Account;
  session?: Session;
  reason?: string;
}

/**
 * Creates a signed server-side session for an account.
 */
export async function createSession(
  accountId: string,
  options?: CreateSessionOptions
): Promise<Session> {
  const db = getDb();
  const ttl = options?.expiresInSeconds ?? DEFAULT_SESSION_TTL_SECONDS;
  const expiresAt = new Date(Date.now() + ttl * 1000);

  // Generate 32 secure random bytes + HMAC signature
  const rawBytes = randomBytes(32).toString("hex");
  const signature = signTokenPayload(rawBytes);
  const sessionToken = `${rawBytes}.${signature}`;

  const [session] = await db
    .insert(sessions)
    .values({
      accountId,
      sessionToken,
      expiresAt,
      userAgent: options?.userAgent ?? null,
    })
    .returning();

  return session;
}

/**
 * Validates a session token, returning the authenticated account if valid.
 * Updates `lastSeenAt` to record activity.
 */
export async function validateSession(sessionToken: string): Promise<ValidateSessionResult> {
  if (!sessionToken || typeof sessionToken !== "string" || !sessionToken.includes(".")) {
    return { valid: false, reason: "Malformed session token" };
  }

  const parts = sessionToken.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: "Malformed session token" };
  }
  const [rawBytes, signature] = parts;
  if (!verifyTokenSignature(rawBytes, signature)) {
    return { valid: false, reason: "Invalid session signature" };
  }

  const db = getDb();

  // Query session joined with account
  const [row] = await db
    .select({
      session: sessions,
      account: accounts,
    })
    .from(sessions)
    .innerJoin(accounts, eq(sessions.accountId, accounts.id))
    .where(eq(sessions.sessionToken, sessionToken))
    .limit(1);

  if (!row) {
    return { valid: false, reason: "Session not found" };
  }

  const now = new Date();

  // Check expiration and prune stale row
  if (now > row.session.expiresAt) {
    await db.delete(sessions).where(eq(sessions.id, row.session.id));
    return { valid: false, reason: "Session expired" };
  }

  // Check account active state
  if (!row.account.isActive) {
    return { valid: false, reason: "Account inactive" };
  }

  // Throttle lastSeenAt writes to avoid write amplification on every GET
  if (now.getTime() - row.session.lastSeenAt.getTime() >= LAST_SEEN_THROTTLE_MS) {
    await db
      .update(sessions)
      .set({ lastSeenAt: now })
      .where(eq(sessions.id, row.session.id));
  }

  return {
    valid: true,
    account: row.account,
    session: row.session,
  };
}

/**
 * Revokes a single session (standard logout).
 */
export async function revokeSession(sessionToken: string): Promise<void> {
  const db = getDb();
  await db.delete(sessions).where(eq(sessions.sessionToken, sessionToken));
}

/**
 * Revokes all active sessions for a given account (e.g. security credential reset).
 */
export async function revokeAllAccountSessions(accountId: string): Promise<void> {
  const db = getDb();
  await db.delete(sessions).where(eq(sessions.accountId, accountId));
}

/**
 * Serializes a Set-Cookie header string for the session token.
 */
export function serializeSessionCookie(sessionToken: string, expiresAt: Date): string {
  const isProd = process.env.NODE_ENV === "production";
  const secure = isProd ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=${sessionToken}; Path=/; HttpOnly; SameSite=Lax; Expires=${expiresAt.toUTCString()}${secure}`;
}

/**
 * Serializes a Set-Cookie header string to clear/expire the session cookie.
 */
export function clearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

/**
 * Header a native (mobile) client sends so auth routes also return the session
 * token in the JSON body. Native apps cannot rely on HTTP-only cookies, so they
 * store the token securely on the device and send it back as a Bearer token.
 */
export const CLIENT_HEADER = "x-addisvenue-client";

/** True when the request comes from the native mobile app. */
export function isMobileClient(req: Request): boolean {
  return req.headers.get(CLIENT_HEADER) === "mobile";
}

/**
 * Extracts the session token from the request.
 * Order: `Authorization: Bearer <token>` (mobile app), then the session cookie (web).
 */
export function getSessionTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.get("authorization");
  if (authHeader) {
    const [scheme, value] = authHeader.trim().split(/\s+/, 2);
    if (scheme?.toLowerCase() === "bearer" && value) {
      return value;
    }
  }

  const cookieHeader = req.headers.get("cookie");
  if (!cookieHeader) return null;

  const match = cookieHeader
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));

  if (!match) return null;
  return match.slice(SESSION_COOKIE_NAME.length + 1);
}
