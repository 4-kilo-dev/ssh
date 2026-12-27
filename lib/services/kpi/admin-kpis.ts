import { sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { bookings } from "../../db/schema";

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export interface BookingTrendBucket {
  key: string;
  label: string;
  fullLabel: string;
  bookingCount: number;
  confirmedCount: number;
  confirmedValueEtb: number;
}

export interface BookingTrendData {
  monthly: BookingTrendBucket[];
  weekly: BookingTrendBucket[];
}

export function buildBookingTrend(
  rows: Array<{ status: string; subtotalEtb: number; createdAt: Date }>,
  now = new Date()
): BookingTrendData {
  const monthly: BookingTrendBucket[] = [];
  const monthIndex = new Map<string, BookingTrendBucket>();

  for (let offset = 5; offset >= 0; offset -= 1) {
    const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth();
    const key = `${y}-${String(m + 1).padStart(2, "0")}`;
    const bucket: BookingTrendBucket = {
      key,
      label: SHORT_MONTHS[m],
      fullLabel: `${LONG_MONTHS[m]} ${y}`,
      bookingCount: 0,
      confirmedCount: 0,
      confirmedValueEtb: 0,
    };
    monthly.push(bucket);
    monthIndex.set(key, bucket);
  }

  const DAY_MS = 24 * 3600 * 1000;
  const WEEK_MS = 7 * DAY_MS;
  const endOfTodayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) + DAY_MS;
  const weeklyStartMs = endOfTodayUtc - 12 * WEEK_MS;
  const weekly: BookingTrendBucket[] = [];

  for (let i = 0; i < 12; i += 1) {
    const startDt = new Date(weeklyStartMs + i * WEEK_MS);
    const endDt = new Date(weeklyStartMs + (i + 1) * WEEK_MS - DAY_MS);
    const startLabel = `${SHORT_MONTHS[startDt.getUTCMonth()]} ${startDt.getUTCDate()}`;
    const endLabel = `${SHORT_MONTHS[endDt.getUTCMonth()]} ${endDt.getUTCDate()}`;
    weekly.push({
      key: `${startDt.getUTCFullYear()}-${String(startDt.getUTCMonth() + 1).padStart(2, "0")}-${String(
        startDt.getUTCDate()
      ).padStart(2, "0")}`,
      label: startLabel,
      fullLabel: `${startLabel} – ${endLabel}`,
      bookingCount: 0,
      confirmedCount: 0,
      confirmedValueEtb: 0,
    });
  }

  for (const row of rows) {
    const created = row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt);
    const ts = created.getTime();
    if (Number.isNaN(ts)) continue;

    const isConfirmed = row.status === "confirmed";
    const value = isConfirmed ? row.subtotalEtb : 0;

    const monthKey = `${created.getUTCFullYear()}-${String(created.getUTCMonth() + 1).padStart(2, "0")}`;
    const mBucket = monthIndex.get(monthKey);
    if (mBucket) {
      mBucket.bookingCount += 1;
      if (isConfirmed) {
        mBucket.confirmedCount += 1;
        mBucket.confirmedValueEtb += value;
      }
    }

    if (ts >= weeklyStartMs && ts < endOfTodayUtc) {
      const weekIdx = Math.min(11, Math.max(0, Math.floor((ts - weeklyStartMs) / WEEK_MS)));
      const wBucket = weekly[weekIdx];
      wBucket.bookingCount += 1;
      if (isConfirmed) {
        wBucket.confirmedCount += 1;
        wBucket.confirmedValueEtb += value;
      }
    }
  }

  return { monthly, weekly };
}

interface VenueAggRow {
  id: string;
  name: string;
  area: string;
  managementMode: "concierge_managed" | "co_managed" | "self_managed";
  listingStatus: "draft" | "published" | "archived";
  verified: boolean;
  boostStatus: string;
  hasDescription: boolean;
  hasPhotos: boolean;
  hallCount: number;
  activePkgCount: number;
}

