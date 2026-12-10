import { createHmac, timingSafeEqual } from "node:crypto";
import { getAuthSecret } from "./secret";

export interface WsTicketPayload {
  accountId: string;
  allowedChannels: string[];
  exp: number;
}

export const DEFAULT_WS_TICKET_TTL_MS = 60_000;

function getWsSecret(): string {
  const dedicated = process.env.WS_SECRET?.trim();
  if (dedicated && dedicated.length > 0) {
    return dedicated;
  }
  return getAuthSecret();
}

export function signWsTicket(payload: WsTicketPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = createHmac("sha256", getWsSecret()).update(encoded).digest("hex");
  return `${encoded}.${signature}`;
}

export function verifyWsTicket(token: string): WsTicketPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;

  const [encoded, signature] = parts;
  if (!/^[0-9a-f]+$/i.test(signature) || signature.length !== 64) {
    return null;
  }

  const expectedHex = createHmac("sha256", getWsSecret()).update(encoded).digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const receivedBuf = Buffer.from(signature.toLowerCase(), "hex");
  if (expectedBuf.length !== receivedBuf.length || expectedBuf.length === 0) {
    return null;
  }
  if (!timingSafeEqual(expectedBuf, receivedBuf)) {
    return null;
  }

  try {
    const raw = Buffer.from(encoded, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as Partial<WsTicketPayload>;
    if (
      !parsed ||
      typeof parsed.accountId !== "string" ||
      !parsed.accountId ||
      !Array.isArray(parsed.allowedChannels) ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }

    const allowedChannels = parsed.allowedChannels.filter(
      (ch): ch is string => typeof ch === "string" && ch.length > 0
    );

    return {
      accountId: parsed.accountId,
      allowedChannels,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}
