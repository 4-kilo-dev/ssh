import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { partnerApi } from "@/api/partner";
import { useBookings, useMyVenue } from "@/api/queries";
import { splitBookings } from "@/features/bookings";
import { VenueContext } from "@/features/PartnerControls";
import { VenuePackages } from "@/features/VenuePackages";
import { VenuePayoutAccounts } from "@/features/VenuePayoutAccounts";
import { VenueTeam } from "@/features/VenueTeam";
import { useT, type CopyKey } from "@/i18n";
import { Notice } from "@/ui/Layout";
import { Segmented } from "@/ui/Segmented";
import { EmptyState, ErrorView } from "@/ui/States";
import { KeyValue, ListRow, RowGroup, SectionTitle, StatGrid, StatusBadge, etb, work } from "@/ui/Work";
import { WorkPage } from "@/ui/WorkPage";

type Section = "overview" | "packages" | "team" | "payouts";

/** Venue workspace: how the venue is doing, packages, team and payout accounts. */
export default function VenueBusiness() {
  const t = useT();
  const params = useLocalSearchParams<{ section?: string }>();
  const [section, setSection] = useState<Section>(params.section === "payouts" ? "payouts" : "overview");
  const venueQ = useMyVenue();
  const venue = venueQ.data;
  const kpis = useQuery({ queryKey: ["venueKpis", venue?.id], queryFn: () => partnerApi.venueKpis(venue!.id), enabled: Boolean(venue) });
  const bookings = useBookings();
  // Same definition as the Requests tab, so the two numbers always agree.
  const newRequests = splitBookings(bookings.data ?? []).upcoming.filter((b) => b.status === "requested").length;
  const sections: Section[] = ["overview", "packages", "team", ...(venueQ.canManage ? (["payouts"] as const) : [])];
  const stats = kpis.data;

  return (
    <WorkPage title={t("venueBusinessTitle")} query={{ ...venueQ, refetch: async () => Promise.all([venueQ.refetch(), kpis.refetch(), bookings.refetch()]) }}>
      {!venue ? (
        <EmptyState icon="business-outline" title={t("noManagedVenue")} />
      ) : (
        <>
          <VenueContext />
          <Segmented<Section>
            value={section}
            onChange={setSection}
            style={{ marginHorizontal: 0, marginBottom: 0 }}
            options={sections.map((s) => ({ key: s, label: t(`ws_${s}` as CopyKey) }))}
          />
          {section === "overview" ? (
            kpis.isError ? (
              <ErrorView error={kpis.error} onRetry={() => kpis.refetch()} />
            ) : stats ? (
              <>
                <StatGrid
                  items={[
                    { label: t("newRequests"), value: newRequests, tone: newRequests ? "warning" : undefined },
                    { label: t("events7d"), value: stats.capacity.upcomingEvents7dCount },
                    { label: t("occupancy30d"), value: `${stats.capacity.occupancy30dPct}%` },
                    { label: t("expiringHolds"), value: stats.capacity.expiringHoldsCount, tone: stats.capacity.expiringHoldsCount ? "warning" : undefined },
                    { label: t("unreadInquiries"), value: stats.funnel.unreadInquiriesCount },
                    { label: t("inquiriesWon"), value: `${stats.funnel.inquiryToBookingConversionPct}%` },
                  ]}
                />
                <RowGroup title={t("listingReadiness")}>
                  <KeyValue label={t("readinessComplete", { n: stats.readiness.completenessPct })} value={stats.readiness.verified ? t("verifiedYes") : t("verifiedNo")} />
                  <KeyValue label={t("subscriptionLabel")} value={<StatusBadge status={stats.readiness.subscriptionStatus} />} />
                  {stats.readiness.missingItems.map((item) => (
                    <ListRow key={item} icon="alert-circle-outline" title={item} />
                  ))}
                </RowGroup>
                {stats.canViewFinancials && stats.financials ? (
                  <View style={work.stack}>
                    <SectionTitle>{t("money30")}</SectionTitle>
                    <StatGrid
                      items={[
                        { label: t("confirmedRevenue"), value: etb(stats.financials.confirmedGrossEtb) },
                        { label: t("depositsCollected"), value: etb(stats.financials.depositsCollectedEtb) },
                        { label: t("balanceDue"), value: etb(stats.financials.remainingBalanceDueEtb) },
                      ]}
                    />
                  </View>
                ) : null}
                {stats.capacity.hallUtilization.length ? (
                  <RowGroup title={t("hallOccupancy")}>
                    {stats.capacity.hallUtilization.map((h) => (
                      <KeyValue key={h.hallId} label={h.hallName} value={`${h.utilizationPct}%`} />
                    ))}
                  </RowGroup>
                ) : null}
              </>
            ) : (
              <ListRow title="…" />
            )
          ) : section === "packages" ? (
            <VenuePackages key={venue.id} venueId={venue.id} canManage={venueQ.canManage} />
          ) : section === "team" ? (
            <VenueTeam key={venue.id} venueId={venue.id} canOwn={venueQ.canOwn} />
          ) : venueQ.canManage ? (
            <VenuePayoutAccounts key={venue.id} venueId={venue.id} canOwn={venueQ.canOwn} />
          ) : (
            <Notice>{t("payoutsNeedManager")}</Notice>
          )}
        </>
      )}
    </WorkPage>
  );
}
