import { getDb } from "../../../db/client";
import {
  paymentTransactions,
  type Account,
  type PlatformSettings,
} from "../../../db/schema";
import { publishDataChanged } from "../../../realtime/notify";
import { logAuditEvent } from "../../audit-service";
import { ensurePartnerCreditWallet } from "../../credit-service";
import { assertPartnerSubscriptionUnlocked } from "../../subscription-guard";
import { isPlatformOpsRole } from "../../venue-staff-service";
import {
  ALLOWED_PROVIDERS,
  authorizePartnerBillingAccess,
  validatePositiveInt,
} from "../helpers";
import {
  normalizeSubmittedReference,
  type SubmitPaymentInput,
  type SubmitPaymentResult,
} from "./shared";

export async function submitPlatformB2bPayment(params: {
  input: SubmitPaymentInput;
  caller: Account;
  settings: PlatformSettings;
  receiptImageUrl: string | null;
}): Promise<SubmitPaymentResult> {
  const { input, caller, settings, receiptImageUrl } = params;
  const db = getDb();

  const provider = input.provider;
  if (!provider || !ALLOWED_PROVIDERS.has(provider) || provider === "gateway_split") {
    throw new Error("provider must be a valid Ethiopian bank or Telebirr method");
  }
  const referenceCode = normalizeSubmittedReference(input.referenceCode, receiptImageUrl);

  if (input.purpose === "annual_subscription") {
    if (!input.partnerType || !input.partnerId) {
      throw new Error("partnerType and partnerId are required for annual_subscription");
    }
    const allowed = await authorizePartnerBillingAccess(
      input.partnerType,
      input.partnerId,
      input.callerId
    );
    if (!allowed) {
      throw new Error("Forbidden: not authorized to submit subscription payment for this partner");
    }

    const defaultFee =
      input.partnerType === "venue"
        ? settings.annualVenueSubscriptionEtb
        : settings.annualVendorSubscriptionEtb;
    const amountEtb = validatePositiveInt(input.amountEtb ?? defaultFee, "amountEtb");

    const [payment] = await db
      .insert(paymentTransactions)
      .values({
        payerAccountId: input.callerId,
        venueId: input.partnerType === "venue" ? input.partnerId : null,
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        purpose: "annual_subscription",
        settlementMode: "platform_collected",
        collector: "platform",
        provider,
        amountEtb,
        platformFeeEtb: amountEtb,
        netVenueAmountEtb: 0,
        referenceCode,
        receiptImageUrl: receiptImageUrl,
        receiptNote: input.receiptNote?.trim() || null,
        status: "pending_verification",
      })
      .returning();

    await logAuditEvent({
      actorId: input.callerId,
      action: "payment.submitted",
      targetType: "payment_transaction",
      targetId: payment.id,
      metadata: {
        purpose: "annual_subscription",
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        amountEtb,
      },
    });

    publishDataChanged({
      domains: ["payments", "admin"],
      venueId: input.partnerType === "venue" ? input.partnerId : undefined,
      vendorId: input.partnerType === "vendor" ? input.partnerId : undefined,
      recipientAccountIds: [input.callerId],
      includeAdmins: true,
    }).catch(() => {});

    return { payment };
  }

  if (input.purpose === "credit_topup") {
    if (!input.partnerType || !input.partnerId) {
      throw new Error("partnerType and partnerId are required for credit_topup");
    }
    const allowed = await authorizePartnerBillingAccess(
      input.partnerType,
      input.partnerId,
      input.callerId
    );
    if (!allowed) {
      throw new Error("Forbidden: not authorized to submit credit top-up for this partner");
    }

    await assertPartnerSubscriptionUnlocked(input.partnerType, input.partnerId, caller.role);

    const wallet = await ensurePartnerCreditWallet(input.partnerType, input.partnerId, false);
    const shortfall = Math.max(0, settings.relistingFloorEtb - wallet.balanceEtb);
    const minRequired = wallet.isCreditListed
      ? settings.minCreditTopupEtb
      : Math.max(settings.minCreditTopupEtb, shortfall);

    const amountEtb = validatePositiveInt(input.amountEtb ?? minRequired, "amountEtb");
    if (!isPlatformOpsRole(caller.role) && amountEtb < minRequired) {
      throw new Error(
        wallet.isCreditListed
          ? `Minimum credit top-up is ETB ${minRequired.toLocaleString()}.`
          : shortfall >= settings.minCreditTopupEtb
            ? `Your listing is paused at ETB ${wallet.balanceEtb.toLocaleString()}. Top up at least ETB ${minRequired.toLocaleString()} to reach the ETB ${settings.relistingFloorEtb.toLocaleString()} relisting floor.`
            : `Your listing is paused at ETB ${wallet.balanceEtb.toLocaleString()} (relisting floor ETB ${settings.relistingFloorEtb.toLocaleString()}). Minimum credit top-up is ETB ${minRequired.toLocaleString()}.`
      );
    }

    const [payment] = await db
      .insert(paymentTransactions)
      .values({
        payerAccountId: input.callerId,
        venueId: input.partnerType === "venue" ? input.partnerId : null,
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        purpose: "credit_topup",
        settlementMode: "platform_collected",
        collector: "platform",
        provider,
        amountEtb,
        platformFeeEtb: amountEtb,
        netVenueAmountEtb: 0,
        referenceCode,
        receiptImageUrl: receiptImageUrl,
        receiptNote: input.receiptNote?.trim() || null,
        status: "pending_verification",
      })
      .returning();

    await logAuditEvent({
      actorId: input.callerId,
      action: "payment.submitted",
      targetType: "payment_transaction",
      targetId: payment.id,
      metadata: {
        purpose: "credit_topup",
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        amountEtb,
      },
    });

    publishDataChanged({
      domains: ["payments", "credits", "admin"],
      venueId: input.partnerType === "venue" ? input.partnerId : undefined,
      vendorId: input.partnerType === "vendor" ? input.partnerId : undefined,
      recipientAccountIds: [input.callerId],
      includeAdmins: true,
    }).catch(() => {});

    return { payment };
  }

  if (input.purpose === "premium_boost") {
    if (!input.partnerType || !input.partnerId) {
      throw new Error("partnerType and partnerId are required for premium_boost");
    }
    const allowed = await authorizePartnerBillingAccess(
      input.partnerType,
      input.partnerId,
      input.callerId
    );
    if (!allowed) {
      throw new Error("Forbidden: not authorized to purchase boost for this partner");
    }

    await assertPartnerSubscriptionUnlocked(input.partnerType, input.partnerId, caller.role);

    const amountEtb = validatePositiveInt(
      input.amountEtb ?? settings.premiumBoostPriceEtb,
      "amountEtb"
    );

    const [payment] = await db
      .insert(paymentTransactions)
      .values({
        payerAccountId: input.callerId,
        venueId: input.partnerType === "venue" ? input.partnerId : null,
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        purpose: "premium_boost",
        settlementMode: "platform_collected",
        collector: "platform",
        provider,
        amountEtb,
        platformFeeEtb: amountEtb,
        netVenueAmountEtb: 0,
        referenceCode,
        receiptImageUrl: receiptImageUrl,
        receiptNote: input.receiptNote?.trim() || null,
        status: "pending_verification",
      })
      .returning();

    await logAuditEvent({
      actorId: input.callerId,
      action: "payment.submitted",
      targetType: "payment_transaction",
      targetId: payment.id,
      metadata: {
        purpose: "premium_boost",
        partnerType: input.partnerType,
        partnerId: input.partnerId,
        amountEtb,
      },
    });

    publishDataChanged({
      domains: ["payments", "admin"],
      venueId: input.partnerType === "venue" ? input.partnerId : undefined,
      vendorId: input.partnerType === "vendor" ? input.partnerId : undefined,
      recipientAccountIds: [input.callerId],
      includeAdmins: true,
    }).catch(() => {});

    return { payment };
  }

  throw new Error(
    `Payment purpose '${input.purpose}' has been retired under the unified prepaid credit model.`
  );
}