interface OpsAggRow {
  hallsCount: number;
  auditLogsCount: number;
  pendingPayoutsCount: number;
  pendingPayoutsEtb: number;
  ticketsTotal: number;
  ticketsOpen: number;
  ticketsInProgress: number;
  ticketsResolved: number;
  staleOpenTickets24h: number;
  avgResolutionHours: number;
  pendingPaymentsCount: number;
  oldestPendingPaymentHours: number;
  escalatedPaymentsCount: number;
  creditTopupsSettledEtb: number;
  subscriptionsSettledEtb: number;
  boostsSettledEtb: number;
  succeededPaymentsCount: number;
  rejectedPaymentsCount: number;
  commissionsSettledEtb: number;
  commissionsInvoicedEtb: number;
  commissionsUnbilledEtb: number;
  unverifiedPayoutAccountsCount: number;
  lowCreditPartnersCount: number;
  delistedPartnersCount: number;
  openModerationFlagsCount: number;
  unansweredConciergeInquiriesCount: number;
}

interface SuperAdminAggRow {
  openStatementsCount: number;
  openStatementsEtb: number;
  overdueStatementsCount: number;
  overdueStatementsEtb: number;
  pastDueOrSuspendedSubsCount: number;
  vendorsCount: number;
  verifiedVendorsCount: number;
  boostedVendorsCount: number;
  creditsConsumedEtb: number;
}

