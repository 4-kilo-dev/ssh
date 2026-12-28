"use client";

export interface Account {
  id: string;
  name: string;
  phone: string;
  role: string;
}

export interface BookingTrendBucket {
  key: string;
  label: string;
  fullLabel: string;
  bookingCount: number;
  confirmedCount: number;
  confirmedValueEtb: number;
}

export interface YearTrendSeries {
  year: number;
  totalBookings: number;
  confirmedCount: number;
  confirmedValueEtb: number;
  monthly: BookingTrendBucket[];
  weekly: BookingTrendBucket[];
}

export interface BookingTrendData {
  monthly: BookingTrendBucket[];
  weekly: BookingTrendBucket[];
  availableYears?: number[];
  yearly?: BookingTrendBucket[];
  allYearsMonthly?: BookingTrendBucket[];
  byYear?: Record<string, YearTrendSeries>;
}

export interface OverviewData {
  venuesCount: number;
  hallsCount: number;
  bookingsCount: number;
  bookingsByStatus: Record<string, number>;
  ticketsCount: number;
  ticketsByStatus: Record<string, number>;
  auditLogsCount: number;
  pendingPaymentsCount?: number;
  pendingPayoutsCount?: number;
  pendingPayoutsEtb?: number;
  settledPlatformRevenueEtb?: number;
  lowCreditPartnersCount?: number;
  delistedPartnersCount?: number;
  escalatedPaymentsCount?: number;
  openModerationFlagsCount?: number;
  bookingTrend?: BookingTrendData;
}

export interface SuperAdminMetrics {
  gmvConfirmedEtb: number;
  gmv30dEtb: number;
  gmvPrev30dEtb: number;
  averageBookingValueEtb: number;
  revenueBySource: {
    commissionsSettledEtb: number;
    creditTopupsSettledEtb?: number;
    creditsConsumedEtb?: number;
    subscriptionsSettledEtb: number;
    boostsSettledEtb: number;
    commissionsInvoicedEtb: number;
    commissionsUnbilledEtb: number;
  };
  receivablesRisk: {
    openStatementsCount: number;
    openStatementsEtb: number;
    overdueStatementsCount: number;
    overdueStatementsEtb: number;
    pastDueOrSuspendedSubsCount: number;
    paymentRejectionRatePct: number;
  };
  supplyHealth: {
    venuesByStatus: { published: number; draft: number; archived: number };
    venuesByMode: { concierge_managed: number; co_managed: number; self_managed: number };
    verifiedVenuesCount: number;
    boostedVenuesCount: number;
    vendorsCount: number;
    verifiedVendorsCount: number;
    boostedVendorsCount: number;
    topSubcities: Array<{
      area: string;
      venuesCount: number;
      confirmedBookingsCount: number;
      confirmedGmvEtb: number;
    }>;
    topVenues?: Array<{
      venueId: string;
      name: string;
      area: string;
      confirmedBookingsCount: number;
      confirmedGmvEtb: number;
    }>;
  };
  funnel: {
    confirmationRatePct: number;
    cancellationRatePct: number;
    averageGuestCount: number;
  };
}

export interface OpsMetrics {
  queues: {
    pendingPaymentsCount: number;
    oldestPendingPaymentHours: number;
    expiringHolds24hCount: number;
    unverifiedPayoutAccountsCount: number;
    lowCreditPartnersCount?: number;
    delistedPartnersCount?: number;
    escalatedPaymentsCount?: number;
    openModerationFlagsCount?: number;
  };
  conciergeReadiness: {
    conciergeVenuesCount: number;
    incompleteConciergeVenuesCount: number;
    averageReadinessPct: number;
    unansweredConciergeInquiriesCount: number;
  };
  supportSla: {
    openTicketsCount: number;
    inProgressTicketsCount: number;
    staleOpenTickets24hCount: number;
    avgResolutionHours: number;
  };
}

export interface AuditLogItem {
  id: string;
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface SupportTicketItem {
  id: string;
  authorId: string;
  category: string;
  subject: string;
  message: string;
  status: "open" | "in_progress" | "resolved";
  adminNotes: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type TabKey =
  | "overview"
  | "venues"
  | "vendors"
  | "settlements"
  | "onboard"
  | "ops"
  | "tickets"
  | "audit";

export interface VenueDirectoryItem {
  id: string;
  managerId: string | null;
  name: string;
  area: string;
  type: string;
  managementMode: "concierge_managed" | "co_managed" | "self_managed";
  listingStatus: "draft" | "published" | "archived";
  startingPriceEtb: number;
  depositType: "percentage" | "fixed";
  depositValue: number;
  settlementMode?: string | null;
  commissionTypeOverride?: string | null;
  commissionValueOverride?: number | null;
  minPriceFloorPctOverride?: number | null;
  verified?: boolean;
  boostStatus?: string;
  hallCount?: number;
  minPriceEtb?: number;
}

export interface OpsStaffItem {
  id: string;
  name: string;
  phone: string;
  role: string;
  telegramId?: string | null;
  isActive: boolean;
  needsPasswordSetup?: boolean;
}

export interface OnboardResult {
  venueId: string;
  venueName: string;
  managementMode: string;
  listingStatus: string;
  workspaceUrl: string;
  managerName?: string | null;
  managerPhone?: string | null;
  inviteUrl?: string;
}
