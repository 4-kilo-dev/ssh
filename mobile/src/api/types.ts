/**
 * Shapes returned by the AddisVenue backend (see lib/db/schema.ts and the
 * route handlers in app/api). Dates arrive as ISO strings over JSON.
 */

export type Role = "user" | "venue_manager" | "vendor" | "ops_admin" | "super_admin";

export interface Account {
  id: string;
  name: string;
  phone: string;
  role: Role;
  telegramId: string | null;
  email?: string | null;
  notificationPreferences?: Record<string, boolean>;
}

export type HallSetting = "indoor" | "covered-outdoor" | "uncovered-outdoor";

export interface Venue {
  id: string;
  managerId: string;
  name: string;
  area: string;
  type: string;
  description: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  policies: string | null;
  amenities: string[] | null;
  photos: string[] | null;
  startingPriceEtb?: number;
  listingStatus?: "draft" | "published" | "archived";
  managementMode?: "concierge_managed" | "co_managed" | "self_managed";
  depositType?: "fixed" | "percentage";
  depositValue?: number;
  verified?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  createdAt: string;
  updatedAt: string;
}

/** Venue as returned by the directory (GET /api/venues). */
export interface VenueListItem extends Venue {
  hallCount: number;
  maxCapacity: number;
  minPriceEtb?: number;
}

export interface Hall {
  id: string;
  venueId: string;
  name: string;
  capacity: number;
  setting: HallSetting;
  notes: string | null;
  pricePerDayEtb?: number;
  morningPriceEtb?: number | null;
  eveningPriceEtb?: number | null;
  photos?: string[] | null;

  createdAt: string;
  updatedAt: string;
}

export type DayPartKey = "morning" | "evening" | "fullDay";

export interface CalendarClaim {
  id: string;
  hallId: string;
  type: "block" | "booking";
  startTime: string;
  endTime: string;
  reason: string | null;
  bookingId: string | null;
}

export interface CalendarDay {
  date: string;
  halls: { hallId: string; free: Record<DayPartKey, boolean> }[];
  /** Only present for the venue's own manager. */
  claims?: CalendarClaim[];
}

export interface VenueCalendar {
  venueId: string;
  from: string;
  to: string;
  dayParts: { key: DayPartKey; start: string; end: string }[];
  halls: {
    id: string;
    name: string;
    capacity: number;
    setting: HallSetting;
    photos?: string[] | null;
  }[];
  days: CalendarDay[];
}

export type BookingStatus = "requested" | "confirmed" | "cancelled";

export interface VenueSummary {
  id: string;
  name: string;
  area: string;
  type: string;
  photo: string | null;
}

export interface Person {
  id: string;
  name: string;
  phone?: string;
}

export interface Booking {
  id: string;
  venueId: string;
  customerId: string;
  status: BookingStatus;
  startTime: string;
  endTime: string;
  guestCount: number;
  subtotalEtb?: number;
  agreedTotalEtb?: number;
  depositRequiredEtb?: number;
  amountPaidEtb?: number;
  checkoutHoldExpiresAt?: string | null;
  notes: string | null;
  cancellationReason: string | null;
  packageId?: string | null;
  packageName?: string | null;
  unitPriceEtb?: number;
  currency?: string;
  holdExpiresAt?: string | null;
  createdAt: string;
  updatedAt: string;
  halls: { id: string; bookingId: string; hallId: string; slotClaimId: string }[];
  venue: VenueSummary | null;
  hallNames: string[];
  /** Only present for the venue manager / admin. */
  customer?: Person | null;
}

export interface Conversation {
  eventDate?: string | null;
  guestCount?: number;
  eventStartTime?: string;
  eventEndTime?: string;
  bookingDecision?: "pending" | "accepted" | "declined";
  id: string;
  venueId: string;
  customerId: string;
  managerId: string;
  subject: string | null;
  createdAt: string;
  updatedAt: string;
  venue: VenueSummary | null;
  customer: Person | null;
  lastMessage?: { content: string; senderId: string; createdAt: string } | null;
  unreadCount?: number;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  attachmentUrl?: string | null;
  quotedTotalEtb?: number | null;
  quotedDepositEtb?: number | null;
  moderationFlagged?: boolean;
  moderationWarning?: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface CreditWallet {
  id: string;
  partnerType: "venue" | "vendor";
  partnerId: string;
  balanceEtb: number;
  isCreditListed: boolean;
  promoGrantedEtb: number;
  totalTopupEtb: number;
  totalCommissionDeductedEtb: number;
}

export interface ReceivingAccount {
  id: string;
  provider: string;
  bankName?: string | null;
  accountHolderName: string;
  accountNumber: string;
  isPrimary?: boolean;
}

export interface PaymentTransactionItem {
  receiptImageUrl?: string | null;
  id: string;
  amountEtb: number;
  agreedTotalEtb?: number | null;
  provider: string;
  purpose: string;
  status: string;
  referenceCode?: string | null;
  customerDisputedAt?: string | null;
  verificationDueAt?: string | null;
  createdAt: string;
}

export interface CheckoutInfoResponse {
  partnerType: "venue" | "vendor";
  booking?: {
    id: string;
    venueId: string;
    venueName: string;
    status: string;
    subtotalEtb: number;
    agreedTotalEtb: number;
    depositRequiredEtb: number;
    amountPaidEtb: number;
    depositRemainingEtb: number;
    totalRemainingEtb: number;
    checkoutHoldExpiresAt?: string | null;
  };
  settlement: {
    commissionType: string;
    commissionValue: number;
    receivingAccounts: {
      accounts: ReceivingAccount[];
    };
    priceFloor?: {
      referencePriceEtb: number;
      minPriceFloorPct: number;
      minAgreedTotalEtb: number;
    };
  };
  existingPayments: PaymentTransactionItem[];
}

export interface Vendor {
  id: string;
  ownerId: string;
  name: string;
  category: string;
  description: string | null;
  priceRange: string | null;
  startingPriceEtb?: number | null;
  services?: string[];
  media?: string[];
  videos?: string[];
  status?: "pending" | "active" | "suspended";
  applicationStatus?: "pending" | "needs_changes" | "approved" | "rejected";
  reviewNote?: string | null;
  boostExpiresAt?: string | null;
  phone: string | null;
  email: string | null;
  area: string | null;
  verified: boolean;
  boostStatus: "standard" | "boosted";
  boostScore: number;
  createdAt: string;
  updatedAt: string;
}

export interface SupportTicket {
  id: string;
  category: string;
  subject: string;
  message: string;
  status: "open" | "in_progress" | "resolved";
  createdAt: string;
}
