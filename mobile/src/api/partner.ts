import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { api } from "./client";
import type { Venue, Vendor } from "./types";

export type MemberRole = "owner" | "manager" | "receptionist";
export interface VenueStaff {
  id: string;
  accountId: string;
  name: string;
  phone: string;
  role: MemberRole;
  title: string | null;
  isActive: boolean;
  isPrimaryOwner: boolean;
  needsPasswordSetup?: boolean;
  inviteUrl?: string;
}
export interface ManagedVenues {
  venue: Venue | null;
  venues: Venue[];
  role?: MemberRole;
  isPrimaryOwner?: boolean;
  isConciergeOperator?: boolean;
  staff?: VenueStaff[];
}
export interface VendorProfileInput {
  name: string;
  category: string;
  description: string;
  area: string;
  phone: string;
  email: string | null;
  startingPriceEtb: number;
  priceRange?: string;
  services: string[];
  media: string[];
  videos: string[];
}
export interface PartnerInquiry {
  id: string;
  vendorId: string;
  vendorName: string;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  eventDate: string | null;
  detail: string;
  status: "new" | "responded" | "confirmed" | "declined";
  response: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface VenuePackageInput {
  name: string;
  description: string | null;
  hallId: string | null;
  pricingModel: "flat" | "per_guest";
  priceEtb: number;
  minGuests: number | null;
  maxGuests: number | null;
  isActive: boolean;
  sortOrder: number;
}
export interface ManagedPackage extends VenuePackageInput {
  id: string;
  venueId: string;
}
export interface Subscription {
  id: string;
  partnerType: "venue" | "vendor";
  partnerId: string;
  partnerName: string;
  status: string;
  annualFeeEtb: number;
  currentPeriodStart: string;
  currentPeriodEnd: string;
}
export interface FeeStatement {
  id: string;
  partnerType: "venue" | "vendor";
  partnerId: string;
  partnerName?: string;
  status: string;
  periodStart: string;
  periodEnd: string;
  totalAmountEtb: number;
  paidAmountEtb: number;
  notes: string | null;
}
export interface PartnerPayment {
  id: string;
  venueId: string | null;
  partnerId: string | null;
  partnerType: "venue" | "vendor" | null;
  purpose: string;
  provider: string;
  amountEtb: number;
  referenceCode: string;
  status: string;
  createdAt: string;
  rejectionReason: string | null;
}
export interface PayoutAccountInput {
  provider: "telebirr" | "cbe";
  accountHolderName: string;
  accountNumber: string;
  merchantCode: string | null;
  isPrimary: boolean;
}
export interface PayoutAccount extends PayoutAccountInput {
  id: string;
  verified: boolean;
}
export interface VenuePayout {
  id: string;
  status: string;
  grossCollectedEtb: number;
  commissionWithheldEtb: number;
  netPayoutEtb: number;
  transferProvider: string | null;
  transferReference: string | null;
  createdAt: string;
}
export interface CommissionEntry {
  id: string;
  bookingId: string;
  commissionEtb: number;
  grossBaseEtb: number;
  status: string;
  collectionMethod: string;
}
export interface VenueKpis {
  memberRole: MemberRole;
  canViewFinancials: boolean;
  financials: null | {
    confirmedGrossEtb: number;
    depositsCollectedEtb: number;
    remainingBalanceDueEtb: number;
    pendingPayoutsEtb: number;
    netPayoutsDisbursedEtb: number;
  };
  capacity: {
    occupancy30dPct: number;
    upcomingEvents7dCount: number;
    pendingRequestsCount: number;
    expiringHoldsCount: number;
    hallUtilization: { hallId: string; hallName: string; utilizationPct: number }[];
  };
  funnel: {
    totalInquiriesCount: number;
    unreadInquiriesCount: number;
    inquiryToBookingConversionPct: number;
    avgFirstResponseHours: number;
  };
  readiness: {
    completenessPct: number;
    missingItems: string[];
    verified: boolean;
    boostStatus: string;
    subscriptionStatus: string;
  };
}
export interface VendorKpis {
  inquiries: {
    totalCount: number;
    newCount: number;
    respondedCount: number;
    confirmedCount: number;
    declinedCount: number;
    upcomingConfirmedCount: number;
    conversionRatePct: number;
  };
  directoryRank: {
    overallRank: number | null;
    totalVendors: number;
    categoryRank: number | null;
    totalInCategory: number;
  };
  visibility: { verified: boolean; boostStatus: string; boostDaysRemaining: number };
  billing: {
    subscriptionStatus: string;
    renewalDaysRemaining: number | null;
    annualFeeEtb: number;
    openStatementsEtb: number;
    overdueStatementsEtb: number;
    settledPaymentsEtb: number;
  };
}
const venuePath = (id: string) => `/api/venues/${encodeURIComponent(id)}`;
export const partnerApi = {
  managed: (venueId?: string | null) =>
    api<ManagedVenues>(`/api/venues/managed${venueId ? `?venueId=${encodeURIComponent(venueId)}` : ""}`),
  venueKpis: async (id: string) => (await api<{ kpis: VenueKpis }>(`${venuePath(id)}/kpis`)).kpis,
  vendorKpis: async (id: string) =>
    (await api<{ kpis: VendorKpis | null }>(`/api/vendors/me/kpis?vendorId=${encodeURIComponent(id)}`)).kpis,
  apply: async (input: VendorProfileInput) =>
    (await api<{ vendor: Vendor }>("/api/vendors/apply", { method: "POST", body: input })).vendor,
  updateVendor: async (id: string, input: VendorProfileInput) =>
    (
      await api<{ vendor: Vendor }>(`/api/vendors/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: input,
      })
    ).vendor,
  inquiries: async (vendorId?: string) =>
    (
      await api<{ inquiries: PartnerInquiry[] }>(
        `/api/vendor-inquiries${vendorId ? `?vendorId=${encodeURIComponent(vendorId)}` : ""}`,
      )
    ).inquiries,
  respond: (id: string, status: Exclude<PartnerInquiry["status"], "new">, response: string) =>
    api(`/api/vendor-inquiries/${encodeURIComponent(id)}`, { method: "PATCH", body: { status, response } }),
  subscriptions: () =>
    api<{
      subscriptions: Subscription[];
      settings: {
        platformTelebirrMerchantCode?: string;
        platformTelebirrPhone?: string;
        platformCbeAccountNumber?: string;
        platformCbeAccountHolder?: string;
        premiumBoostPriceEtb: number;
        premiumBoostDurationDays: number;
        annualVenueSubscriptionEtb: number;
        annualVendorSubscriptionEtb: number;
      };
    }>("/api/subscriptions"),
  payments: async (venueId?: string) =>
    (
      await api<{ payments: PartnerPayment[] }>(
        `/api/payments${venueId ? `?venueId=${encodeURIComponent(venueId)}` : ""}`,
      )
    ).payments,
  payoutAccounts: async (id: string) =>
    (await api<{ payoutAccounts: PayoutAccount[] }>(`${venuePath(id)}/payout-accounts`)).payoutAccounts,
  savePayoutAccount: (venueId: string, input: PayoutAccountInput, id?: string) =>
    api(`${venuePath(venueId)}/payout-accounts${id ? `/${encodeURIComponent(id)}` : ""}`, {
      method: id ? "PATCH" : "POST",
      body: input,
    }),
  deletePayoutAccount: (venueId: string, id: string) =>
    api(`${venuePath(venueId)}/payout-accounts/${encodeURIComponent(id)}`, { method: "DELETE" }),
  packages: async (id: string) =>
    (await api<{ packages: ManagedPackage[] }>(`${venuePath(id)}/packages?includeInactive=true`)).packages,
  savePackage: (venueId: string, input: VenuePackageInput, id?: string) =>
    api(`${venuePath(venueId)}/packages${id ? `/${encodeURIComponent(id)}` : ""}`, {
      method: id ? "PUT" : "POST",
      body: input,
    }),
  deletePackage: (venueId: string, id: string) =>
    api(`${venuePath(venueId)}/packages/${encodeURIComponent(id)}`, { method: "DELETE" }),
  staff: async (venueId: string) => (await api<{ staff: VenueStaff[] }>(`${venuePath(venueId)}/staff`)).staff,
  addStaff: (venueId: string, body: { phone: string; name: string; role: MemberRole; title: string }) =>
    api<{ member: VenueStaff }>(`${venuePath(venueId)}/staff`, { method: "POST", body }),
  updateStaff: (
    venueId: string,
    body: { staffAccountId: string; role?: MemberRole; title?: string; isActive?: boolean },
  ) => api(`${venuePath(venueId)}/staff`, { method: "PATCH", body }),
  removeStaff: (venueId: string, staffAccountId: string) =>
    api(`${venuePath(venueId)}/staff`, { method: "DELETE", body: { staffAccountId } }),
  inviteStaff: (venueId: string, staffAccountId: string) =>
    api<{ inviteUrl: string }>(`${venuePath(venueId)}/staff/invite`, {
      method: "POST",
      body: { staffAccountId },
    }),
};

/** The API, rather than the public directory, determines accessible venues and staff permissions. */
export function useManagedVenues() {
  const { account } = useAuth();
  const client = useQueryClient();
  const selectionKey = ["managedVenueSelection", account?.id];
  const selection = useQuery({
    queryKey: selectionKey,
    queryFn: () => null as string | null,
    initialData: null,
    enabled: false,
  });
  const query = useQuery({
    queryKey: ["managedVenues", account?.id, selection.data],
    queryFn: () => partnerApi.managed(selection.data),
    enabled: Boolean(account),
  });
  const role = query.data?.role;
  return {
    ...query,
    selectVenue: (id: string) => client.setQueryData(selectionKey, id),
    canManage: role === "owner" || role === "manager",
    canOwn: role === "owner" || Boolean(query.data?.isPrimaryOwner),
  };
}
