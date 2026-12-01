import { View } from "react-native";
import { useRouter } from "expo-router";
import type { MetricGroup } from "@/api/admin";
import { num, useAdminVendors, useOverview } from "@/features/admin/data";
import { AdminPage, useSuperAdmin } from "@/ui/Admin";
import { ActionRow, Hero, KeyValue, ListRow, RowGroup, SectionTitle, StatGrid, etb, etbShort, plural, work } from "@/ui/Work";

/**
 * Today: what needs someone first, then how the platform is doing.
 * Each task opens the list it belongs to, already filtered.
 */
export default function Today() {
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
    { count: num(o, "pendingPaymentsCount"), title: "Payments to verify", detail: "Check the receipt, then approve or reject", onPress: () => goMoney("payments") },
    { count: num(o, "pendingPayoutsCount"), title: "Payouts due", detail: `${etb(num(o, "pendingPayoutsEtb"))} to send to venues`, onPress: () => goMoney("payouts") },
    { count: (vendors.data ?? []).filter((v) => v.applicationStatus === "pending").length, title: "Vendor applications", detail: "Waiting for review", onPress: () => goPartners("vendors", "pending") },
    { count: num(ops, "queues.unverifiedPayoutAccountsCount"), title: "Payout accounts to verify", detail: "Venues can't be paid until checked", onPress: () => goPartners("venues", "all") },
    ...(superAdmin
      ? [
          { count: num(ops, "supportSla.openTicketsCount"), title: "Open support tickets", detail: staleText(ops), onPress: () => router.push("/admin-tickets") },
          { count: num(biz, "receivablesRisk.overdueStatementsCount"), title: "Overdue fee statements", detail: etb(num(biz, "receivablesRisk.overdueStatementsEtb")), onPress: () => goMoney("fees") },
        ]
      : []),
  ].filter((t) => t.count > 0);

  const waiting = tasks.reduce((sum, t) => sum + t.count, 0);
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  const waitingBookings = num(o, "bookingsByStatus.requested");

  return (
    <AdminPage title="Today" tab query={overview}>
      <Hero
        eyebrow={today}
        title={waiting ? `${plural(waiting, "item")} waiting` : "You're all caught up"}
        subtitle={superAdmin ? "Super Admin" : "Operations"}
      />

      <RowGroup title="Needs action">
        {tasks.length ? (
          tasks.map((t) => <ActionRow key={t.title} {...t} />)
        ) : (
          <ListRow icon="checkmark-done-outline" title="Nothing is waiting" subtitle="New payments, payouts and applications will show up here." />
        )}
      </RowGroup>

      <View style={work.stack}>
        <SectionTitle>Platform</SectionTitle>
        <StatGrid
          items={[
            { label: "Venues", value: num(o, "venuesCount"), hint: plural(num(o, "hallsCount"), "hall") },
            { label: "Bookings", value: num(o, "bookingsCount"), hint: `${waitingBookings} waiting · ${num(o, "bookingsByStatus.confirmed")} confirmed` },
            { label: "Platform revenue", value: etbShort(num(o, "settledPlatformRevenueEtb")), hint: "Settled so far" },
            { label: "Payouts due", value: etbShort(num(o, "pendingPayoutsEtb")), hint: plural(num(o, "pendingPayoutsCount"), "venue"), tone: num(o, "pendingPayoutsCount") ? "warning" : undefined },
          ]}
        />
      </View>

      <RowGroup title="Keep an eye on">
        <KeyValue label="Booking holds ending in 24 h" value={num(ops, "queues.expiringHolds24hCount")} />
        <KeyValue label="Unanswered concierge inquiries" value={num(ops, "conciergeReadiness.unansweredConciergeInquiriesCount")} />
        <KeyValue label="Oldest payment waiting" value={`${num(ops, "queues.oldestPendingPaymentHours")} h`} />
        <KeyValue label="Concierge venues ready" value={`${num(ops, "conciergeReadiness.averageReadinessPct")}%`} />
      </RowGroup>

      {superAdmin && biz ? <Business biz={biz} /> : null}
    </AdminPage>
  );
}

