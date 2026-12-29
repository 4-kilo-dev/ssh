import { useT } from "@/i18n";
import { View } from "react-native";
import { useRouter } from "expo-router";
import type { MetricGroup } from "@/api/admin";
import { num, useAdminVendors, useOverview } from "@/features/admin/data";
import { AdminPage, useSuperAdmin } from "@/ui/Admin";
import { ActionRow, Hero, KeyValue, ListRow, RowGroup, SectionTitle, StatGrid, etb, etbShort, work } from "@/ui/Work";

/**
 * Today: what needs someone first, then how the platform is doing.
 * Each task opens the list it belongs to, already filtered.
 */
export default function Today() {
  const t = useT();
  const router = useRouter();
  const superAdmin = useSuperAdmin();
  const overview = useOverview();
  const vendors = useAdminVendors();
  const o = overview.data?.overview;
  const ops = overview.data?.opsMetrics;
  const biz = overview.data?.superAdminMetrics;

  const at = () => String(Date.now());
  const goMoney = (view: string) => router.navigate({ pathname: "/admin-money", params: { view, at: at() } });
  const goPartners = (view: string, filter: string) => router.navigate({ pathname: "/admin-partners", params: { view, filter, at: at() } });

  const tasks = [
    { count: num(o, "pendingPaymentsCount"), title: t("s_payments_to_verify"), detail: t("s_check_the_receipt_then_approve_or_re"), onPress: () => goMoney("payments") },
    { count: num(ops, "queues.escalatedPaymentsCount"), title: t("s_escalated_payments"), detail: t("s_overdue_for_verification"), tone: "danger" as const, onPress: () => goMoney("payments") },
    { count: num(ops, "queues.openModerationFlagsCount"), title: t("s_chat_flags_to_review"), detail: t("s_messages_caught_by_moderation"), onPress: () => router.push("/operations") },
    { count: num(ops, "queues.lowCreditPartnersCount"), title: t("s_partners_low_on_credit"), detail: t("s_call_them_from_the_call_queue"), onPress: () => router.push("/operations") },
    { count: num(ops, "queues.delistedPartnersCount"), title: t("s_partners_hidden_for_no_credit"), detail: t("s_listings_off_until_they_top_up"), onPress: () => router.push("/operations") },
    { count: (vendors.data ?? []).filter((v) => v.applicationStatus === "pending").length, title: t("s_vendor_applications"), detail: t("v_pending"), onPress: () => goPartners("vendors", "pending") },
    { count: num(ops, "queues.unverifiedPayoutAccountsCount"), title: t("s_payout_accounts_to_verify"), detail: t("s_venues_can_t_be_paid_until_checked"), onPress: () => goPartners("venues", "all") },
    ...(superAdmin
      ? [
          { count: num(ops, "supportSla.openTicketsCount"), title: t("s_open_support_tickets"), detail: staleText(ops, t), onPress: () => router.push("/admin-tickets") },
        ]
      : []),
  ].filter((task) => task.count > 0);

  const waiting = tasks.reduce((sum, t) => sum + t.count, 0);
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  const waitingBookings = num(o, "bookingsByStatus.requested");

  return (
    <AdminPage title={t("today")} tab query={overview}>
      <Hero
        title={waiting ? t("todayWaiting", { n: waiting }) : t("todayAllClear")}
        subtitle={`${today} · ${t(superAdmin ? "role_super_admin" : "role_ops_admin")}`}
      />

      <RowGroup title={t("s_needs_action")}>
        {tasks.length ? (
          tasks.map((task) => <ActionRow key={task.title} {...task} />)
        ) : (
          <ListRow icon="checkmark-done-outline" title={t("s_nothing_is_waiting")} subtitle={t("s_new_payments_payouts_and_application")} />
        )}
      </RowGroup>

      <View style={work.stack}>
        <SectionTitle>Platform</SectionTitle>
        <StatGrid
          items={[
            { label: t("s_venues"), value: num(o, "venuesCount"), hint: t("hallsCount", { n: num(o, "hallsCount") }) },
            { label: t("tabBookings"), value: num(o, "bookingsCount"), hint: `${waitingBookings} waiting · ${num(o, "bookingsByStatus.confirmed")} confirmed` },
            { label: t("s_platform_revenue"), value: etbShort(num(o, "settledPlatformRevenueEtb")), hint: t("s_settled_so_far") },
            { label: t("s_low_on_credit"), value: num(ops, "queues.lowCreditPartnersCount"), hint: `${num(ops, "queues.delistedPartnersCount")} hidden`, tone: num(ops, "queues.lowCreditPartnersCount") ? "warning" : undefined },
          ]}
        />
      </View>

      <RowGroup title={t("s_keep_an_eye_on")}>
        <KeyValue label={t("s_booking_holds_ending_in_24_h")} value={num(ops, "queues.expiringHolds24hCount")} />
        <KeyValue label={t("s_unanswered_concierge_inquiries")} value={num(ops, "conciergeReadiness.unansweredConciergeInquiriesCount")} />
        <KeyValue label={t("s_oldest_payment_waiting")} value={`${num(ops, "queues.oldestPendingPaymentHours")} h`} />
        <KeyValue label={t("s_concierge_venues_ready")} value={`${num(ops, "conciergeReadiness.averageReadinessPct")}%`} />
      </RowGroup>

      {superAdmin && biz ? <Business biz={biz} /> : null}
    </AdminPage>
  );
}