export async function getAdminOverviewWithKpis(callerRole: string) {
  const db = getDb();
  const isSuperAdmin = callerRole === "super_admin";
  const now = new Date();
  const thirtyDaysAgoMs = now.getTime() - 30 * 24 * 3600 * 1000;
  const sixtyDaysAgoMs = now.getTime() - 60 * 24 * 3600 * 1000;
  const twentyFourHoursFromNowMs = now.getTime() + 24 * 3600 * 1000;

  // Execute all queries in parallel inside 1 round-trip (fits cleanly within 4-conn serverless pool)
  const venuesPromise = db.execute<Record<string, unknown>>(sql`
    SELECT
      v.id,
      v.name,
      v.area,
      v.management_mode AS "managementMode",
      v.listing_status AS "listingStatus",
      v.verified,
      v.boost_status AS "boostStatus",
      (LENGTH(TRIM(COALESCE(v.description, ''))) > 0) AS "hasDescription",
      (COALESCE(jsonb_array_length(v.photos), 0) > 0) AS "hasPhotos",
      COALESCE(h.cnt, 0)::int AS "hallCount",
      COALESCE(p.cnt, 0)::int AS "activePkgCount"
    FROM venues v
    LEFT JOIN (SELECT venue_id, COUNT(*)::int AS cnt FROM halls GROUP BY venue_id) h ON h.venue_id = v.id
    LEFT JOIN (SELECT venue_id, COUNT(*)::int AS cnt FROM venue_packages WHERE is_active = true GROUP BY venue_id) p ON p.venue_id = v.id
  `);

  const bookingsPromise = db
    .select({
      venueId: bookings.venueId,
      status: bookings.status,
      subtotalEtb: bookings.subtotalEtb,
      guestCount: bookings.guestCount,
      holdExpiresAt: bookings.holdExpiresAt,
      createdAt: bookings.createdAt,
    })
    .from(bookings);

  // Single SQL aggregation for ops/payments/tickets/wallets/unanswered-inquiries (never reads message bodies)
  const opsAggPromise = db.execute<Record<string, unknown>>(sql`
    WITH threshold AS (
      SELECT COALESCE(
        (SELECT low_credit_threshold_etb FROM platform_settings WHERE id = 'default' LIMIT 1),
        2500
      ) AS low_etb
    ),
    latest_inq_msg AS (
      SELECT DISTINCT ON (m.conversation_id)
        m.conversation_id,
        m.sender_id
      FROM inquiry_messages m
      INNER JOIN inquiry_conversations c ON c.id = m.conversation_id
      INNER JOIN venues v ON v.id = c.venue_id
      WHERE v.management_mode IN ('concierge_managed', 'co_managed')
      ORDER BY m.conversation_id, m.created_at DESC
    ),
    ticket_agg AS (
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'open')::int AS open_cnt,
        COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress_cnt,
        COUNT(*) FILTER (WHERE status = 'resolved')::int AS resolved_cnt,
        COUNT(*) FILTER (WHERE status = 'open' AND created_at <= NOW() - INTERVAL '24 hours')::int AS stale_24h,
        COALESCE(
          ROUND(
            AVG(GREATEST(0, EXTRACT(EPOCH FROM (resolved_at - created_at)) / 3600.0))
              FILTER (WHERE resolved_at IS NOT NULL)
          )::int,
          0
        ) AS avg_res_hours
      FROM support_tickets
    ),
    pay_agg AS (
      SELECT
        COUNT(*) FILTER (WHERE status = 'pending_verification')::int AS pending_cnt,
        COALESCE(
          ROUND(
            GREATEST(
              0,
              EXTRACT(EPOCH FROM (NOW() - MIN(created_at) FILTER (WHERE status = 'pending_verification'))) / 3600.0
            )
          )::int,
          0
        ) AS oldest_pending_hours,
        COUNT(*) FILTER (
          WHERE disputed_at IS NOT NULL
            OR (status = 'pending_verification' AND verification_due_at IS NOT NULL AND verification_due_at <= NOW())
        )::int AS escalated_cnt,
        COALESCE(SUM(amount_etb) FILTER (WHERE purpose = 'credit_topup' AND status = 'succeeded'), 0)::int AS topups_etb,
        COALESCE(SUM(amount_etb) FILTER (WHERE purpose = 'annual_subscription' AND status = 'succeeded'), 0)::int AS subs_etb,
        COALESCE(SUM(amount_etb) FILTER (WHERE purpose = 'premium_boost' AND status = 'succeeded'), 0)::int AS boosts_etb,
        COUNT(*) FILTER (WHERE status = 'succeeded')::int AS succeeded_cnt,
        COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected_cnt
      FROM payment_transactions
    ),
    comm_agg AS (
      SELECT
        COALESCE(SUM(commission_etb) FILTER (WHERE status = 'settled'), 0)::int AS settled_etb,
        COALESCE(SUM(commission_etb) FILTER (WHERE status = 'invoiced'), 0)::int AS invoiced_etb,
        COALESCE(SUM(commission_etb) FILTER (WHERE status = 'unbilled'), 0)::int AS unbilled_etb
      FROM commission_ledger
    ),
    payout_agg AS (
      SELECT
        COUNT(*)::int AS cnt,
        COALESCE(SUM(net_payout_etb), 0)::int AS total_etb
      FROM venue_payouts
      WHERE status IN ('pending_payout', 'processing')
    ),
    wallet_agg AS (
      SELECT
        COUNT(*) FILTER (WHERE w.is_credit_listed = true AND w.balance_etb > 0 AND w.balance_etb <= t.low_etb)::int AS low_cnt,
        COUNT(*) FILTER (WHERE w.is_credit_listed = false OR w.balance_etb <= 0)::int AS delisted_cnt
      FROM partner_credit_wallets w
      CROSS JOIN threshold t
    )
    SELECT
      (SELECT COUNT(*)::int FROM halls) AS "hallsCount",
      (SELECT COUNT(*)::int FROM audit_logs) AS "auditLogsCount",
      payout_agg.cnt AS "pendingPayoutsCount",
      payout_agg.total_etb AS "pendingPayoutsEtb",
      ticket_agg.total AS "ticketsTotal",
      ticket_agg.open_cnt AS "ticketsOpen",
      ticket_agg.in_progress_cnt AS "ticketsInProgress",
      ticket_agg.resolved_cnt AS "ticketsResolved",
      ticket_agg.stale_24h AS "staleOpenTickets24h",
      ticket_agg.avg_res_hours AS "avgResolutionHours",
      pay_agg.pending_cnt AS "pendingPaymentsCount",
      pay_agg.oldest_pending_hours AS "oldestPendingPaymentHours",
      pay_agg.escalated_cnt AS "escalatedPaymentsCount",
      pay_agg.topups_etb AS "creditTopupsSettledEtb",
      pay_agg.subs_etb AS "subscriptionsSettledEtb",
      pay_agg.boosts_etb AS "boostsSettledEtb",
      pay_agg.succeeded_cnt AS "succeededPaymentsCount",
      pay_agg.rejected_cnt AS "rejectedPaymentsCount",
      comm_agg.settled_etb AS "commissionsSettledEtb",
      comm_agg.invoiced_etb AS "commissionsInvoicedEtb",
      comm_agg.unbilled_etb AS "commissionsUnbilledEtb",
      (SELECT COUNT(*)::int FROM venue_payout_accounts WHERE verified = false) AS "unverifiedPayoutAccountsCount",
      wallet_agg.low_cnt AS "lowCreditPartnersCount",
      wallet_agg.delisted_cnt AS "delistedPartnersCount",
      (SELECT COUNT(*)::int FROM chat_moderation_flags WHERE status = 'open') AS "openModerationFlagsCount",
      (
        SELECT COUNT(*)::int
        FROM latest_inq_msg lm
        INNER JOIN inquiry_conversations c ON c.id = lm.conversation_id
        WHERE lm.sender_id = c.customer_id
      ) AS "unansweredConciergeInquiriesCount"
    FROM ticket_agg, pay_agg, comm_agg, payout_agg, wallet_agg
  `);

  const superAggPromise = isSuperAdmin
    ? db.execute<Record<string, unknown>>(sql`
        WITH stmt_agg AS (
          SELECT
            COUNT(*) FILTER (WHERE status = 'open')::int AS open_cnt,
            COALESCE(SUM(GREATEST(0, total_amount_etb - paid_amount_etb)) FILTER (WHERE status = 'open'), 0)::int AS open_etb,
            COUNT(*) FILTER (WHERE status = 'overdue')::int AS overdue_cnt,
            COALESCE(SUM(GREATEST(0, total_amount_etb - paid_amount_etb)) FILTER (WHERE status = 'overdue'), 0)::int AS overdue_etb
          FROM fee_statements
        ),
        vendor_agg AS (
          SELECT
            COUNT(*)::int AS total_cnt,
            COUNT(*) FILTER (WHERE verified = true)::int AS verified_cnt,
            COUNT(*) FILTER (WHERE boost_status = 'boosted')::int AS boosted_cnt
          FROM vendors
        )
        SELECT
          stmt_agg.open_cnt AS "openStatementsCount",
          stmt_agg.open_etb AS "openStatementsEtb",
          stmt_agg.overdue_cnt AS "overdueStatementsCount",
          stmt_agg.overdue_etb AS "overdueStatementsEtb",
          (SELECT COUNT(*)::int FROM subscriptions WHERE status IN ('past_due', 'suspended')) AS "pastDueOrSuspendedSubsCount",
          vendor_agg.total_cnt AS "vendorsCount",
          vendor_agg.verified_cnt AS "verifiedVendorsCount",
          vendor_agg.boosted_cnt AS "boostedVendorsCount",
          (
            SELECT COALESCE(SUM(ABS(amount_etb)), 0)::int
            FROM partner_credit_ledger
            WHERE entry_type IN ('booking_commission_debit', 'vendor_commission_debit', 'delta_commission_debit')
          ) AS "creditsConsumedEtb"
        FROM stmt_agg, vendor_agg
      `)
    : Promise.resolve(null);

  const [venuesRes, allBookings, opsRes, superRes] = await Promise.all([
    venuesPromise,
    bookingsPromise,
    opsAggPromise,
    superAggPromise,
  ]);

  const allVenues = venuesRes.rows as unknown as VenueAggRow[];
  const ops = opsRes.rows[0] as unknown as OpsAggRow;

  // Single-pass aggregation over minimal booking rows
  const bookingsByStatus: Record<string, number> = {
    requested: 0,
    confirmed: 0,
    cancelled: 0,
  };
  let expiringHolds24hCount = 0;
  let confirmedCount = 0;
  let gmvConfirmedEtb = 0;
  let gmv30dEtb = 0;
  let gmvPrev30dEtb = 0;
  let nonCancelledCount = 0;
  let nonCancelledGuestSum = 0;

  const venueInfoMap = new Map<string, { name: string; area: string }>();
  const venuesByStatus = { published: 0, draft: 0, archived: 0 };
  const venuesByMode = { concierge_managed: 0, co_managed: 0, self_managed: 0 };
  const subcityMap = new Map<
    string,
    { area: string; venuesCount: number; confirmedBookingsCount: number; confirmedGmvEtb: number }
  >();

  let conciergeVenuesCount = 0;
  let incompleteConciergeVenuesCount = 0;
  let readinessSum = 0;
  let verifiedVenuesCount = 0;
  let boostedVenuesCount = 0;

  for (const v of allVenues) {
    venueInfoMap.set(v.id, { name: v.name, area: v.area });
    venuesByStatus[v.listingStatus] = (venuesByStatus[v.listingStatus] ?? 0) + 1;
    venuesByMode[v.managementMode] = (venuesByMode[v.managementMode] ?? 0) + 1;
    if (v.verified) verifiedVenuesCount += 1;
    if (v.boostStatus === "boosted") boostedVenuesCount += 1;

    if (v.managementMode === "concierge_managed" || v.managementMode === "co_managed") {
      conciergeVenuesCount += 1;
      const passed =
        (v.hasDescription ? 1 : 0) +
        (v.hasPhotos ? 1 : 0) +
        (Number(v.hallCount) > 0 ? 1 : 0) +
        (Number(v.activePkgCount) > 0 ? 1 : 0);
      const score = Math.round((passed / 4) * 100);
      readinessSum += score;
      if (score < 100) incompleteConciergeVenuesCount += 1;
    }

    if (isSuperAdmin) {
      const entry = subcityMap.get(v.area) ?? {
        area: v.area,
        venuesCount: 0,
        confirmedBookingsCount: 0,
        confirmedGmvEtb: 0,
      };
      entry.venuesCount += 1;
      subcityMap.set(v.area, entry);
    }
  }

  const venueStatsMap = new Map<
    string,
    { venueId: string; name: string; area: string; confirmedBookingsCount: number; confirmedGmvEtb: number }
  >();

  for (const b of allBookings) {
    bookingsByStatus[b.status] = (bookingsByStatus[b.status] ?? 0) + 1;
    const createdMs = b.createdAt.getTime();

    if (
      b.status === "requested" &&
      b.holdExpiresAt &&
      b.holdExpiresAt.getTime() <= twentyFourHoursFromNowMs
    ) {
      expiringHolds24hCount += 1;
    }

    if (b.status !== "cancelled") {
      nonCancelledCount += 1;
      nonCancelledGuestSum += b.guestCount;
    }

    if (b.status === "confirmed") {
      confirmedCount += 1;
      gmvConfirmedEtb += b.subtotalEtb;
      if (createdMs >= thirtyDaysAgoMs) {
        gmv30dEtb += b.subtotalEtb;
      } else if (createdMs >= sixtyDaysAgoMs) {
        gmvPrev30dEtb += b.subtotalEtb;
      }

      if (isSuperAdmin) {
        const info = venueInfoMap.get(b.venueId) ?? { name: "Partner Venue", area: "Addis Ababa" };
        const cityEntry = subcityMap.get(info.area) ?? {
          area: info.area,
          venuesCount: 0,
          confirmedBookingsCount: 0,
          confirmedGmvEtb: 0,
        };
        cityEntry.confirmedBookingsCount += 1;
        cityEntry.confirmedGmvEtb += b.subtotalEtb;
        subcityMap.set(info.area, cityEntry);

        const vEntry = venueStatsMap.get(b.venueId) ?? {
          venueId: b.venueId,
          name: info.name,
          area: info.area,
          confirmedBookingsCount: 0,
          confirmedGmvEtb: 0,
        };
        vEntry.confirmedBookingsCount += 1;
        vEntry.confirmedGmvEtb += b.subtotalEtb;
        venueStatsMap.set(b.venueId, vEntry);
      }
    }
  }

  const ticketsByStatus: Record<string, number> = {
    open: Number(ops.ticketsOpen ?? 0),
    in_progress: Number(ops.ticketsInProgress ?? 0),
    resolved: Number(ops.ticketsResolved ?? 0),
  };

  const commissionsSettledEtb = Number(ops.commissionsSettledEtb ?? 0);
  const creditTopupsSettledEtb = Number(ops.creditTopupsSettledEtb ?? 0);
  const subscriptionsSettledEtb = Number(ops.subscriptionsSettledEtb ?? 0);
  const boostsSettledEtb = Number(ops.boostsSettledEtb ?? 0);

  const overview = {
    venuesCount: allVenues.length,
    hallsCount: Number(ops.hallsCount ?? 0),
    bookingsCount: allBookings.length,
    bookingsByStatus,
    ticketsCount: Number(ops.ticketsTotal ?? 0),
    ticketsByStatus,
    auditLogsCount: Number(ops.auditLogsCount ?? 0),
    pendingPaymentsCount: Number(ops.pendingPaymentsCount ?? 0),
    pendingPayoutsCount: Number(ops.pendingPayoutsCount ?? 0),
    pendingPayoutsEtb: Number(ops.pendingPayoutsEtb ?? 0),
    settledPlatformRevenueEtb:
      commissionsSettledEtb +
      creditTopupsSettledEtb +
      subscriptionsSettledEtb +
      boostsSettledEtb,
    lowCreditPartnersCount: Number(ops.lowCreditPartnersCount ?? 0),
    delistedPartnersCount: Number(ops.delistedPartnersCount ?? 0),
    escalatedPaymentsCount: Number(ops.escalatedPaymentsCount ?? 0),
    openModerationFlagsCount: Number(ops.openModerationFlagsCount ?? 0),
    bookingTrend: buildBookingTrend(allBookings, now),
  };

  const opsMetrics = {
    queues: {
      pendingPaymentsCount: Number(ops.pendingPaymentsCount ?? 0),
      oldestPendingPaymentHours: Number(ops.oldestPendingPaymentHours ?? 0),
      expiringHolds24hCount,
      unverifiedPayoutAccountsCount: Number(ops.unverifiedPayoutAccountsCount ?? 0),
      lowCreditPartnersCount: Number(ops.lowCreditPartnersCount ?? 0),
      delistedPartnersCount: Number(ops.delistedPartnersCount ?? 0),
      escalatedPaymentsCount: Number(ops.escalatedPaymentsCount ?? 0),
      openModerationFlagsCount: Number(ops.openModerationFlagsCount ?? 0),
    },
    conciergeReadiness: {
      conciergeVenuesCount,
      incompleteConciergeVenuesCount,
      averageReadinessPct:
        conciergeVenuesCount > 0 ? Math.round(readinessSum / conciergeVenuesCount) : 100,
      unansweredConciergeInquiriesCount: Number(ops.unansweredConciergeInquiriesCount ?? 0),
    },
    supportSla: {
      openTicketsCount: ticketsByStatus.open,
      inProgressTicketsCount: ticketsByStatus.in_progress,
      staleOpenTickets24hCount: Number(ops.staleOpenTickets24h ?? 0),
      avgResolutionHours: Number(ops.avgResolutionHours ?? 0),
    },
  };

  if (!isSuperAdmin || !superRes) {
    return { overview, superAdminMetrics: null, opsMetrics };
  }

  const sa = superRes.rows[0] as unknown as SuperAdminAggRow;
  const succeededPaymentsCount = Number(ops.succeededPaymentsCount ?? 0);
  const rejectedPaymentsCount = Number(ops.rejectedPaymentsCount ?? 0);
  const processedPaymentsCount = succeededPaymentsCount + rejectedPaymentsCount;
  const paymentRejectionRatePct =
    processedPaymentsCount > 0 ? Math.round((rejectedPaymentsCount / processedPaymentsCount) * 100) : 0;

  const topSubcities = Array.from(subcityMap.values())
    .sort(
      (a, b) =>
        b.confirmedGmvEtb - a.confirmedGmvEtb ||
        b.confirmedBookingsCount - a.confirmedBookingsCount ||
        b.venuesCount - a.venuesCount
    )
    .slice(0, 5);

  const topVenues = Array.from(venueStatsMap.values())
    .sort(
      (a, b) =>
        b.confirmedGmvEtb - a.confirmedGmvEtb ||
        b.confirmedBookingsCount - a.confirmedBookingsCount ||
        a.name.localeCompare(b.name)
    )
    .slice(0, 5);

  const superAdminMetrics = {
    gmvConfirmedEtb,
    gmv30dEtb,
    gmvPrev30dEtb,
    averageBookingValueEtb: confirmedCount > 0 ? Math.round(gmvConfirmedEtb / confirmedCount) : 0,
    revenueBySource: {
      commissionsSettledEtb,
      creditTopupsSettledEtb,
      creditsConsumedEtb: Number(sa.creditsConsumedEtb ?? 0),
      subscriptionsSettledEtb,
      boostsSettledEtb,
      commissionsInvoicedEtb: Number(ops.commissionsInvoicedEtb ?? 0),
      commissionsUnbilledEtb: Number(ops.commissionsUnbilledEtb ?? 0),
    },
    receivablesRisk: {
      openStatementsCount: Number(sa.openStatementsCount ?? 0),
      openStatementsEtb: Number(sa.openStatementsEtb ?? 0),
      overdueStatementsCount: Number(sa.overdueStatementsCount ?? 0),
      overdueStatementsEtb: Number(sa.overdueStatementsEtb ?? 0),
      pastDueOrSuspendedSubsCount: Number(sa.pastDueOrSuspendedSubsCount ?? 0),
      paymentRejectionRatePct,
    },
    supplyHealth: {
      venuesByStatus,
      venuesByMode,
      verifiedVenuesCount,
      boostedVenuesCount,
      vendorsCount: Number(sa.vendorsCount ?? 0),
      verifiedVendorsCount: Number(sa.verifiedVendorsCount ?? 0),
      boostedVendorsCount: Number(sa.boostedVendorsCount ?? 0),
      topSubcities,
      topVenues,
    },
    funnel: {
      confirmationRatePct:
        allBookings.length > 0 ? Math.round((confirmedCount / allBookings.length) * 100) : 0,
      cancellationRatePct:
        allBookings.length > 0
          ? Math.round(((bookingsByStatus.cancelled ?? 0) / allBookings.length) * 100)
          : 0,
      averageGuestCount: nonCancelledCount > 0 ? Math.round(nonCancelledGuestSum / nonCancelledCount) : 0,
    },
  };

  return { overview, superAdminMetrics, opsMetrics };
}
