import { valueLabel } from "@/i18n";
import { api } from "./client";
import type { Booking, Hall, Vendor, Venue } from "./types";

export interface VenuePackage {
  id: string;
  hallId: string | null;
  name: string;
  description: string | null;
  priceEtb: number;
  pricingModel: "flat" | "per_guest";
  minGuests: number | null;
  maxGuests: number | null;
  isActive: boolean;
}
export interface SavedItems {
  venues: string[];
  vendors: string[];
  venueItems: Venue[];
  vendorItems: Vendor[];
}
export interface VendorInquiry {
  id: string;
  vendorId: string;
  vendorName: string;
  vendorCategory: string;
  vendorArea: string | null;
  vendorPhone: string | null;
  vendorEmail: string | null;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  eventDate: string | null;
  detail: string;
  response: string | null;
  status: "new" | "responded" | "confirmed" | "declined";
  createdAt: string;
  updatedAt: string;
}
export type PaymentPurpose =
  | "booking_deposit"
  | "booking_balance"
  | "annual_subscription"
  | "premium_boost"
  | "fee_statement"
  | "credit_topup"
  | "vendor_deal_payment";
export interface Payment {
  id: string;
  bookingId: string | null;
  venueName?: string | null;
  purpose: PaymentPurpose;
  provider: string;
  settlementMode: string;
  amountEtb: number;
  referenceCode: string | null;
  receiptNote: string | null;
  receiptImageUrl?: string | null;
  vendorInquiryId?: string | null;
  status: "pending_verification" | "succeeded" | "rejected" | "failed";
  rejectionReason: string | null;
  createdAt: string;
}
export interface CheckoutInfo {
  booking: Required<
    Pick<
      Booking,
      "id" | "venueId" | "status" | "subtotalEtb" | "depositRequiredEtb" | "amountPaidEtb" | "holdExpiresAt"
    >
  > & {
    depositRemainingEtb: number;
    totalRemainingEtb: number;
    packageName: string | null;
  };
  settlement: {
    effectiveSettlementMode: "platform_collected" | "direct_to_venue" | "gateway_split";
    collector: "platform" | "venue" | "gateway";
    receivingAccounts: {
      type: "platform" | "venue" | "gateway";
      venueName?: string;
      telebirrMerchantCode?: string;
      telebirrPhone?: string;
      cbeAccountNumber?: string;
      cbeAccountHolder?: string;
      accounts?: { id: string; provider: string; accountNumber: string; accountHolderName: string }[];
    };
  };
  existingPayments: Payment[];
}
export interface EventKpis {
  countdown: {
    nextEventDays: number | null;
    nextEventDate: string | null;
    nextVenueName: string | null;
    plannedGuests: number;
    bookedHallCapacity: number;
  };
  budget: {
    totalCommittedSpendEtb: number;
    totalDepositsPaidEtb: number;
    remainingBalanceDueEtb: number;
    pendingVerificationCount: number;
    pendingVerificationEtb: number;
  };
  planning: {
    totalBookingsCount: number;
    confirmedBookingsCount: number;
    requestedBookingsCount: number;
    expiringHoldsCount: number;
    totalInquiriesCount: number;
    unreadRepliesCount: number;
  };
}
export interface PaymentInput {
  purpose: PaymentPurpose;
  provider: "telebirr" | "cbe" | "bank_transfer" | "gateway_split";
  bookingId?: string;
  partnerType?: "venue" | "vendor";
  partnerId?: string;
  targetReferenceId?: string;
  receiptImageUrl?: string;
  amountEtb?: number;
  referenceCode?: string;
  receiptNote?: string;
}
export const customerApi = {
  venue: (id: string) =>
    api<{ venue: Venue; halls: Hall[]; packages: VenuePackage[] }>(`/api/venues/${encodeURIComponent(id)}`),
  book: (body: {
    venueId: string;
    hallIds: string[];
    startTime: string;
    endTime: string;
    guestCount: number;
    packageId?: string;
    notes?: string;
  }) => api<Booking>("/api/bookings", { method: "POST", body }),
  saved: () => api<SavedItems>("/api/saved"),
  save: (body: { type: "venue" | "vendor"; id: string; saved: boolean }) =>
    api<SavedItems>("/api/saved", { method: "POST", body }),
  inquiries: async () =>
    (await api<{ inquiries: VendorInquiry[] }>("/api/vendor-inquiries?scope=customer")).inquiries,
  inquiry: async (id: string) =>
    (await api<{ inquiry: VendorInquiry }>(`/api/vendor-inquiries/${encodeURIComponent(id)}`)).inquiry,
  inquire: async (body: { vendorId: string; eventDate?: string; detail: string }) =>
    (await api<{ inquiry: VendorInquiry }>("/api/vendor-inquiries", { method: "POST", body })).inquiry,
  payments: async () => (await api<{ payments: Payment[] }>("/api/payments")).payments,
  checkout: (bookingId: string) =>
    api<CheckoutInfo>(`/api/payments/checkout-info?bookingId=${encodeURIComponent(bookingId)}`),
  pay: (body: PaymentInput) =>
    api<{
      payment: Payment;
      checkoutSession?: { txRef: string; gatewayProvider: string; amountEtb: number };
    }>("/api/payments", { method: "POST", body }),
  kpis: async () => (await api<{ kpis: EventKpis }>("/api/my-event/kpis")).kpis,
};

export const etb = (value: number | null | undefined) => `ETB ${Number(value ?? 0).toLocaleString()}`;
export const humanize = (value: string) => valueLabel(value) ?? value.replace(/_/g, " ");
