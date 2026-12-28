import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  bookingHalls,
  bookings,
  commissionLedger,
  feeStatements,
  halls,
  inquiryConversations,
  inquiryMessages,
  partnerCreditWallets,
  paymentTransactions,
  slotClaims,
  subscriptions,
  vendorInquiries,
  vendors,
  venuePackages,
  venuePayouts,
  venues,
} from "../../db/schema";
import { getEffectivePartnerSubscription } from "../subscription-guard";
import { checkVenueAccess } from "../venue-staff-service";
import { listVendors, listVendorsByOwner } from "../vendor-service";
import { countPendingVenueRequests, pendingVenueConversations } from "../../venue-request-stage";
import { addDays, addisTime, todayInAddis } from "../venue-calendar-service";
import { buildBookingTrend } from "./trend-builder";

export async function getVenueKpisForManager(venueId: string, callerId: string) {
  const access = await checkVenueAccess(venueId, callerId, "receptionist", true);
  if (!access.authorized) {
    throw new Error("Forbidden: venue staff or concierge access required");
  }

  const db = getDb();
  const [venue] = await db.select().from(venues).where(eq(venues.id, venueId)).limit(1);
  if (!venue) {
    throw new Error("Venue not found");
  }

  const canViewFinancials = access.role !== "receptionist" || access.isPrimaryOwner;
  const now = new Date();
  const sevenDaysOut = new Date(now.getTime() + 7 * 24 * 3600 * 1000);
  const thirtyDaysOut = new Date(now.getTime() + 30 * 24 * 3600 * 1000);
  const twentyFourHoursOut = new Date(now.getTime() + 24 * 3600 * 1000);

  const [
    venueHalls,
    venueBookings,
    venuePackagesList,
    venueConvs,
    subRows,
    payoutRows,
    ledgerRows,
    walletRows,
    effectiveSub,
  ] = await Promise.all([
    db.select().from(halls).where(eq(halls.venueId, venueId)),
    db.select().from(bookings).where(eq(bookings.venueId, venueId)),
    db.select().from(venuePackages).where(eq(venuePackages.venueId, venueId)),
    db
      .select({
        id: inquiryConversations.id,
        customerId: inquiryConversations.customerId,
        bookingDecision: inquiryConversations.bookingDecision,
      })
      .from(inquiryConversations)
      .where(eq(inquiryConversations.venueId, venueId)),
    db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.partnerType, "venue"), eq(subscriptions.partnerId, venueId)))
      .limit(1),
    canViewFinancials
      ? db.select().from(venuePayouts).where(eq(venuePayouts.venueId, venueId))
      : Promise.resolve([]),
    canViewFinancials
      ? db.select().from(commissionLedger).where(eq(commissionLedger.venueId, venueId))
      : Promise.resolve([]),
    canViewFinancials
      ? db
          .select()
          .from(partnerCreditWallets)
          .where(
            and(
              eq(partnerCreditWallets.partnerType, "venue"),
              eq(partnerCreditWallets.partnerId, venueId)
            )
          )
          .limit(1)
      : Promise.resolve([]),
    getEffectivePartnerSubscription("venue", venueId),
  ]);

  const hallIds = venueHalls.map((h) => h.id);
  const activeClaims =
    hallIds.length > 0
      ? await db
          .select({
            hallId: slotClaims.hallId,
            startTime: slotClaims.startTime,
            endTime: slotClaims.endTime,
          })
          .from(slotClaims)
          .where(and(inArray(slotClaims.hallId, hallIds), eq(slotClaims.status, "active")))
      : [];

  // 30-day hall utilization, counted in Addis Ababa calendar days
  const startWindowMs = addisTime(todayInAddis(now), 0).getTime();
  const endWindowMs = startWindowMs + 30 * 24 * 3600 * 1000;
  const hallDaysMap = new Map<string, Set<string>>();
  for (const h of venueHalls) {
    hallDaysMap.set(h.id, new Set());
  }
  for (const claim of activeClaims) {
    const cStart = Math.max(startWindowMs, claim.startTime.getTime());
    const cEnd = Math.min(endWindowMs, claim.endTime.getTime());
    if (cEnd <= cStart) continue;
    const set = hallDaysMap.get(claim.hallId);
    if (!set) continue;
    let day = todayInAddis(new Date(cStart));
    while (addisTime(day, 0).getTime() < cEnd) {
      set.add(day);
      day = addDays(day, 1);
    }
  }

  const hallUtilization = venueHalls.map((h) => {
    const bookedDays30d = hallDaysMap.get(h.id)?.size ?? 0;
    const utilizationPct = Math.min(100, Math.round((bookedDays30d / 30) * 100));
    return {
      hallId: h.id,
      hallName: h.name,
      capacity: h.capacity,
      bookedDays30d,
      utilizationPct,
    };
  });

  const occupancy30dPct =
    hallUtilization.length > 0
      ? Math.round(hallUtilization.reduce((sum, h) => sum + h.utilizationPct, 0) / hallUtilization.length)
      : 0;

  const activeBookings = venueBookings.filter((b) => b.status !== "cancelled");
  let morningCount = 0;
  let eveningCount = 0;
  let fullDayCount = 0;
  for (const b of activeBookings) {
    // Day parts are Addis Ababa local hours (UTC+3, no DST).
    const startH = (b.startTime.getUTCHours() + 3) % 24;
    const endH = (b.endTime.getUTCHours() + 3) % 24;
    if (endH <= 14 && startH < 13) morningCount += 1;
    else if (startH >= 14) eveningCount += 1;
    else fullDayCount += 1;
  }

  const upcomingEvents7dCount = activeBookings.filter(
    (b) => b.startTime.getTime() >= now.getTime() && b.startTime.getTime() <= sevenDaysOut.getTime()
  ).length;
  const upcomingEvents30dCount = activeBookings.filter(
    (b) => b.startTime.getTime() >= now.getTime() && b.startTime.getTime() <= thirtyDaysOut.getTime()
  ).length;
  const pendingRequestsCount = countPendingVenueRequests(venueConvs, venueBookings);
  const expiringHoldsCount = venueBookings.filter(
    (b) =>
      b.status === "requested" &&
      b.holdExpiresAt &&
      b.holdExpiresAt.getTime() <= twentyFourHoursOut.getTime()
  ).length;

  // Lead funnel
  let unreadInquiriesCount = 0;
  let avgFirstResponseHours = 0;
  if (venueConvs.length > 0) {
    const convIds = venueConvs.map((c) => c.id);
    const msgs = await db
      .select({
        conversationId: inquiryMessages.conversationId,
        senderId: inquiryMessages.senderId,
        isAutoReply: inquiryMessages.isAutoReply,
        readAt: inquiryMessages.readAt,
        createdAt: inquiryMessages.createdAt,
      })
      .from(inquiryMessages)
      .where(inArray(inquiryMessages.conversationId, convIds))
      .orderBy(inquiryMessages.createdAt);

    const msgsByConv = new Map<string, typeof msgs>();
    for (const m of msgs) {
      const list = msgsByConv.get(m.conversationId) ?? [];
      list.push(m);
      msgsByConv.set(m.conversationId, list);
    }

    const responseHours: number[] = [];
    for (const conv of venueConvs) {
      const list = msgsByConv.get(conv.id) ?? [];
      if (list.length === 0) continue;
      const latest = list[list.length - 1];
      if (latest.senderId === conv.customerId && latest.readAt === null) {
        unreadInquiriesCount += 1;
      }
      const firstCust = list.find((m) => m.senderId === conv.customerId);
      const firstMgr = list.find((m) => m.senderId !== conv.customerId && !m.isAutoReply);
      if (firstCust && firstMgr && firstMgr.createdAt.getTime() >= firstCust.createdAt.getTime()) {
        responseHours.push((firstMgr.createdAt.getTime() - firstCust.createdAt.getTime()) / 3600000);
      }
    }
    if (responseHours.length > 0) {
      avgFirstResponseHours = Math.round(
        responseHours.reduce((s, x) => s + x, 0) / responseHours.length
      );
    }
  }

  const inquiringCustomers = new Set(venueConvs.map((c) => c.customerId));
  const bookedCustomerIds = new Set(activeBookings.map((b) => b.customerId));
  let convertedInquiries = 0;
  for (const cid of inquiringCustomers) {
    if (bookedCustomerIds.has(cid)) convertedInquiries += 1;
  }
  const inquiryToBookingConversionPct =
    inquiringCustomers.size > 0
      ? Math.round((convertedInquiries / inquiringCustomers.size) * 100)
      : 0;

  // Listing readiness
  const missingItems: string[] = [];
  if (!venue.description || !venue.description.trim()) missingItems.push("Venue description");
  if (!Array.isArray(venue.photos) || venue.photos.length === 0) missingItems.push("Photos");
  if (venueHalls.length === 0) missingItems.push("At least 1 hall");
  const hallsMissingPhotos = venueHalls.filter((hall) => !hall.photos?.some((photo) => photo.trim())).map((hall) => hall.name);
  if (hallsMissingPhotos.length) missingItems.push(`Hall photos: ${hallsMissingPhotos.join(", ")}`);
  if (venuePackagesList.filter((p) => p.isActive).length === 0) missingItems.push("Active package");
  if (
    venue.startingPriceEtb <= 0 &&
    !venueHalls.some((h) => h.pricePerDayEtb > 0 || (h.morningPriceEtb ?? 0) > 0)
  ) {
    missingItems.push("Base pricing");
  }
  const completenessPct = Math.round(((6 - missingItems.length) / 6) * 100);

  let financials = null;
  if (canViewFinancials) {
    const confirmed = venueBookings.filter((b) => b.status === "confirmed");
    const confirmedGrossEtb = confirmed.reduce((s, b) => s + b.subtotalEtb, 0);
    const depositsCollectedEtb = activeBookings.reduce((s, b) => s + b.amountPaidEtb, 0);
    const remainingBalanceDueEtb = activeBookings.reduce(
      (s, b) => s + Math.max(0, Math.max(b.subtotalEtb, b.agreedTotalEtb) - b.amountPaidEtb),
      0
    );
    const netPayoutsDisbursedEtb = payoutRows
      .filter((p) => p.status === "paid" || p.status === "settled_at_gateway")
      .reduce((s, p) => s + p.netPayoutEtb, 0);
    const pendingPayoutsEtb = payoutRows
      .filter((p) => p.status === "pending_payout" || p.status === "processing")
      .reduce((s, p) => s + p.netPayoutEtb, 0);
    const unbilledOrOpenCommissionEtb = ledgerRows
      .filter((l) => l.status === "unbilled" || l.status === "invoiced")
      .reduce((s, l) => s + l.commissionEtb, 0);
    const avgRevenuePerEventEtb =
      confirmed.length > 0 ? Math.round(confirmedGrossEtb / confirmed.length) : 0;

    const pkgFreq = new Map<string, number>();
    for (const b of activeBookings) {
      if (b.packageName) {
        pkgFreq.set(b.packageName, (pkgFreq.get(b.packageName) ?? 0) + 1);
      }
    }
    let topPackageName: string | null = null;
    let topPkgCount = 0;
    for (const [name, cnt] of pkgFreq.entries()) {
      if (cnt > topPkgCount) {
        topPkgCount = cnt;
        topPackageName = name;
      }
    }

    financials = {
      confirmedGrossEtb,
      depositsCollectedEtb,
      remainingBalanceDueEtb,
      netPayoutsDisbursedEtb,
      pendingPayoutsEtb,
      unbilledOrOpenCommissionEtb,
      avgRevenuePerEventEtb,
      topPackageName,
      creditBalanceEtb: walletRows[0]?.balanceEtb ?? 0,
      isCreditListed: walletRows[0]?.isCreditListed ?? true,
    };
  }

  return {
    memberRole: access.role ?? "manager",
    canViewFinancials,
    financials,
    capacity: {
      occupancy30dPct,
      hallUtilization,
      dayPartSplit: { morningCount, eveningCount, fullDayCount },
      upcomingEvents7dCount,
      upcomingEvents30dCount,
      pendingRequestsCount,
      pendingInquiryIds: pendingVenueConversations(venueConvs, venueBookings).map((c) => c.id),
      pendingInquiryBookings: Object.fromEntries(venueBookings
        .filter((b) => b.inquiryConversationId && b.status === "requested")
        .map((b) => [b.inquiryConversationId!, { status: b.status, holdStage: b.holdStage }])),
      expiringHoldsCount,
    },
    funnel: {
      totalInquiriesCount: venueConvs.length,
      unreadInquiriesCount,
      inquiryToBookingConversionPct,
      avgFirstResponseHours,
    },
    readiness: {
      completenessPct,
      missingItems,
      hallsMissingPhotos,
      listingStatus: venue.listingStatus,
      verified: venue.verified,
      boostStatus: venue.boostStatus,
      subscriptionStatus: effectiveSub.effectiveStatus === "none" ? (subRows[0]?.status ?? "onboarding_grace") : effectiveSub.effectiveStatus,
      subscriptionLocked: effectiveSub.isLocked,
    },
    bookingTrend: buildBookingTrend(venueBookings, now, { includeValue: canViewFinancials }),
  };
}