function staleText(ops: MetricGroup | undefined, t: ReturnType<typeof useT>) {
  const stale = num(ops, "supportSla.staleOpenTickets24hCount");
  return stale ? t("staleTickets", { n: stale }) : t("replyAndResolve");
}

function Business({ biz }: { biz: MetricGroup }) {
  const t = useT();
  const gmv = num(biz, "gmv30dEtb");
  const prev = num(biz, "gmvPrev30dEtb");
  const change = prev > 0 ? Math.round(((gmv - prev) / prev) * 100) : null;
  const revenue =
    num(biz, "revenueBySource.commissionsSettledEtb") +
    num(biz, "revenueBySource.creditTopupsSettledEtb") +
    num(biz, "revenueBySource.subscriptionsSettledEtb") +
    num(biz, "revenueBySource.boostsSettledEtb");
  const areas = Array.isArray(biz.supplyHealth && (biz.supplyHealth as MetricGroup).topSubcities)
    ? ((biz.supplyHealth as MetricGroup).topSubcities as MetricGroup[])
    : [];

  return (
    <>
      <View style={work.stack}>
        <SectionTitle>Business · last 30 days</SectionTitle>
        <StatGrid
          items={[
            { label: t("s_bookings_value"), value: etbShort(gmv), hint: change === null ? "No earlier period to compare" : `${change >= 0 ? "+" : ""}${change}% vs previous 30 days`, tone: change !== null && change < 0 ? "danger" : undefined },
            { label: t("s_average_booking"), value: etbShort(num(biz, "averageBookingValueEtb")) },
            { label: t("s_revenue_collected"), value: etbShort(revenue), hint: t("s_all_sources") },
            { label: t("s_credits_used"), value: etbShort(num(biz, "revenueBySource.creditsConsumedEtb")), hint: t("s_spent_by_partners") },
            { label: t("s_requests_confirmed"), value: `${num(biz, "funnel.confirmationRatePct")}%`, hint: `${num(biz, "funnel.cancellationRatePct")}% cancelled` },
            { label: t("s_average_party"), value: `${num(biz, "funnel.averageGuestCount")} guests` },
          ]}
        />
      </View>

      <RowGroup title={t("s_revenue_by_source")}>
        <KeyValue label={t("opsCommission")} value={etb(num(biz, "revenueBySource.commissionsSettledEtb"))} />
        <KeyValue label={t("s_credit_top_ups")} value={etb(num(biz, "revenueBySource.creditTopupsSettledEtb"))} />
        <KeyValue label={t("s_subscriptions")} value={etb(num(biz, "revenueBySource.subscriptionsSettledEtb"))} />
        <KeyValue label={t("s_boosts")} value={etb(num(biz, "revenueBySource.boostsSettledEtb"))} />
        <KeyValue label={t("s_commission_not_yet_billed")} value={etb(num(biz, "revenueBySource.commissionsUnbilledEtb"))} />
      </RowGroup>

      <RowGroup title={t("s_partners")}>
        <KeyValue label={t("s_live_venues")} value={`${num(biz, "supplyHealth.venuesByStatus.published")} (${num(biz, "supplyHealth.verifiedVenuesCount")} verified)`} />
        <KeyValue label={t("s_draft_venues")} value={num(biz, "supplyHealth.venuesByStatus.draft")} />
        <KeyValue label={t("tabVendors")} value={`${num(biz, "supplyHealth.vendorsCount")} (${num(biz, "supplyHealth.verifiedVendorsCount")} verified)`} />
        <KeyValue label={t("s_boosted")} value={`${num(biz, "supplyHealth.boostedVenuesCount")} venues · ${num(biz, "supplyHealth.boostedVendorsCount")} vendors`} />
      </RowGroup>

      {areas.length ? (
        <RowGroup title={t("s_top_areas")}>
          {areas.map((a, i) => (
            <ListRow
              key={String(a.area)}
              title={`${i + 1}. ${String(a.area)}`}
              subtitle={t("areaLine", { confirmed: num(a, "confirmedBookingsCount"), venues: num(a, "venuesCount") })}
              value={etb(num(a, "confirmedGmvEtb"))}
            />
          ))}
        </RowGroup>
      ) : null}
    </>
  );
}