function staleText(ops: MetricGroup | undefined) {
  const stale = num(ops, "supportSla.staleOpenTickets24hCount");
  return stale ? `${stale} open for more than a day` : "Reply and record a resolution";
}

function Business({ biz }: { biz: MetricGroup }) {
  const gmv = num(biz, "gmv30dEtb");
  const prev = num(biz, "gmvPrev30dEtb");
  const change = prev > 0 ? Math.round(((gmv - prev) / prev) * 100) : null;
  const revenue = num(biz, "revenueBySource.commissionsSettledEtb") + num(biz, "revenueBySource.subscriptionsSettledEtb") + num(biz, "revenueBySource.boostsSettledEtb");
  const areas = Array.isArray(biz.supplyHealth && (biz.supplyHealth as MetricGroup).topSubcities)
    ? ((biz.supplyHealth as MetricGroup).topSubcities as MetricGroup[])
    : [];

  return (
    <>
      <View style={work.stack}>
        <SectionTitle>Business · last 30 days</SectionTitle>
        <StatGrid
          items={[
            { label: "Bookings value", value: etbShort(gmv), hint: change === null ? "No earlier period to compare" : `${change >= 0 ? "+" : ""}${change}% vs previous 30 days`, tone: change !== null && change < 0 ? "danger" : undefined },
            { label: "Average booking", value: etbShort(num(biz, "averageBookingValueEtb")) },
            { label: "Revenue collected", value: etbShort(revenue), hint: "All sources" },
            { label: "Fees owed to us", value: etbShort(num(biz, "receivablesRisk.openStatementsEtb")), hint: plural(num(biz, "receivablesRisk.openStatementsCount"), "open statement") },
            { label: "Requests confirmed", value: `${num(biz, "funnel.confirmationRatePct")}%`, hint: `${num(biz, "funnel.cancellationRatePct")}% cancelled` },
            { label: "Average party", value: `${num(biz, "funnel.averageGuestCount")} guests` },
          ]}
        />
      </View>

      <RowGroup title="Revenue by source">
        <KeyValue label="Commission" value={etb(num(biz, "revenueBySource.commissionsSettledEtb"))} />
        <KeyValue label="Subscriptions" value={etb(num(biz, "revenueBySource.subscriptionsSettledEtb"))} />
        <KeyValue label="Boosts" value={etb(num(biz, "revenueBySource.boostsSettledEtb"))} />
        <KeyValue label="Commission not yet billed" value={etb(num(biz, "revenueBySource.commissionsUnbilledEtb"))} />
      </RowGroup>

      <RowGroup title="Partners">
        <KeyValue label="Live venues" value={`${num(biz, "supplyHealth.venuesByStatus.published")} (${num(biz, "supplyHealth.verifiedVenuesCount")} verified)`} />
        <KeyValue label="Draft venues" value={num(biz, "supplyHealth.venuesByStatus.draft")} />
        <KeyValue label="Vendors" value={`${num(biz, "supplyHealth.vendorsCount")} (${num(biz, "supplyHealth.verifiedVendorsCount")} verified)`} />
        <KeyValue label="Boosted" value={`${num(biz, "supplyHealth.boostedVenuesCount")} venues · ${num(biz, "supplyHealth.boostedVendorsCount")} vendors`} />
      </RowGroup>

      {areas.length ? (
        <RowGroup title="Top areas">
          {areas.map((a, i) => (
            <ListRow
              key={String(a.area)}
              title={`${i + 1}. ${String(a.area)}`}
              subtitle={`${num(a, "confirmedBookingsCount")} confirmed · ${plural(num(a, "venuesCount"), "venue")}`}
              value={etb(num(a, "confirmedGmvEtb"))}
            />
          ))}
        </RowGroup>
      ) : null}
    </>
  );
}
