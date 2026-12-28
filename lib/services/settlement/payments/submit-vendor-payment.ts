import { eq } from "drizzle-orm";
import { getDb } from "../../../db/client";
import {
  paymentTransactions,
  vendorInquiries,
  vendors,
  type PaymentProvider,
} from "../../../db/schema";
import { publishDataChanged } from "../../../realtime/notify";
import { notifyAccountViaTelegram } from "@/lib/telegram-bot";
import { logAuditEvent } from "../../audit-service";
import { resolvePartnerMonetizationConfig } from "../../credit-service";
import { createNotification } from "../../notification-service";
import { ALLOWED_PROVIDERS, getBaseAppUrl, validatePositiveInt } from "../helpers";
import {
  normalizeSubmittedReference,
  resolveReceivingAccountForPayment,
  type SubmitPaymentInput,
  type SubmitPaymentResult,
} from "./shared";

export async function submitVendorPayment(params: {
  input: SubmitPaymentInput;
  receiptImageUrl: string | null;
  now: Date;
  verificationDueAt: Date;
}): Promise<SubmitPaymentResult> {
  const { input, receiptImageUrl, now, verificationDueAt } = params;
  const db = getDb();

  const inquiryId = input.vendorInquiryId ?? input.targetReferenceId;
  if (!inquiryId) {
    throw new Error("vendorInquiryId is required for vendor deal payments");
  }

  const [inquiry] = await db
    .select()
    .from(vendorInquiries)
    .where(eq(vendorInquiries.id, inquiryId))
    .limit(1);
  if (!inquiry) {
    throw new Error("Vendor inquiry not found");
  }
  if (inquiry.status === "declined") {
    throw new Error("Cannot submit payment for a declined vendor inquiry");
  }

  const [vendor] = await db
    .select()
    .from(vendors)
    .where(eq(vendors.id, inquiry.vendorId))
    .limit(1);
  if (!vendor) throw new Error("Vendor not found");

  if (inquiry.customerId !== input.callerId && vendor.ownerId !== input.callerId) {
    throw new Error("Forbidden: not authorized to submit payment for this vendor inquiry");
  }

  const { account: recvAcct, persistedReceivingAccountId } =
    await resolveReceivingAccountForPayment("vendor", vendor.id, input.receivingAccountId);

  const provider = (input.provider ?? recvAcct.provider) as PaymentProvider;
  if (!provider || !ALLOWED_PROVIDERS.has(provider) || provider === "gateway_split") {
    throw new Error("Unsupported payment transfer method");
  }

  const referenceCode = normalizeSubmittedReference(input.referenceCode, receiptImageUrl);

  const monetization = await resolvePartnerMonetizationConfig("vendor", vendor.id);
  const referencePriceEtb = Math.max(
    inquiry.quotedTotalEtb ?? 0,
    vendor.startingPriceEtb ?? 0
  );
  const minAgreedTotalEtb =
    referencePriceEtb > 0
      ? Math.ceil((referencePriceEtb * monetization.minPriceFloorPct) / 100)
      : 1;

  const fallbackAgreed =
    inquiry.agreedTotalEtb > 0
      ? inquiry.agreedTotalEtb
      : inquiry.quotedTotalEtb ?? vendor.startingPriceEtb ?? input.amountEtb;

  const agreedTotalEtb = validatePositiveInt(
    input.agreedTotalEtb ?? fallbackAgreed,
    "agreedTotalEtb"
  );

  if (referencePriceEtb > 0 && agreedTotalEtb < minAgreedTotalEtb) {
    throw new Error(
      `Total agreed price (ETB ${agreedTotalEtb.toLocaleString()}) cannot be below ${monetization.minPriceFloorPct}% of the vendor's listed starting/quoted price (minimum ETB ${minAgreedTotalEtb.toLocaleString()}).`
    );
  }

  const defaultAmount =
    inquiry.quotedDepositEtb && inquiry.amountPaidEtb === 0
      ? inquiry.quotedDepositEtb
      : Math.max(1, agreedTotalEtb - inquiry.amountPaidEtb);

  const amountEtb = validatePositiveInt(input.amountEtb ?? defaultAmount, "amountEtb");

  if (inquiry.amountPaidEtb + amountEtb > agreedTotalEtb) {
    throw new Error(
      `Amount sent plus previous payments (ETB ${(inquiry.amountPaidEtb + amountEtb).toLocaleString()}) exceeds Total Agreed Price (ETB ${agreedTotalEtb.toLocaleString()}).`
    );
  }

  const payment = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(paymentTransactions)
      .values({
        payerAccountId: input.callerId,
        vendorInquiryId: inquiry.id,
        partnerType: "vendor",
        partnerId: vendor.id,
        receivingAccountId: persistedReceivingAccountId,
        receivingAccountSnapshot: {
          provider: recvAcct.provider,
          bankName: recvAcct.bankName,
          accountHolderName: recvAcct.accountHolderName,
          accountNumber: recvAcct.accountNumber,
        },
        purpose: "vendor_deal_payment",
        settlementMode: "direct_to_venue",
        collector: "vendor",
        provider,
        agreedTotalEtb,
        amountEtb,
        platformFeeEtb: 0,
        netVenueAmountEtb: amountEtb,
        targetReferenceId: inquiry.id,
        referenceCode,
        receiptImageUrl: receiptImageUrl,
        receiptNote: input.receiptNote?.trim() || null,
        verificationDueAt,
        status: "pending_verification",
      })
      .returning();

    // agreedTotalEtb stays on the payment row until the vendor verifies it.
    await tx
      .update(vendorInquiries)
      .set({
        checkoutHoldExpiresAt: null,
        updatedAt: now,
      })
      .where(eq(vendorInquiries.id, inquiry.id));

    return created;
  });

  await logAuditEvent({
    actorId: input.callerId,
    action: "payment.submitted",
    targetType: "payment_transaction",
    targetId: payment.id,
    metadata: {
      purpose: "vendor_deal_payment",
      vendorInquiryId: inquiry.id,
      vendorId: vendor.id,
      agreedTotalEtb,
      amountEtb,
      referenceCode,
    },
  });

  await createNotification({
    accountId: vendor.ownerId,
    kind: "payment",
    title: "Customer reported payment — confirm received",
    body: `Ref ${referenceCode} for ETB ${amountEtb.toLocaleString()} (Agreed Total: ETB ${agreedTotalEtb.toLocaleString()}). Click Confirm Paid once funds clear.`,
    href: `/vendor/inquiries/${inquiry.id}`,
  });

  notifyAccountViaTelegram(vendor.ownerId, {
    title: "Customer Reported Payment",
    body: `Ref ${referenceCode} for ETB ${amountEtb.toLocaleString()} on ${vendor.name}. Review & Confirm Paid within 24h.`,
    actionText: "Review Payment",
    actionUrl: `${getBaseAppUrl()}/vendor/inquiries/${inquiry.id}`,
  }).catch(() => {});

  publishDataChanged({
    domains: ["payments", "inquiries", "notifications", "admin"],
    vendorId: vendor.id,
    recipientAccountIds: [input.callerId, vendor.ownerId],
    includeAdmins: true,
  }).catch(() => {});

  return { payment };
}
