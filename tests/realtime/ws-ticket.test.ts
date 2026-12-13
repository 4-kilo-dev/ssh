import { describe, expect, it } from "vitest";
import { signWsTicket, verifyWsTicket } from "../../lib/auth/ws-ticket";

describe("WebSocket ticket signing & verification", () => {
  it("signs and verifies a valid ticket", () => {
    const exp = Date.now() + 60_000;
    const token = signWsTicket({
      accountId: "acc-123",
      allowedChannels: ["user:acc-123", "thread:venue:conv-456"],
      exp,
    });

    const verified = verifyWsTicket(token);
    expect(verified).toEqual({
      accountId: "acc-123",
      allowedChannels: ["user:acc-123", "thread:venue:conv-456"],
      exp,
    });
  });

  it("rejects expired tickets", () => {
    const token = signWsTicket({
      accountId: "acc-123",
      allowedChannels: ["user:acc-123"],
      exp: Date.now() - 1000,
    });

    expect(verifyWsTicket(token)).toBeNull();
  });

  it("rejects tampered payload or invalid signatures", () => {
    const token = signWsTicket({
      accountId: "acc-123",
      allowedChannels: ["user:acc-123"],
      exp: Date.now() + 60_000,
    });
    const [encoded, sig] = token.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        accountId: "acc-999",
        allowedChannels: ["user:acc-999"],
        exp: Date.now() + 60_000,
      }),
      "utf8"
    ).toString("base64url");

    expect(verifyWsTicket(`${tamperedPayload}.${sig}`)).toBeNull();
    expect(verifyWsTicket(`${encoded}.${"0".repeat(64)}`)).toBeNull();
    expect(verifyWsTicket("malformed")).toBeNull();
    expect(verifyWsTicket("")).toBeNull();
  });
});
