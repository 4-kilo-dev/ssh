import { count, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  auditLogs,
  bookings,
  chatModerationFlags,
  commissionLedger,
  feeStatements,
  halls,
  inquiryConversations,
  inquiryMessages,
  partnerCreditLedger,
  partnerCreditWallets,
  paymentTransactions,
  platformSettings,
  subscriptions,
  supportTickets,
  vendors,
  venuePackages,
  venuePayoutAccounts,
  venuePayouts,
  venues,
} from "../../db/schema";

export async function getAdminOverviewWithKpis(callerRole: string) {
  const db = getDb();
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
  const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 3600 * 1000);
  const twentyFourHoursFromNow = new Date(now.getTime() + 24 * 3600 * 1000);
  const twentyFourHoursAgo = new Date(now.getTime() - 24 * 3600 * 1000);

  const [
    [venuesRow],
    [hallsRow],
    [bookingsRow],
    [ticketsRow],
    [auditLogsRow],
    [pendingPayRow],
    [pendingPayoutRow],
    [settledCommissionRow],
    allVenues,
    allHalls,
    allPackages,
    allBookings,
    allTickets,
    allPayments,
    allLedger,
    allStatements,
    allSubscriptions,
    allVendors,
    allPayoutAccounts,
    allWallets,
    allCreditLedger,
    openModFlagsRow,
    settingsRows,
  ] = await Promise.all([
    db.select({ count: count() }).from(venues),
    db.select({ count: count() }).from(halls),
    db.select({ count: count() }).from(bookings),
    db.select({ count: count() }).from(supportTickets),
    db.select({ count: count() }).from(auditLogs),
    db
      .select({ count: count() })
      .from(paymentTransactions)
      .where(eq(paymentTransactions.status, "pending_verification")),
    db
      .select({
        count: count(),
        totalEtb: sql<number>`COALESCE(SUM(${venuePayouts.netPayoutEtb}), 0)::int`,
      })
      .from(venuePayouts)
      .where(inArray(venuePayouts.status, ["pending_payout", "processing"])),
    db
      .select({
        totalEtb: sql<number>`COALESCE(SUM(${commissionLedger.commissionEtb}), 0)::int`,
      })
      .from(commissionLedger)
      .where(eq(commissionLedger.status, "settled")),
    db
      .select({
        id: venues.id,
        area: venues.area,
        description: venues.description,
        photos: venues.photos,
        managementMode: venues.managementMode,
        listingStatus: venues.listingStatus,
        verified: venues.verified,
        boostStatus: venues.boostStatus,
      })
      .from(venues),
    db.select({ id: halls.id, venueId: halls.venueId }).from(halls),
    db
      .select({ id: venuePackages.id, venueId: venuePackages.venueId, isActive: venuePackages.isActive })
      .from(venuePackages),
    db
      .select({
        id: bookings.id,
        venueId: bookings.venueId,
        status: bookings.status,
        subtotalEtb: bookings.subtotalEtb,
        agreedTotalEtb: bookings.agreedTotalEtb,
        guestCount: bookings.guestCount,
        holdExpiresAt: bookings.holdExpiresAt,
        createdAt: bookings.createdAt,
      })
      .from(bookings),
    db
      .select({
        id: supportTickets.id,
        status: supportTickets.status,
        createdAt: supportTickets.createdAt,
        resolvedAt: supportTickets.resolvedAt,
      })
      .from(supportTickets),
    db
      .select({
        id: paymentTransactions.id,
        purpose: paymentTransactions.purpose,
        status: paymentTransactions.status,
        amountEtb: paymentTransactions.amountEtb,
        verificationDueAt: paymentTransactions.verificationDueAt,
        disputedAt: paymentTransactions.disputedAt,
        createdAt: paymentTransactions.createdAt,
      })
      .from(paymentTransactions),
    db
      .select({
        commissionEtb: commissionLedger.commissionEtb,
        status: commissionLedger.status,
      })
      .from(commissionLedger),
    db
      .select({
        status: feeStatements.status,
        totalAmountEtb: feeStatements.totalAmountEtb,
        paidAmountEtb: feeStatements.paidAmountEtb,
      })
      .from(feeStatements),
    db.select({ status: subscriptions.status }).from(subscriptions),
    db
      .select({
        id: vendors.id,
        verified: vendors.verified,
        boostStatus: vendors.boostStatus,
      })
      .from(vendors),
    db
      .select({ id: venuePayoutAccounts.id, verified: venuePayoutAccounts.verified })
      .from(venuePayoutAccounts),
    db.select().from(partnerCreditWallets),
    db
      .select({
        entryType: partnerCreditLedger.entryType,
        amountEtb: partnerCreditLedger.amountEtb,
      })
      .from(partnerCreditLedger),
    db
      .select({ count: count() })
      .from(chatModerationFlags)
      .where(eq(chatModerationFlags.status, "open")),
    db.select().from(platformSettings).where(eq(platformSettings.id, "default")).limit(1),
  ]);

  const bookingsByStatus: Record<string, number> = {
    requested: 0,
    confirmed: 0,
    cancelled: 0,
  };
  for (const b of allBookings) {
    bookingsByStatus[b.status] = (bookingsByStatus[b.status] ?? 0) + 1;
  }

  const ticketsByStatus: Record<string, number> = {
    open: 0,
    in_progress: 0,
    resolved: 0,
  };
  for (const tk of allTickets) {
    ticketsByStatus[tk.status] = (ticketsByStatus[tk.status] ?? 0) + 1;
  }

  const lowThreshold = settingsRows[0]?.lowCreditThresholdEtb ?? 2500;
  const lowCreditPartnersCount = allWallets.filter(
    (w) => w.isCreditListed && w.balanceEtb > 0 && w.balanceEtb <= lowThreshold
  ).length;
  const delistedPartnersCount = allWallets.filter(
    (w) => !w.isCreditListed || w.balanceEtb <= 0
  ).length;
  const escalatedPaymentsCount = allPayments.filter(
    (p) =>
      Boolean(p.disputedAt) ||
      (p.status === "pending_verification" &&
        p.verificationDueAt !== null &&
        p.verificationDueAt.getTime() <= now.getTime())
  ).length;
  const openModerationFlagsCount = Number(openModFlagsRow[0]?.count ?? 0);

  const creditTopupsSettledEtb = allPayments
    .filter((p) => p.purpose === "credit_topup" && p.status === "succeeded")
    .reduce((s, p) => s + p.amountEtb, 0);
  const subscriptionsSettledCashEtb = allPayments
    .filter((p) => p.purpose === "annual_subscription" && p.status === "succeeded")
    .reduce((s, p) => s + p.amountEtb, 0);
  const boostsSettledCashEtb = allPayments
    .filter((p) => p.purpose === "premium_boost" && p.status === "succeeded")
    .reduce((s, p) => s + p.amountEtb, 0);

  const overview = {
    venuesCount: Number(venuesRow?.count ?? 0),
    hallsCount: Number(hallsRow?.count ?? 0),
    bookingsCount: Number(bookingsRow?.count ?? 0),
    bookingsByStatus,
    ticketsCount: Number(ticketsRow?.count ?? 0),
    ticketsByStatus,
    auditLogsCount: Number(auditLogsRow?.count ?? 0),
    pendingPaymentsCount: Number(pendingPayRow?.count ?? 0),
    pendingPayoutsCount: Number(pendingPayoutRow?.count ?? 0),
    pendingPayoutsEtb: Number(pendingPayoutRow?.totalEtb ?? 0),
    settledPlatformRevenueEtb:
      Number(settledCommissionRow?.totalEtb ?? 0) +
      creditTopupsSettledEtb +
      subscriptionsSettledCashEtb +
      boostsSettledCashEtb,
    lowCreditPartnersCount,
    delistedPartnersCount,
    escalatedPaymentsCount,
    openModerationFlagsCount,
  };

  // --- Operations & Concierge SLA Queue KPIs (shared across ops_admin & super_admin) ---
  const pendingPayments = allPayments.filter((p) => p.status === "pending_verification");
  let oldestPendingPaymentHours = 0;
  if (pendingPayments.length > 0) {
    const oldestMs = Math.min(...pendingPayments.map((p) => p.createdAt.getTime()));
    oldestPendingPaymentHours = Math.max(0, Math.round((now.getTime() - oldestMs) / 3600000));
  }

  const expiringHolds24hCount = allBookings.filter(
    (b) =>
      b.status === "requested" &&
      b.holdExpiresAt &&
      b.holdExpiresAt.getTime() <= twentyFourHoursFromNow.getTime()
  ).length;

  const unverifiedPayoutAccountsCount = allPayoutAccounts.filter((a) => !a.verified).length;

  const conciergeVenues = allVenues.filter(
    (v) => v.managementMode === "concierge_managed" || v.managementMode === "co_managed"
  );
  const hallCountByVenue = new Map<string, number>();
  for (const h of allHalls) {
    hallCountByVenue.set(h.venueId, (hallCountByVenue.get(h.venueId) ?? 0) + 1);
  }
  const activePkgCountByVenue = new Map<string, number>();
  for (const pkg of allPackages) {
    if (pkg.isActive) {
      activePkgCountByVenue.set(pkg.venueId, (activePkgCountByVenue.get(pkg.venueId) ?? 0) + 1);
    }
  }

  let incompleteConciergeVenuesCount = 0;
  let readinessSum = 0;
  for (const cv of conciergeVenues) {
    const checks = [
      Boolean(cv.description && cv.description.trim().length > 0),
      Array.isArray(cv.photos) && cv.photos.length > 0,
      (hallCountByVenue.get(cv.id) ?? 0) > 0,
      (activePkgCountByVenue.get(cv.id) ?? 0) > 0,
    ];
    const score = Math.round((checks.filter(Boolean).length / checks.length) * 100);
    readinessSum += score;
    if (score < 100) incompleteConciergeVenuesCount += 1;
  }

  // Strictly count unanswered concierge inquiries WITHOUT ever selecting message content
  let unansweredConciergeInquiriesCount = 0;
  if (conciergeVenues.length > 0) {
    const conciergeIds = conciergeVenues.map((v) => v.id);
    const convs = await db
      .select({
        id: inquiryConversations.id,
        customerId: inquiryConversations.customerId,
      })
      .from(inquiryConversations)
      .where(inArray(inquiryConversations.venueId, conciergeIds));

    if (convs.length > 0) {
      const convIds = convs.map((c) => c.id);
      const msgs = await db
        .select({
          conversationId: inquiryMessages.conversationId,
          senderId: inquiryMessages.senderId,
          createdAt: inquiryMessages.createdAt,
        })
        .from(inquiryMessages)
        .where(inArray(inquiryMessages.conversationId, convIds))
        .orderBy(desc(inquiryMessages.createdAt));

      const latestSenderByConv = new Map<string, string>();
      for (const m of msgs) {
        if (!latestSenderByConv.has(m.conversationId)) {
          latestSenderByConv.set(m.conversationId, m.senderId);
        }
      }
      for (const c of convs) {
        if (latestSenderByConv.get(c.id) === c.customerId) {
          unansweredConciergeInquiriesCount += 1;
        }
      }
    }
  }

  const staleOpenTickets24hCount = allTickets.filter(
    (tk) => tk.status === "open" && tk.createdAt.getTime() <= twentyFourHoursAgo.getTime()
  ).length;
  const resolvedTickets = allTickets.filter((tk) => tk.resolvedAt !== null);
  const avgResolutionHours =
    resolvedTickets.length > 0
      ? Math.round(
          resolvedTickets.reduce(
            (sum, tk) => sum + Math.max(0, (tk.resolvedAt!.getTime() - tk.createdAt.getTime()) / 3600000),
            0
          ) / resolvedTickets.length
        )
      : 0;

  const opsMetrics = {
    queues: {
      pendingPaymentsCount: pendingPayments.length,
      oldestPendingPaymentHours,
      expiringHolds24hCount,
      unverifiedPayoutAccountsCount,
      lowCreditPartnersCount,
      delistedPartnersCount,
      escalatedPaymentsCount,
      openModerationFlagsCount,
    },
    conciergeReadiness: {
      conciergeVenuesCount: conciergeVenues.length,
      incompleteConciergeVenuesCount,
      averageReadinessPct:
        conciergeVenues.length > 0 ? Math.round(readinessSum / conciergeVenues.length) : 100,
      unansweredConciergeInquiriesCount,
    },
    supportSla: {
      openTicketsCount: ticketsByStatus.open ?? 0,
      inProgressTicketsCount: ticketsByStatus.in_progress ?? 0,
      staleOpenTickets24hCount,
      avgResolutionHours,
    },
  };

  if (callerRole !== "super_admin") {
    return { overview, superAdminMetrics: null, opsMetrics };
  }

  // --- Super Admin Executive, GMV & Monetization KPIs ---
  const confirmedBookings = allBookings.filter((b) => b.status === "confirmed");
  const gmvConfirmedEtb = confirmedBookings.reduce((sum, b) => sum + b.subtotalEtb, 0);
  const gmv30dEtb = confirmedBookings
    .filter((b) => b.createdAt.getTime() >= thirtyDaysAgo.getTime())
    .reduce((sum, b) => sum + b.subtotalEtb, 0);
  const gmvPrev30dEtb = confirmedBookings
    .filter(
      (b) =>
        b.createdAt.getTime() >= sixtyDaysAgo.getTime() &&
        b.createdAt.getTime() < thirtyDaysAgo.getTime()
    )
    .reduce((sum, b) => sum + b.subtotalEtb, 0);
  const averageBookingValueEtb =
    confirmedBookings.length > 0 ? Math.round(gmvConfirmedEtb / confirmedBookings.length) : 0;

  const commissionsSettledEtb = allLedger
    .filter((r) => r.status === "settled")
    .reduce((s, r) => s + r.commissionEtb, 0);
  const commissionsInvoicedEtb = allLedger
    .filter((r) => r.status === "invoiced")
    .reduce((s, r) => s + r.commissionEtb, 0);
  const commissionsUnbilledEtb = allLedger
    .filter((r) => r.status === "unbilled")
    .reduce((s, r) => s + r.commissionEtb, 0);

  const subscriptionsSettledEtb = allPayments
    .filter((p) => p.purpose === "annual_subscription" && p.status === "succeeded")
    .reduce((s, p) => s + p.amountEtb, 0);
  const boostsSettledEtb = allPayments
    .filter((p) => p.purpose === "premium_boost" && p.status === "succeeded")
    .reduce((s, p) => s + p.amountEtb, 0);

  const openStatements = allStatements.filter((st) => st.status === "open");
  const overdueStatements = allStatements.filter((st) => st.status === "overdue");
  const openStatementsEtb = openStatements.reduce(
    (s, st) => s + Math.max(0, st.totalAmountEtb - st.paidAmountEtb),
    0
  );
  const overdueStatementsEtb = overdueStatements.reduce(
    (s, st) => s + Math.max(0, st.totalAmountEtb - st.paidAmountEtb),
    0
  );
  const pastDueOrSuspendedSubsCount = allSubscriptions.filter(
    (sub) => sub.status === "past_due" || sub.status === "suspended"
  ).length;

  const succeededPaymentsCount = allPayments.filter((p) => p.status === "succeeded").length;
  const rejectedPaymentsCount = allPayments.filter((p) => p.status === "rejected").length;
  const processedPaymentsCount = succeededPaymentsCount + rejectedPaymentsCount;
  const paymentRejectionRatePct =
    processedPaymentsCount > 0 ? Math.round((rejectedPaymentsCount / processedPaymentsCount) * 100) : 0;

  const venuesByStatus = { published: 0, draft: 0, archived: 0 };
  const venuesByMode = { concierge_managed: 0, co_managed: 0, self_managed: 0 };
  const venueAreaMap = new Map<string, string>();
  for (const v of allVenues) {
    venuesByStatus[v.listingStatus] = (venuesByStatus[v.listingStatus] ?? 0) + 1;
    venuesByMode[v.managementMode] = (venuesByMode[v.managementMode] ?? 0) + 1;
    venueAreaMap.set(v.id, v.area);
  }

  const subcityMap = new Map<
    string,
    { area: string; venuesCount: number; confirmedBookingsCount: number; confirmedGmvEtb: number }
  >();
  for (const v of allVenues) {
    const entry = subcityMap.get(v.area) ?? {
      area: v.area,
      venuesCount: 0,
      confirmedBookingsCount: 0,
      confirmedGmvEtb: 0,
    };
    entry.venuesCount += 1;
    subcityMap.set(v.area, entry);
  }
  for (const b of confirmedBookings) {
    const area = venueAreaMap.get(b.venueId) ?? "Addis Ababa";
    const entry = subcityMap.get(area) ?? {
      area,
      venuesCount: 0,
      confirmedBookingsCount: 0,
      confirmedGmvEtb: 0,
    };
    entry.confirmedBookingsCount += 1;
    entry.confirmedGmvEtb += b.subtotalEtb;
    subcityMap.set(area, entry);
  }
  const topSubcities = Array.from(subcityMap.values())
    .sort((a, b) => b.confirmedGmvEtb - a.confirmedGmvEtb || b.confirmedBookingsCount - a.confirmedBookingsCount || b.venuesCount - a.venuesCount)
    .slice(0, 5);

  const nonCancelledBookings = allBookings.filter((b) => b.status !== "cancelled");
  const averageGuestCount =
    nonCancelledBookings.length > 0
      ? Math.round(
          nonCancelledBookings.reduce((sum, b) => sum + b.guestCount, 0) / nonCancelledBookings.length
        )
      : 0;

  const creditsConsumedEtb = allCreditLedger
    .filter(
      (r) =>
        r.entryType === "booking_commission_debit" ||
        r.entryType === "vendor_commission_debit" ||
        r.entryType === "delta_commission_debit"
    )
    .reduce((s, r) => s + Math.abs(r.amountEtb), 0);

  const superAdminMetrics = {
    gmvConfirmedEtb,
    gmv30dEtb,
    gmvPrev30dEtb,
    averageBookingValueEtb,
    revenueBySource: {
      commissionsSettledEtb,
      creditTopupsSettledEtb,
      creditsConsumedEtb,
      subscriptionsSettledEtb,
      boostsSettledEtb,
      commissionsInvoicedEtb,
      commissionsUnbilledEtb,
    },
    receivablesRisk: {
      openStatementsCount: openStatements.length,
      openStatementsEtb,
      overdueStatementsCount: overdueStatements.length,
      overdueStatementsEtb,
      pastDueOrSuspendedSubsCount,
      paymentRejectionRatePct,
    },
    supplyHealth: {
      venuesByStatus,
      venuesByMode,
      verifiedVenuesCount: allVenues.filter((v) => v.verified).length,
      boostedVenuesCount: allVenues.filter((v) => v.boostStatus === "boosted").length,
      vendorsCount: allVendors.length,
      verifiedVendorsCount: allVendors.filter((v) => v.verified).length,
      boostedVendorsCount: allVendors.filter((v) => v.boostStatus === "boosted").length,
      topSubcities,
    },
    funnel: {
      confirmationRatePct:
        allBookings.length > 0 ? Math.round((confirmedBookings.length / allBookings.length) * 100) : 0,
      cancellationRatePct:
        allBookings.length > 0
          ? Math.round(((bookingsByStatus.cancelled ?? 0) / allBookings.length) * 100)
          : 0,
      averageGuestCount,
    },
  };

  return { overview, superAdminMetrics, opsMetrics };
}
