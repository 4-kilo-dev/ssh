"use client";

export interface VenueItem {
  id: string;
  name: string;
  area: string;
  type: string;
  settlementMode?: string | null;
  commissionTypeOverride?: string | null;
  commissionValueOverride?: number | null;
  minPriceFloorPctOverride?: number | null;
  verified?: boolean;
  boostStatus?: string;
}

export interface VendorSummaryItem {
  id: string;
  name: string;
  category: string;
  area?: string | null;
  commissionTypeOverride?: string | null;
  commissionValueOverride?: number | null;
  minPriceFloorPctOverride?: number | null;
}

export interface AdminSettlementsTabProps {
  accountRole: string;
  venues: VenueItem[];
  onRefreshDirectory: () => void;
  onStatusMessage: (msg: { type: "success" | "error"; text: string }) => void;
}

export interface SettlementSettingsRecord {
  defaultSettlementMode: string;
  defaultCommissionType: string;
  defaultCommissionValue: number;
  defaultCommissionBasis: string;
  annualVenueSubscriptionEtb: number;
  annualVendorSubscriptionEtb: number;
  premiumBoostDurationDays: number;
  premiumBoostPriceEtb: number;
  initialVenueCreditEtb: number;
  initialVendorCreditEtb: number;
  relistingFloorEtb: number;
  lowCreditThresholdEtb: number;
  minCreditTopupEtb: number;
  venueMinPriceFloorPct: number;
  vendorMinPriceFloorPct: number;
  checkoutHoldMinutes: number;
  paymentVerificationSlaHours: number;
  onboardingGraceDays: number;
  platformCbeAccountNumber: string;
  platformCbeAccountHolder: string;
  platformTelebirrMerchantCode: string;
  platformTelebirrPhone: string;
}

export interface PaymentRecord {
  id: string;
  amountEtb: number;
  agreedTotalEtb?: number | null;
  purpose: string;
  provider?: string;
  settlementMode: string;
  status: string;
  collector?: string;
  partnerType?: string | null;
  partnerId?: string | null;
  venueName?: string | null;
  payerName?: string | null;
  payerPhone?: string | null;
  referenceCode?: string | null;
  receiptImageUrl?: string | null;
  platformFeeEtb: number;
  verificationDueAt?: string | null;
  escalatedToOpsAt?: string | null;
  customerDisputedAt?: string | null;
  customerDisputeReason?: string | null;
}

export interface CreditCallQueueEntry {
  id: string;
  partnerType: "venue" | "vendor";
  partnerId: string;
  partnerName: string;
  contactPhone: string | null;
  contactEmail: string | null;
  balanceEtb: number;
  isCreditListed: boolean;
  relistingFloorEtb: number;
  minRequiredTopupEtb: number;
  lowCreditAlertedAt?: string | null;
  delistedAlertedAt?: string | null;
  lastWorkerCallAt?: string | null;
  workerCallNotes?: string | null;
}

export interface CategoryMonetizationConfigRecord {
  id: string;
  partnerType: "venue" | "vendor";
  category: string;
  commissionType: "percentage" | "fixed";
  commissionValue: number;
  minPriceFloorPct: number;
}

export interface ModerationRuleRecord {
  id: string;
  name: string;
  ruleType: "keyword" | "regex" | "allowlist";
  pattern: string;
  action: "warn_and_flag" | "redact_and_warn" | "block_message";
  description?: string | null;
  isActive: boolean;
}

export interface ModerationFlagRecord {
  id: string;
  threadType: "venue_inquiry" | "vendor_inquiry";
  threadId: string;
  messageId: string;
  senderRole: "customer" | "provider";
  partnerType: "venue" | "vendor";
  partnerId: string;
  matchedReasons: string[];
  messagePreview: string;
  status: "open" | "confirmed_violation" | "false_positive";
  reviewNote?: string | null;
  createdAt: string;
}

export interface AdminChatThreadSummary {
  threadType: "venue" | "vendor";
  threadId: string;
  partnerType: "venue" | "vendor";
  partnerId: string;
  partnerName: string;
  managementMode: string | null;
  customerId: string;
  customerName: string;
  title: string;
  flaggedMessagesCount: number;
  openFlagsCount: number;
  updatedAt: string;
}

export interface VenueReceivingAccountRecord {
  id: string;
  provider: string;
  bankName?: string | null;
  accountNumber: string;
  accountHolderName: string;
  isPrimary?: boolean;
  isActive?: boolean;
}

export interface SubscriptionRecord {
  id: string;
  partnerName: string;
  partnerType: "venue" | "vendor";
  partnerId: string;
  status: string;
  effectiveStatus?: string;
  isLocked?: boolean;
  annualFeeEtb: number;
  currentPeriodEnd: string;
}