export async function getVendorKpisForOwner(callerId: string, requestedVendorId?: string | null) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller || (caller.role !== "vendor" && caller.role !== "super_admin")) {
    throw new Error("Forbidden: vendor or super_admin access required");
  }

  let vendor = null;
  if (requestedVendorId) {
    const [found] = await db
      .select()
      .from(vendors)
      .where(eq(vendors.id, requestedVendorId))
      .limit(1);
    if (found && (found.ownerId === callerId || caller.role === "super_admin")) {
      vendor = found;
    }
  } else {
    const owned = await listVendorsByOwner(callerId);
    vendor = owned[0] ?? null;
  }

  if (!vendor) {
    return { hasProfile: false, kpis: null };
  }

  const now = new Date();
  const todayIso = todayInAddis(now);
  const [allRanked, categoryRanked, subRows, statementRows, paymentRows, inquiryRows, walletRows, effectiveSub] = await Promise.all([
    listVendors({ limit: 500 }),
    listVendors({ category: vendor.category, limit: 500 }),
    db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.partnerType, "vendor"), eq(subscriptions.partnerId, vendor.id)))
      .limit(1),
    db
      .select()
      .from(feeStatements)
      .where(and(eq(feeStatements.partnerType, "vendor"), eq(feeStatements.partnerId, vendor.id))),
    db
      .select()
      .from(paymentTransactions)
      .where(
        and(
          eq(paymentTransactions.partnerType, "vendor"),
          eq(paymentTransactions.partnerId, vendor.id)
        )
      ),
    db
      .select()
      .from(vendorInquiries)
      .where(eq(vendorInquiries.vendorId, vendor.id)),
    db
      .select()
      .from(partnerCreditWallets)
      .where(
        and(
          eq(partnerCreditWallets.partnerType, "vendor"),
          eq(partnerCreditWallets.partnerId, vendor.id)
        )
      )
      .limit(1),
    getEffectivePartnerSubscription("vendor", vendor.id),
  ]);

  const newInquiriesCount = inquiryRows.filter((i) => i.status === "new").length;
  const respondedInquiriesCount = inquiryRows.filter((i) => i.status === "responded").length;
  const confirmedInquiriesCount = inquiryRows.filter((i) => i.status === "confirmed").length;
  const declinedInquiriesCount = inquiryRows.filter((i) => i.status === "declined").length;
  const upcomingConfirmedCount = inquiryRows.filter(
    (i) => i.status === "confirmed" && (!i.eventDate || i.eventDate >= todayIso)
  ).length;
  const inquiryConversionRatePct =
    inquiryRows.length > 0 ? Math.round((confirmedInquiriesCount / inquiryRows.length) * 100) : 0;
  const outstandingCustomerBalanceEtb = inquiryRows.reduce(
    (sum, inquiry) =>
      sum + Math.max(0, Math.max(inquiry.agreedTotalEtb, inquiry.quotedTotalEtb ?? 0) - inquiry.amountPaidEtb),
    0
  );

  const overallIdx = allRanked.findIndex((v) => v.id === vendor!.id);
  const categoryIdx = categoryRanked.findIndex((v) => v.id === vendor!.id);

  const boostDaysRemaining =
    vendor.boostStatus === "boosted" && vendor.boostExpiresAt
      ? Math.max(0, Math.ceil((vendor.boostExpiresAt.getTime() - now.getTime()) / (24 * 3600 * 1000)))
      : 0;

  const sub = subRows[0] ?? null;
  const renewalDaysRemaining = sub
    ? Math.max(0, Math.ceil((sub.currentPeriodEnd.getTime() - now.getTime()) / (24 * 3600 * 1000)))
    : null;

  const openStatements = statementRows.filter((s) => s.status === "open");
  const overdueStatements = statementRows.filter((s) => s.status === "overdue");
  const settledPaymentsEtb = paymentRows
    .filter((p) => p.status === "succeeded")
    .reduce((sum, p) => sum + p.amountEtb, 0);

  return {
    hasProfile: true,
    kpis: {
      vendorId: vendor.id,
      vendorName: vendor.name,
      directoryRank: {
        overallRank: overallIdx >= 0 ? overallIdx + 1 : null,
        totalVendors: allRanked.length,
        categoryRank: categoryIdx >= 0 ? categoryIdx + 1 : null,
        totalInCategory: categoryRanked.length,
        category: vendor.category,
        area: vendor.area ?? null,
      },
      visibility: {
        verified: vendor.verified,
        boostStatus: vendor.boostStatus,
        boostScore: vendor.boostScore,
        boostDaysRemaining,
      },
      billing: {
        subscriptionStatus: effectiveSub.effectiveStatus === "none" ? (sub?.status ?? "onboarding_grace") : effectiveSub.effectiveStatus,
        subscriptionLocked: effectiveSub.isLocked,
        renewalDaysRemaining,
        annualFeeEtb: effectiveSub.annualFeeEtb,
        creditBalanceEtb: walletRows[0]?.balanceEtb ?? 0,
        isCreditListed: walletRows[0]?.isCreditListed ?? true,
        openStatementsCount: openStatements.length,
        openStatementsEtb: openStatements.reduce(
          (s, st) => s + Math.max(0, st.totalAmountEtb - st.paidAmountEtb),
          0
        ),
        overdueStatementsCount: overdueStatements.length,
        overdueStatementsEtb: overdueStatements.reduce(
          (s, st) => s + Math.max(0, st.totalAmountEtb - st.paidAmountEtb),
          0
        ),
        settledPaymentsEtb,
      },
      inquiries: {
        totalCount: inquiryRows.length,
        newCount: newInquiriesCount,
        respondedCount: respondedInquiriesCount,
        confirmedCount: confirmedInquiriesCount,
        declinedCount: declinedInquiriesCount,
        upcomingConfirmedCount,
        conversionRatePct: inquiryConversionRatePct,
        outstandingCustomerBalanceEtb,
      },
      inquiryTrend: buildBookingTrend(
        inquiryRows.map((i) => ({
          status: i.status === "confirmed" ? "confirmed" : i.status,
          subtotalEtb:
            i.status === "confirmed" ? i.agreedTotalEtb || i.quotedTotalEtb || 0 : 0,
          createdAt: i.createdAt,
        })),
        now
      ),
    },
  };
}

