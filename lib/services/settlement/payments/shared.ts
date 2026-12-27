import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "../../../db/client";
import {
  partnerReceivingAccounts,
  paymentTransactions,
  type PartnerReceivingAccount,
  type PartnerType,
  type PaymentProvider,
  type PaymentPurpose,
  type PaymentTransaction,
} from "../../../db/schema";
import { listPartnerReceivingAccounts } from "../../receiving-account-service";

export function normalizeSubmittedReference(
  referenceCode?: string,
  receiptImageUrl?: string | null
): string {
  if (!receiptImageUrl?.trim()) {
    throw new Error("A receipt screenshot is required to report your transfer");
  }
  return referenceCode?.trim() || `RECEIPT-${randomUUID().slice(0, 12).toUpperCase()}`;
}

export interface SubmitPaymentInput {
  callerId: string;
  purpose: PaymentPurpose;
  provider?: PaymentProvider;
  bookingId?: string | null;
  vendorInquiryId?: string | null;
  receivingAccountId?: string | null;
  partnerType?: PartnerType | null;
  partnerId?: string | null;
  targetReferenceId?: string | null;
  agreedTotalEtb?: number;
  amountEtb?: number;
  referenceCode?: string;
  receiptImageUrl?: string | null;
  receiptNote?: string;
}

export interface SubmitPaymentResult {
  payment: PaymentTransaction;
}

export interface VerifyPaymentInput {
  paymentId: string;
  callerId: string;
  action: "approve" | "reject";
  rejectionReason?: string;
  overrideReason?: string;
}

export async function resolveReceivingAccountForPayment(
  partnerType: PartnerType,
  partnerId: string,
  requestedAccountId?: string | null
): Promise<{
  account: PartnerReceivingAccount;
  persistedReceivingAccountId: string | null;
}> {
  const accountsList = await listPartnerReceivingAccounts(partnerType, partnerId, false);
  if (accountsList.length === 0) {
    throw new Error(
      `This ${partnerType} has not configured a receiving bank or Telebirr account yet`
    );
  }

  const selected = requestedAccountId
    ? accountsList.find((a) => a.id === requestedAccountId)
    : accountsList.find((a) => a.isPrimary) ?? accountsList[0];

  if (!selected) {
    throw new Error("Selected receiving account not found or inactive for this partner");
  }

  const db = getDb();
  const [existsInNewTable] = await db
    .select({ id: partnerReceivingAccounts.id })
    .from(partnerReceivingAccounts)
    .where(eq(partnerReceivingAccounts.id, selected.id))
    .limit(1);

  return {
    account: selected,
    persistedReceivingAccountId: existsInNewTable ? existsInNewTable.id : null,
  };
}

/**
 * Row-locks a payment inside a verification transaction and re-checks that it is
 * still pending. Concurrent approve/reject calls serialize on this lock, so only
 * the first one applies its side effects; later callers see the committed status.
 */
export async function lockPendingPaymentInTx(
  tx: Pick<ReturnType<typeof getDb>, "select">,
  paymentId: string
): Promise<void> {
  const [locked] = await tx
    .select({ status: paymentTransactions.status })
    .from(paymentTransactions)
    .where(eq(paymentTransactions.id, paymentId))
    .limit(1)
    .for("update");
  if (!locked) {
    throw new Error("Payment transaction not found");
  }
  if (locked.status !== "pending_verification") {
    throw new Error(`Payment has already been processed (${locked.status})`);
  }
}
