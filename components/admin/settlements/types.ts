"use client";

export interface VenueItem {
  id: string;
  name: string;
  area: string;
  type: string;
  settlementMode?: string | null;
  commissionTypeOverride?: string | null;
  commissionValueOverride?: number | null;
  verified?: boolean;
  boostStatus?: string;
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
  platformCbeAccountNumber: string;
  platformCbeAccountHolder: string;
  platformTelebirrMerchantCode: string;
  platformTelebirrPhone: string;
}

export interface PaymentRecord {
  id: string;
  amountEtb: number;
  purpose: string;
  settlementMode: string;
  status: string;
  collector?: string;
  venueName?: string | null;
  payerName?: string | null;
  payerPhone?: string | null;
  referenceCode?: string | null;
  platformFeeEtb: number;
}

export interface PayoutRecord {
  id: string;
  venueName: string;
  status: string;
  grossCollectedEtb: number;
  commissionWithheldEtb: number;
  netPayoutEtb: number;
  destinationAccount?: {
    provider: string;
    accountNumber: string;
    accountHolderName: string;
  } | null;
  transferReference?: string | null;
}

export interface VenuePayoutAccountRecord {
  id: string;
  provider: string;
  accountNumber: string;
  accountHolderName: string;
  verified: boolean;
  gatewayProvider?: string | null;
  gatewaySubaccountId?: string | null;
}

export interface StatementRecord {
  id: string;
  partnerName: string;
  partnerType: string;
  totalAmountEtb: number;
  status: string;
  paidAmountEtb: number;
}

export interface SubscriptionRecord {
  id: string;
  partnerName: string;
  partnerType: "venue" | "vendor";
  partnerId: string;
  status: string;
  annualFeeEtb: number;
  currentPeriodEnd: string;
}
