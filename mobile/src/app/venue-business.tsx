import { useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { partnerApi } from "@/api/partner";
import { useMyVenue, usePullRefresh } from "@/api/queries";
import { etb, Metrics, Panel, partnerContent, readable, VenueContext } from "@/features/PartnerControls";
import { VenuePackages } from "@/features/VenuePackages";
import { VenueTeam } from "@/features/VenueTeam";
import { VenuePayoutAccounts } from "@/features/VenuePayoutAccounts";
import { colors } from "@/theme";
import { Button } from "@/ui/Button";
import { Chip } from "@/ui/Chip";
import { Notice, layout } from "@/ui/Layout";
import { EmptyState, ErrorView, LoadingView } from "@/ui/States";
import { Text } from "@/ui/Text";

type Section = "overview" | "packages" | "team" | "payouts";
export default function VenueBusiness() {
  const params = useLocalSearchParams<{section?: string}>();
  const [section, setSection] = useState<Section>(params.section === "payouts" ? "payouts" : "overview");
  const router = useRouter();
  const venueQ = useMyVenue();
  const venue = venueQ.data;
  const kpis = useQuery({queryKey: ["venueKpis", venue?.id], queryFn: () => partnerApi.venueKpis(venue!.id), enabled: Boolean(venue)});
  const {refreshing, onRefresh} = usePullRefresh(async () => {await venueQ.refetch(); if (venue) await kpis.refetch();});
  if (venueQ.isPending) return <LoadingView />;
  if (venueQ.isError) return <ErrorView error={venueQ.error} onRetry={() => venueQ.refetch()} />;
  if (!venue) return <EmptyState icon="business-outline" title="No managed venue" />;
  const stats = kpis.data;
  return <View style={layout.screen}><Stack.Screen options={{title: "Venue business"}} /><VenueContext />
    <ScrollView contentContainerStyle={partnerContent} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.teal} />} keyboardShouldPersistTaps="handled">
      <View style={layout.wrap}>{(["overview", "packages", "team", ...(venueQ.canManage ? ["payouts"] : [])] as Section[]).map(s => <Chip key={s} label={s === "payouts" ? "Payout accounts" : readable(s)} selected={section === s} onPress={() => setSection(s)} />)}</View>
      {section === "overview" ? <>
        <Notice>{`${venue.name} · ${readable(venue.listingStatus)} · ${readable(venue.managementMode)}`}</Notice>
        {venueQ.canManage ? <Button title="Billing, payments & promotion" variant="secondary" onPress={() => router.push({pathname: "/partner-finance", params: {partnerType: "venue", partnerId: venue.id}})} /> : null}
        {kpis.isPending ? <LoadingView /> : kpis.isError ? <ErrorView error={kpis.error} onRetry={() => kpis.refetch()} /> : stats ? <>
          <Metrics items={[["Pending requests", stats.capacity.pendingRequestsCount], ["Events next 7 days", stats.capacity.upcomingEvents7dCount], ["30-day occupancy", `${stats.capacity.occupancy30dPct}%`], ["Expiring holds", stats.capacity.expiringHoldsCount], ["Unread inquiries", stats.funnel.unreadInquiriesCount], ["Inquiry conversion", `${stats.funnel.inquiryToBookingConversionPct}%`]]} />
          <Panel title="Listing readiness"><Text>{`${stats.readiness.completenessPct}% complete · ${stats.readiness.verified ? "Verified" : "Not verified"}`}</Text>{stats.readiness.missingItems.map(item => <Text key={item}>• {item}</Text>)}<Text>Subscription: {readable(stats.readiness.subscriptionStatus)}</Text></Panel>
          {stats.canViewFinancials && stats.financials ? <Metrics items={[["Confirmed revenue", etb(stats.financials.confirmedGrossEtb)], ["Deposits collected", etb(stats.financials.depositsCollectedEtb)], ["Balance due", etb(stats.financials.remainingBalanceDueEtb)], ["Pending payouts", etb(stats.financials.pendingPayoutsEtb)]]} /> : null}
          {stats.capacity.hallUtilization.length ? <Panel title="Hall occupancy over 30 days">{stats.capacity.hallUtilization.map(h => <Text key={h.hallId}>{h.hallName}: {h.utilizationPct}%</Text>)}</Panel> : null}
        </> : null}
      </> : section === "packages" ? <VenuePackages key={venue.id} venueId={venue.id} canManage={venueQ.canManage} /> : section === "team" ? <VenueTeam key={venue.id} venueId={venue.id} canOwn={venueQ.canOwn} /> : venueQ.canManage ? <VenuePayoutAccounts key={venue.id} venueId={venue.id} canOwn={venueQ.canOwn} /> : <Notice>Payout accounts require manager access.</Notice>}
    </ScrollView>
  </View>;
}
