import { api } from "./client";

export type ManagementMode = "concierge_managed" | "co_managed" | "self_managed";
export type ListingStatus = "draft" | "published" | "archived";
export type SettlementMode = "platform_collected" | "direct_to_venue" | "gateway_split";
export interface AdminVenue {
  id: string;
  name: string;
  area: string;
  type: string;
  managementMode: ManagementMode;
  listingStatus: ListingStatus;
  startingPriceEtb: number;
  depositType: "percentage" | "fixed";
  depositValue: number;
  verified: boolean;
  boostStatus: "standard" | "boosted";
  settlementMode?: SettlementMode | null;
  commissionTypeOverride?: "percentage" | "fixed" | null;
  commissionValueOverride?: number | null;
}
export interface AdminVendor {
  id: string;
  name: string;
  category: string;
  description: string | null;
  area: string | null;
  phone: string | null;
  email: string | null;
  services: string[];
  startingPriceEtb: number | null;
  status: "pending" | "active" | "suspended";
  applicationStatus: "pending" | "needs_changes" | "approved" | "rejected";
  reviewNote: string | null;
  verified: boolean;
  boostStatus: "standard" | "boosted";
}
export interface OpsStaff {
  id: string;
  name: string;
  phone: string;
  telegramId?: string | null;
  isActive: boolean;
  needsPasswordSetup?: boolean;
}
export interface Ticket {
  id: string;
  subject: string;
  category: string;
  message: string;
  status: "open" | "in_progress" | "resolved";
  adminNotes: string | null;
  createdAt: string;
  authorId: string;
}
export interface AuditEntry {
  id: string;
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}
export type MetricValue = number | string | null | MetricGroup | MetricValue[];
export interface MetricGroup {
  [key: string]: MetricValue;
}
export interface AdminOverview {
  overview: MetricGroup;
  opsMetrics: MetricGroup;
  superAdminMetrics: MetricGroup | null;
}
export interface AdminPayment {
  receiptImageUrl?: string;
  customerDisputedAt?: string;
  verificationDueAt?: string;
  id: string;
  amountEtb: number;
  purpose: string;
  settlementMode: string;
  status: string;
  collector: string;
  venueId: string | null;
  venueName?: string | null;
  payerName?: string | null;
  payerPhone?: string | null;
  referenceCode?: string | null;
  receiptNote?: string | null;
  platformFeeEtb: number;
  provider: string;
  createdAt: string;
}
export interface AdminPayout {
  id: string;
  venueId: string;
  venueName: string;
  status: string;
  grossCollectedEtb: number;
  commissionWithheldEtb: number;
  netPayoutEtb: number;
  transferReference?: string | null;
  destinationAccount?: { provider: string; accountNumber: string; accountHolderName: string } | null;
}
export interface PayoutAccount {
  id: string;
  provider: string;
  accountNumber: string;
  accountHolderName: string;
  verified: boolean;
  gatewayProvider?: string | null;
  gatewaySubaccountId?: string | null;
}
export interface SettlementSettings {
  defaultSettlementMode: SettlementMode;
  defaultCommissionType: "percentage" | "fixed";
  defaultCommissionValue: number;
  defaultCommissionBasis: "payment" | "subtotal";
  annualVenueSubscriptionEtb: number;
  annualVendorSubscriptionEtb: number;
  premiumBoostPriceEtb: number;
  premiumBoostDurationDays: number;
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
export interface AdminSubscription {
  id: string;
  partnerName: string;
  partnerId: string;
  partnerType: "venue" | "vendor";
  status: "onboarding_grace" | "active" | "past_due" | "suspended";
  annualFeeEtb: number;
  currentPeriodEnd: string | null;
}
export interface AdminStatement {
  id: string;
  partnerName: string;
  partnerId: string;
  partnerType: "venue" | "vendor";
  totalAmountEtb: number;
  paidAmountEtb: number;
  status: "open" | "paid" | "overdue" | "waived";
  notes?: string | null;
}
export interface OnboardInput {
  venueName: string;
  area: string;
  type: string;
  description?: string;
  contactPhone?: string;
  contactEmail?: string;
  policies?: string;
  managementMode: ManagementMode;
  listingStatus: "draft" | "published";
  startingPriceEtb: number;
  depositType: "percentage" | "fixed";
  depositValue: number;
  managerName?: string;
  managerPhone?: string;
  managerTitle?: string;
}
export interface OnboardResult {
  venueId: string;
  venueName: string;
  workspaceUrl: string;
  inviteUrl?: string;
  managerName?: string;
  managerPhone?: string;
}
const pathId = encodeURIComponent;
const query = (values: Record<string, string | undefined>) => {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([k, v]) => {
    if (v) params.set(k, v);
  });
  return params.toString();
};
export const adminApi = {
  overview: () => api<AdminOverview>("/api/admin/overview"),
  venues: async () => (await api<{ venues: AdminVenue[] }>("/api/venues?includeDrafts=true")).venues,
  vendors: async () =>
    (await api<{ vendors: AdminVendor[] }>("/api/vendors?includeAll=true&limit=200")).vendors,
  updateVendor: (
    id: string,
    body: {
      applicationStatus?: AdminVendor["applicationStatus"];
      status?: AdminVendor["status"];
      reviewNote?: string;
    },
  ) => api(`/api/vendors/${pathId(id)}`, { method: "PATCH", body }),
  updateVenue: (id: string, body: Partial<AdminVenue>) =>
    api(`/api/venues/${pathId(id)}`, { method: "PUT", body }),
  verifyPartner: (kind: "venues" | "vendors", id: string, verified: boolean) =>
    api(`/api/${kind}/${pathId(id)}/verify`, { method: "POST", body: { verified } }),
  boostPartner: (kind: "venues" | "vendors", id: string, boosted: boolean, durationDays?: number) =>
    api(`/api/${kind}/${pathId(id)}/boost`, {
      method: "POST",
      body: {
        boostStatus: boosted ? "boosted" : "standard",
        boostScore: boosted ? 100 : 0,
        ...(boosted ? { durationDays } : {}),
      },
    }),
  staff: async () => (await api<{ staff: OpsStaff[] }>("/api/admin/staff")).staff,
  addStaff: (body: { name: string; phone: string; telegramId?: string }) =>
    api<{ staff: OpsStaff; inviteUrl?: string }>("/api/admin/staff", { method: "POST", body }),
  setStaffActive: (accountId: string, isActive: boolean) =>
    api("/api/admin/staff", { method: "PATCH", body: { accountId, isActive } }),
  onboard: (body: OnboardInput) => api<OnboardResult>("/api/admin/onboard-venue", { method: "POST", body }),
  tickets: async (status?: string) =>
    (await api<{ tickets: Ticket[] }>(`/api/support/tickets?${query({ status })}`)).tickets,
  updateTicket: (id: string, status: Ticket["status"], adminNotes: string) =>
    api(`/api/support/tickets/${pathId(id)}`, { method: "PATCH", body: { status, adminNotes } }),
  audit: async (filters: { action?: string; targetType?: string; actorId?: string }) =>
    (await api<{ auditLogs: AuditEntry[] }>(`/api/admin/audit-logs?${query({ ...filters, limit: "200" })}`))
      .auditLogs,
  payments: async () => (await api<{ payments: AdminPayment[] }>("/api/payments")).payments,
  verifyPayment: (
    id: string,
    action: "approve" | "reject",
    rejectionReason?: string,
    overrideReason?: string,
  ) =>
    api(`/api/payments/${pathId(id)}/verify`, {
      method: "POST",
      body: { action, rejectionReason, overrideReason },
    }),
  payoutAccounts: async (venueId: string) =>
    (await api<{ payoutAccounts: PayoutAccount[] }>(`/api/venues/${pathId(venueId)}/payout-accounts`))
      .payoutAccounts,
  updatePayoutAccount: (
    venueId: string,
    accountId: string,
    body: { verified?: boolean; gatewayProvider?: string | null; gatewaySubaccountId?: string | null },
  ) => api(`/api/venues/${pathId(venueId)}/payout-accounts/${pathId(accountId)}`, { method: "PATCH", body }),
  settings: async () =>
    (await api<{ settings: SettlementSettings }>("/api/admin/settlement-settings")).settings,
  updateSettings: (body: Partial<SettlementSettings>) =>
    api("/api/admin/settlement-settings", { method: "PUT", body }),
  subscriptions: async () =>
    (await api<{ subscriptions: AdminSubscription[] }>("/api/subscriptions")).subscriptions,
  setSubscription: (body: {
    partnerType: "venue" | "vendor";
    partnerId: string;
    status: AdminSubscription["status"];
  }) => api("/api/subscriptions", { method: "PUT", body }),
};
