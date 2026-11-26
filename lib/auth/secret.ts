import { createHmac, timingSafeEqual } from "node:crypto";

const DEV_FALLBACK_SECRET = "dev_local_only_yabota_auth_secret_key";

/**
 * Resolves the HMAC signing secret dynamically at call time.
 * Fails loudly in production unless ALLOW_DEMO_AUTH=true is explicitly set.
 */
export function getAuthSecret(): string {
  const configured = process.env.AUTH_SECRET?.trim();
  if (configured && configured.length > 0) {
    return configured;
  }

  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_AUTH !== "true") {
    throw new Error("AUTH_SECRET environment variable must be configured in production");
  }

  return DEV_FALLBACK_SECRET;
}

/**
 * Generates a full 64-hex (256-bit) HMAC-SHA256 signature for a token payload.
 */
export function signTokenPayload(raw: string): string {
  return createHmac("sha256", getAuthSecret()).update(raw).digest("hex");
}

/**
 * Verifies an HMAC signature in constant time using `timingSafeEqual`.
 * Accepts both 64-hex (256-bit) signatures and legacy 16-hex (64-bit) dev signatures.
 */
export function verifyTokenSignature(raw: string, receivedSig: string): boolean {
  if (
    typeof receivedSig !== "string" ||
    !/^[0-9a-f]+$/i.test(receivedSig) ||
    (receivedSig.length !== 64 && receivedSig.length !== 16)
  ) {
    return false;
  }

  const fullHex = signTokenPayload(raw);
  const expectedHex = receivedSig.length === 16 ? fullHex.slice(0, 16) : fullHex;

  const expectedBuf = Buffer.from(expectedHex, "hex");
  const receivedBuf = Buffer.from(receivedSig.toLowerCase(), "hex");

  if (expectedBuf.length !== receivedBuf.length || expectedBuf.length === 0) {
    return false;
  }

  return timingSafeEqual(expectedBuf, receivedBuf);
}
