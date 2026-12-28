import type { BookingTrendData } from "@/components/admin/types";

export type ManagerSectionKey =
  | "overview"
  | "calendar"
  | "inquiries"
  | "spaces"
  | "settlements"
  | "staff";

export type ManagerSpacesSubTab = "halls" | "packages" | "photos" | "profile";

// Keeps compatibility with callers passing legacy tab keys
export type ManagerTabKey =
  | ManagerSectionKey
  | "halls"
  | "packages"
  | "photos"
  | "all";

export function resolveManagerTab(rawTab: string | null): {
  section: ManagerSectionKey;
  spacesSubTab?: ManagerSpacesSubTab;
} {
  switch (rawTab) {
    case "calendar":
      return { section: "calendar" };
    case "inquiries":
      return { section: "inquiries" };
    case "spaces":
      return { section: "spaces" };
    case "halls":
      return { section: "spaces", spacesSubTab: "halls" };
    case "packages":
      return { section: "spaces", spacesSubTab: "packages" };
    case "photos":
      return { section: "spaces", spacesSubTab: "photos" };
    case "profile":
      return { section: "spaces", spacesSubTab: "profile" };
    case "settlements":
      return { section: "settlements" };
    case "staff":
      return { section: "staff" };
    default:
      return { section: "overview" };
  }
}

export interface Account {
  id: string;
  name: string;
  phone: string;
  role: string;
}

export interface StaffMember {
  id: string;
  venueId: string;
  accountId: string;
  name: string;
  phone: string;
  role: "owner" | "manager" | "receptionist";
  title: string | null;
  isActive: boolean;
  isPrimaryOwner: boolean;
  createdAt: string;
}

export interface Venue {
  id: string;
  managerId?: string | null;
  name: string;
  area: string;
  type: string;
  description?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  policies?: string | null;
  amenities?: string[] | null;
  photos?: string[] | null;
  managementMode?: "concierge_managed" | "co_managed" | "self_managed";
  listingStatus?: "draft" | "published" | "archived";
  startingPriceEtb?: number;
  depositType?: "percentage" | "fixed";
  depositValue?: number;
}

export interface Hall {
  id: string;
  venueId: string;
  name: string;
  capacity: number;
  setting: string;
  notes?: string | null;
  pricePerDayEtb?: number;
  morningPriceEtb?: number | null;
  eveningPriceEtb?: number | null;
  photos?: string[] | null;
}

export interface CalendarClaimItem {
  id: string;
  hallId: string;
  type: "block" | "booking";
  startTime: string;
  endTime: string;
  reason: string | null;
  bookingId: string | null;
}

export interface MonthAvailabilityDay {
  date: string;
  halls: Array<{
    hallId: string;
    free: { morning: boolean; evening: boolean; fullDay: boolean };
  }>;
  claims?: CalendarClaimItem[];
}

export interface PackageItem {
  id: string;
  venueId: string;
  hallId: string | null;
  name: string;
  description: string | null;
  pricingModel: "flat" | "per_guest";
  priceEtb: number;
  minGuests: number | null;
  maxGuests: number | null;
  isActive: boolean;
  sortOrder: number;
}

export interface BookingItem {
  id: string;
  venueId: string;
  customerId: string;
  packageName?: string | null;
  subtotalEtb?: number;
  depositRequiredEtb?: number;
  agreedTotalEtb?: number;
  amountPaidEtb?: number;
  holdStage?: string;
  paymentIssueFlag?: string | null;
  cancelledLate?: boolean;
  depositRetainedEtb?: number;
  currency?: string;
  status: "requested" | "confirmed" | "cancelled";
  startTime: string;
  endTime: string;
  guestCount: number;
  customer?: { id: string; name: string; phone?: string } | null;
  notes: string | null;
  cancellationReason: string | null;
  createdAt: string;
  halls: { id: string; hallId: string; slotClaimId: string }[];
}

export interface InquiryItem {
  id: string;
  venueId: string;
  customerId: string;
  managerId: string;
  subject: string | null;
  eventDate?: string | null;
  eventStartTime?: string | null;
  eventEndTime?: string | null;
  guestCount?: number;
  bookingDecision?: "pending" | "accepted" | "declined" | string;
  hasQuote?: boolean;
  declineReason?: string | null;
  customer?: { id: string; name: string; phone?: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface InquiryMessageItem {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  attachmentUrl?: string | null;
  quotedTotalEtb?: number | null;
  quotedDepositEtb?: number | null;
  moderationFlagged?: boolean;
  moderationWarningCode?: string | null;
  isAutoReply?: boolean;
  createdAt: string;
}

export interface PartnerFaqItem {
  id: string;
  partnerType: "venue" | "vendor";
  partnerId: string;
  question: string;
  answer: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TimelineSlot {
  hour: number;
  timeLabel: string;
  status: "free" | "held";
  reason?: string | null;
}

export interface ActiveSlotBlock {
  id: string;
  startTime: string;
  endTime: string;
  reason: string | null;
}

export interface VenueKpisData {
  memberRole: "owner" | "manager" | "receptionist";
  canViewFinancials: boolean;
  financials: {
    confirmedGrossEtb: number;
    depositsCollectedEtb: number;
    remainingBalanceDueEtb: number;
    netPayoutsDisbursedEtb: number;
    pendingPayoutsEtb: number;
    unbilledOrOpenCommissionEtb: number;
    avgRevenuePerEventEtb: number;
    topPackageName: string | null;
  } | null;
  capacity: {
    occupancy30dPct: number;
    hallUtilization: {
      hallId: string;
      hallName: string;
      capacity: number;
      bookedDays30d: number;
      utilizationPct: number;
    }[];
    dayPartSplit: {
      morningCount: number;
      eveningCount: number;
      fullDayCount: number;
    };
    upcomingEvents7dCount: number;
    upcomingEvents30dCount: number;
    pendingRequestsCount: number;
    pendingInquiryIds?: string[];
    pendingInquiryBookings?: Record<string, { status: string; holdStage?: string | null }>;
    expiringHoldsCount: number;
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
    hallsMissingPhotos?: string[];
    listingStatus?: string;
    verified: boolean;
    boostStatus: string;
    subscriptionStatus: string;
    subscriptionLocked?: boolean;
    creditBalanceEtb?: number;
    isCreditListed?: boolean;
  };
  bookingTrend?: BookingTrendData;
}
