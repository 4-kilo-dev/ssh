import { eq } from "drizzle-orm";
import { getDb } from "../../../db/client";
import { accounts } from "../../../db/schema";
import { normalizeOwnedReceiptUrl } from "../../../storage/receipt-url";
import { getPlatformSettings } from "../settings";
import { type SubmitPaymentInput, type SubmitPaymentResult } from "./shared";
import { submitBookingPayment } from "./submit-booking-payment";
import { submitPlatformB2bPayment } from "./submit-platform-payment";
import { submitVendorPayment } from "./submit-vendor-payment";

export async function submitPaymentTransaction(
  input: SubmitPaymentInput
): Promise<SubmitPaymentResult> {
  const receiptImageUrl = normalizeOwnedReceiptUrl(input.receiptImageUrl, input.callerId);
  const db = getDb();
  const [caller] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, input.callerId))
    .limit(1);

  if (!caller) {
    throw new Error("Caller account not found");
  }

  const settings = await getPlatformSettings();
  const now = new Date();
  const verificationDueAt = new Date(
    now.getTime() + (settings.paymentVerificationSlaHours ?? 24) * 3600_000
  );

  // 1. Customer direct payment for a Venue Booking
  if (input.purpose === "booking_deposit" || input.purpose === "booking_balance") {
    return submitBookingPayment({ input, receiptImageUrl, now, verificationDueAt });
  }

  // 2. Customer direct payment for a Vendor Deal
  if (input.purpose === "vendor_deal_payment") {
    return submitVendorPayment({ input, receiptImageUrl, now, verificationDueAt });
  }

  // 3. Partner-to-Platform B2B payments (credit_topup, annual_subscription, premium_boost)
  return submitPlatformB2bPayment({ input, caller, settings, receiptImageUrl });
}