export async function getCustomerEventKpis(callerId: string) {
  const db = getDb();
  const now = new Date();
  const startOfToday = addisTime(todayInAddis(now), 0);
  const twentyFourHoursOut = new Date(now.getTime() + 24 * 3600 * 1000);

  const [myBookings, myPayments, myConvs, myVendorInquiries] = await Promise.all([
    db
      .select()
      .from(bookings)
      .where(eq(bookings.customerId, callerId))
      .orderBy(bookings.startTime),
    db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.payerAccountId, callerId)),
    db
      .select({
        id: inquiryConversations.id,
        customerId: inquiryConversations.customerId,
      })
      .from(inquiryConversations)
      .where(eq(inquiryConversations.customerId, callerId)),
    db
      .select({
        id: vendorInquiries.id,
        status: vendorInquiries.status,
      })
      .from(vendorInquiries)
      .where(eq(vendorInquiries.customerId, callerId)),
  ]);

  const activeBookings = myBookings.filter((b) => b.status !== "cancelled");
  const upcomingBookings = activeBookings.filter(
    (b) => b.startTime.getTime() >= startOfToday.getTime()
  );
  const nextBooking = upcomingBookings[0] ?? null;

  let nextVenueName: string | null = null;
  let bookedHallCapacity = 0;

  if (nextBooking) {
    const [venueRows, bhRows] = await Promise.all([
      db
        .select({ name: venues.name })
        .from(venues)
        .where(eq(venues.id, nextBooking.venueId))
        .limit(1),
      db
        .select({ hallId: bookingHalls.hallId })
        .from(bookingHalls)
        .where(eq(bookingHalls.bookingId, nextBooking.id)),
    ]);
    nextVenueName = venueRows[0]?.name ?? null;
    if (bhRows.length > 0) {
      const hallIds = bhRows.map((x) => x.hallId);
      const hallRows = await db
        .select({ capacity: halls.capacity })
        .from(halls)
        .where(inArray(halls.id, hallIds));
      bookedHallCapacity = hallRows.reduce((s, h) => s + h.capacity, 0);
    }
  }

  const totalCommittedSpendEtb = activeBookings.reduce((s, b) => s + b.subtotalEtb, 0);
  const totalDepositsPaidEtb = activeBookings.reduce((s, b) => s + b.amountPaidEtb, 0);
  const remainingBalanceDueEtb = activeBookings.reduce(
    (s, b) => s + Math.max(0, Math.max(b.subtotalEtb, b.agreedTotalEtb) - b.amountPaidEtb),
    0
  );
  const pendingVerification = myPayments.filter((p) => p.status === "pending_verification");

  const expiringHoldsCount = myBookings.filter(
    (b) =>
      b.status === "requested" &&
      b.holdExpiresAt &&
      b.holdExpiresAt.getTime() <= twentyFourHoursOut.getTime()
  ).length;

  let unreadRepliesCount = 0;
  if (myConvs.length > 0) {
    const convIds = myConvs.map((c) => c.id);
    const msgs = await db
      .select({
        conversationId: inquiryMessages.conversationId,
        senderId: inquiryMessages.senderId,
        readAt: inquiryMessages.readAt,
        createdAt: inquiryMessages.createdAt,
      })
      .from(inquiryMessages)
      .where(inArray(inquiryMessages.conversationId, convIds))
      .orderBy(desc(inquiryMessages.createdAt));

    const latestByConv = new Map<string, (typeof msgs)[number]>();
    for (const m of msgs) {
      if (!latestByConv.has(m.conversationId)) {
        latestByConv.set(m.conversationId, m);
      }
    }
    for (const c of myConvs) {
      const latest = latestByConv.get(c.id);
      if (latest && latest.senderId !== callerId && latest.readAt === null) {
        unreadRepliesCount += 1;
      }
    }
  }

  const vendorRepliesCount = myVendorInquiries.filter(
    (v) => v.status === "responded" || v.status === "confirmed"
  ).length;

  return {
    countdown: {
      nextEventDays: nextBooking
        ? Math.max(0, Math.ceil((nextBooking.startTime.getTime() - startOfToday.getTime()) / (24 * 3600 * 1000)))
        : null,
      nextEventDate: nextBooking ? nextBooking.startTime.toISOString() : null,
      nextVenueName,
      plannedGuests: nextBooking ? nextBooking.guestCount : 0,
      bookedHallCapacity,
    },
    budget: {
      totalCommittedSpendEtb,
      totalDepositsPaidEtb,
      remainingBalanceDueEtb,
      pendingVerificationCount: pendingVerification.length,
      pendingVerificationEtb: pendingVerification.reduce((s, p) => s + p.amountEtb, 0),
    },
    planning: {
      totalBookingsCount: myBookings.length,
      confirmedBookingsCount: myBookings.filter((b) => b.status === "confirmed").length,
      requestedBookingsCount: myBookings.filter((b) => b.status === "requested").length,
      expiringHoldsCount,
      totalInquiriesCount: myConvs.length + myVendorInquiries.length,
      unreadRepliesCount: unreadRepliesCount + vendorRepliesCount,
    },
  };
}
