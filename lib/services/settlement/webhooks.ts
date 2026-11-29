import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  bookings,
  commissionLedger,
  paymentTransactions,
  platformSettings,
  venuePayouts,
  venues,
  type CommissionType,
  type PaymentTransaction,
} from "../../db/schema";
import { logAuditEvent } from "../audit-service";
import { getWebhookSecret } from "./helpers";

export function signGatewayWebhookPayload(rawBody: string): string {
  return crypto.createHmac("sha256", getWebhookSecret()).update(rawBody).digest("hex");
}

function verifyWebhookSignature(rawBody: string, signatureHeader: string | null): boolean {
  if (!signatureHeader) return false;
  const expected = signGatewayWebhookPayload(rawBody);
  const actualBuf = Buffer.from(signatureHeader.trim(), "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export interface ProcessWebhookInput {
  rawBody: string;
  signatureHeader: string | null;
}

export interface ProcessWebhookResult {
  idempotent: boolean;
  payment: PaymentTransaction;
}

export async function processGatewaySplitWebhook(
  input: ProcessWebhookInput
): Promise<ProcessWebhookResult> {
  if (!verifyWebhookSignature(input.rawBody, input.signatureHeader)) {
    throw new Error("Invalid webhook signature");
  }

  let payload: Record<string, any>;
  try {
    payload = JSON.parse(input.rawBody);
  } catch {
    throw new Error("Invalid webhook JSON payload");
  }

  const event = String(payload.event ?? "").trim();
  const referenceCode = typeof payload.referenceCode === "string" ? payload.referenceCode.trim() : "";
  const providerTxnId =
    typeof payload.providerTxnId === "string" && payload.providerTxnId.trim()
      ? payload.providerTxnId.trim()
      : null;

  if (!event || !referenceCode) {
    throw new Error("Webhook payload requires event and referenceCode");
  }

  const db = getDb();

  if (providerTxnId) {
    const [existingByTxn] = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.providerTxnId, providerTxnId))
      .limit(1);
    if (existingByTxn && existingByTxn.status === "succeeded") {
      return { idempotent: true, payment: existingByTxn };
    }
  }

  const [payment] = await db
    .select()
    .from(paymentTransactions)
    .where(eq(paymentTransactions.referenceCode, referenceCode))
    .limit(1);

  if (!payment) {
    throw new Error("Payment transaction not found for referenceCode");
  }

  if (payment.status === "succeeded") {
    return { idempotent: true, payment };
  }

  if (event === "charge.failed") {
    const [failed] = await db
      .update(paymentTransactions)
      .set({
        status: "rejected",
        providerTxnId: providerTxnId ?? payment.providerTxnId,
        rejectionReason: String(payload.reason ?? "Gateway charge failed"),
        rawWebhookPayload: payload,
        updatedAt: new Date(),
      })
      .where(eq(paymentTransactions.id, payment.id))
      .returning();

    await logAuditEvent({
      actorId: null,
      action: "payment.webhook_failed",
      targetType: "payment_transaction",
      targetId: payment.id,
      metadata: { referenceCode, providerTxnId },
    });

    return { idempotent: false, payment: failed };
  }

  if (event !== "charge.success") {
    throw new Error(`Unsupported webhook event '${event}'`);
  }

  if (payment.settlementMode !== "gateway_split") {
    throw new Error("Payment is not a gateway_split transaction");
  }

  const webhookAmount = Number(payload.amountEtb);
  if (!Number.isInteger(webhookAmount) || webhookAmount !== payment.amountEtb) {
    throw new Error("Webhook amountEtb mismatch");
  }

  const finalProviderTxnId = providerTxnId || `GW-${referenceCode}`;
  const now = new Date();

  const updated = await db.transaction(async (tx) => {
    const [fresh] = await tx
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.id, payment.id))
      .limit(1);

    if (!fresh || fresh.status === "succeeded") {
      return { idempotent: true, payment: fresh! };
    }

    const [settled] = await tx
      .update(paymentTransactions)
      .set({
        status: "succeeded",
        providerTxnId: finalProviderTxnId,
        verifiedAt: now,
        rawWebhookPayload: payload,
        updatedAt: now,
      })
      .where(eq(paymentTransactions.id, payment.id))
      .returning();

    if (payment.bookingId) {
      const [booking] = await tx
        .select()
        .from(bookings)
        .where(eq(bookings.id, payment.bookingId))
        .limit(1);

      if (booking) {
        const [venue] = await tx
          .select()
          .from(venues)
          .where(eq(venues.id, booking.venueId))
          .limit(1);

        const [settingsRow] = await tx
          .select()
          .from(platformSettings)
          .where(eq(platformSettings.id, "default"))
          .limit(1);

        const newPaid = booking.amountPaidEtb + payment.amountEtb;
        const shouldConfirm =
          booking.status === "requested" &&
          (booking.depositRequiredEtb === 0 || newPaid >= booking.depositRequiredEtb);

        await tx
          .update(bookings)
          .set({
            amountPaidEtb: newPaid,
            settlementModeSnapshot: "gateway_split",
            status: shouldConfirm ? "confirmed" : booking.status,
            updatedAt: now,
          })
          .where(eq(bookings.id, booking.id));

        const effCommissionType: CommissionType =
          venue?.commissionTypeOverride ?? settingsRow?.defaultCommissionType ?? "percentage";
        const effCommissionValue: number =
          venue?.commissionValueOverride ?? settingsRow?.defaultCommissionValue ?? 5;

        await tx.insert(commissionLedger).values({
          venueId: booking.venueId,
          bookingId: booking.id,
          paymentTransactionId: payment.id,
          grossBaseEtb: payment.amountEtb,
          commissionType: effCommissionType,
          commissionValue: effCommissionValue,
          commissionEtb: payment.platformFeeEtb,
          collectionMethod: "split_at_gateway",
          status: "settled",
        });

        await tx.insert(venuePayouts).values({
          venueId: booking.venueId,
          bookingId: booking.id,
          paymentTransactionId: payment.id,
          grossCollectedEtb: payment.amountEtb,
          commissionWithheldEtb: payment.platformFeeEtb,
          netPayoutEtb: payment.netVenueAmountEtb,
          status: "settled_at_gateway",
          transferProvider: "gateway_split",
          transferReference: finalProviderTxnId,
          disbursedAt: now,
          notes: `Split settled directly to subaccount ${payment.gatewaySubaccountId ?? ""}`.trim(),
        });
      }
    }

    return { idempotent: false, payment: settled };
  });

  if (!updated.idempotent) {
    await logAuditEvent({
      actorId: null,
      action: "payment.webhook_split_settled",
      targetType: "payment_transaction",
      targetId: payment.id,
      metadata: {
        referenceCode,
        providerTxnId: finalProviderTxnId,
        amountEtb: payment.amountEtb,
        platformFeeEtb: payment.platformFeeEtb,
        netVenueAmountEtb: payment.netVenueAmountEtb,
      },
    });
  }

  return updated;
}
