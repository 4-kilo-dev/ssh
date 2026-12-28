import type { PasswordResetChannel } from "@/lib/db/schema";
import { escapeTelegramHtml, sendTelegramNotification } from "@/lib/telegram-bot";

export interface OtpDeliveryInput {
  phone: string;
  telegramId?: string | null;
  code: string;
  expiresMinutes: number;
  accountName?: string | null;
}

export interface OtpDeliveryResult {
  delivered: boolean;
  channel: Extract<PasswordResetChannel, "telegram_bot" | "telegram_gateway">;
  reason?: string;
}

export interface OtpDeliveryAdapter {
  sendPasswordResetOtp(input: OtpDeliveryInput): Promise<OtpDeliveryResult>;
}

let customTestAdapter: OtpDeliveryAdapter | null = null;

/**
 * Allows automated tests to capture OTP codes without making external Telegram HTTP calls.
 */
export function setOtpDeliveryAdapterForTests(adapter: OtpDeliveryAdapter | null): void {
  customTestAdapter = adapter;
}

export class TelegramBotOtpDelivery implements OtpDeliveryAdapter {
  async sendPasswordResetOtp(input: OtpDeliveryInput): Promise<OtpDeliveryResult> {
    if (!input.telegramId) {
      return {
        delivered: false,
        channel: "telegram_bot",
        reason: "No Telegram ID linked to this account",
      };
    }

    const greeting = input.accountName ? `Hello ${escapeTelegramHtml(input.accountName)},` : "Hello,";
    const text = [
      `<b>Addis Gathering — Password Reset Code</b>`,
      ``,
      greeting,
      `Your 6-digit password reset code is: <code>${escapeTelegramHtml(input.code)}</code>`,
      ``,
      `This code expires in ${input.expiresMinutes} minutes. If you did not request a reset, you can safely ignore this message.`,
    ].join("\n");

    const ok = await sendTelegramNotification(input.telegramId, text);
    return ok
      ? { delivered: true, channel: "telegram_bot" }
      : {
          delivered: false,
          channel: "telegram_bot",
          reason: "Unable to deliver via Telegram Bot",
        };
  }
}

export class TelegramGatewayOtpDelivery implements OtpDeliveryAdapter {
  async sendPasswordResetOtp(input: OtpDeliveryInput): Promise<OtpDeliveryResult> {
    const token = process.env.TELEGRAM_GATEWAY_TOKEN?.trim();
    if (!token) {
      return {
        delivered: false,
        channel: "telegram_gateway",
        reason: "TELEGRAM_GATEWAY_TOKEN is not configured",
      };
    }

    try {
      const response = await fetch("https://gatewayapi.telegram.org/sendVerificationMessage", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phone_number: input.phone,
          code: input.code,
          ttl: input.expiresMinutes * 60,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };

      if (!response.ok || !data.ok) {
        return {
          delivered: false,
          channel: "telegram_gateway",
          reason: data.error || `Gateway HTTP ${response.status}`,
        };
      }

      return { delivered: true, channel: "telegram_gateway" };
    } catch (err) {
      return {
        delivered: false,
        channel: "telegram_gateway",
        reason: err instanceof Error ? err.message : "Gateway request failed",
      };
    }
  }
}

const botAdapter = new TelegramBotOtpDelivery();
const gatewayAdapter = new TelegramGatewayOtpDelivery();

/**
 * Routes OTP delivery across active adapters:
 * 1. Test adapter (when registered in Vitest).
 * 2. Telegram Gateway API (when TELEGRAM_GATEWAY_TOKEN is set), falling back to the Bot if linked.
 * 3. Existing Telegram Bot DM when account.telegramId is linked.
 */
export async function deliverPasswordResetOtp(
  input: OtpDeliveryInput
): Promise<OtpDeliveryResult> {
  if (customTestAdapter) {
    return customTestAdapter.sendPasswordResetOtp(input);
  }

  if (process.env.TELEGRAM_GATEWAY_TOKEN?.trim()) {
    const gatewayRes = await gatewayAdapter.sendPasswordResetOtp(input);
    if (gatewayRes.delivered) {
      return gatewayRes;
    }
    if (input.telegramId) {
      return botAdapter.sendPasswordResetOtp(input);
    }
    return gatewayRes;
  }

  if (input.telegramId) {
    return botAdapter.sendPasswordResetOtp(input);
  }

  return {
    delivered: false,
    channel: "telegram_bot",
    reason: "No verified Telegram channel linked",
  };
}
