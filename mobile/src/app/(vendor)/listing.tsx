import { Questions } from "@/features/Questions";
import { useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { partnerApi } from "@/api/partner";
import { useMyVendors, usePullRefresh } from "@/api/queries";

import { VendorCard } from "@/features/VendorCard";
import { etb, Metrics, Panel, partnerContent, readable } from "@/features/PartnerControls";
import { useT } from "@/i18n";
import { colors } from "@/theme";
import { Button } from "@/ui/Button";
import { Chip } from "@/ui/Chip";
import { IconButton, Notice, TabHeader, layout } from "@/ui/Layout";
import { EmptyState, ErrorView, LoadingView } from "@/ui/States";
import { Text } from "@/ui/Text";

export default function Listing() {
  const t = useT();
  const router = useRouter();
  const mine = useMyVendors();
  const [selectedId, setSelectedId] = useState<string>();
  const vendor = mine.data?.find((v) => v.id === selectedId) ?? mine.data?.[0];
  const kpis = useQuery({
    queryKey: ["vendorKpis", vendor?.id],
    queryFn: () => partnerApi.vendorKpis(vendor!.id),
    enabled: Boolean(vendor),
  });
  const { refreshing, onRefresh } = usePullRefresh(async () => {
    await Promise.all([mine.refetch(), ...(vendor ? [kpis.refetch()] : [])]);
  });
  const header = (
    <TabHeader
      title={t("listingTitle")}
      right={<IconButton icon="person-outline" label={t("meTitle")} onPress={() => router.push("/me")} />}
    />
  );
  if (mine.isPending)
    return (
      <View style={layout.screen}>
        {header}
        <LoadingView />
      </View>
    );
  if (mine.isError)
    return (
      <View style={layout.screen}>
        {header}
        <ErrorView error={mine.error} onRetry={() => mine.refetch()} />
      </View>
    );
  if (!vendor)
    return (
      <View style={layout.screen}>
        {header}
        <EmptyState
          icon="storefront-outline"
          title="Start your vendor application"
          body="Tell customers about your business, pricing, services, and portfolio. Applications are reviewed before appearing in the directory."
          actionLabel="Apply as a vendor"
          onAction={() => router.push("/vendor-apply")}
        />
      </View>
    );
  const stats = kpis.data;
  return (
    <View style={layout.screen}>
      {header}
      <ScrollView
        contentContainerStyle={partnerContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.teal} />
        }
      >
        {(mine.data?.length ?? 0) > 1 ? (
          <View style={layout.wrap}>
            {mine.data!.map((v) => (
              <Chip
                key={v.id}
                label={v.name}
                selected={v.id === vendor.id}
                onPress={() => setSelectedId(v.id)}
              />
            ))}
          </View>
        ) : null}
        <VendorCard vendor={vendor} />
        <Questions key={vendor.id} kind="vendor" id={vendor.id} manage />
        <Notice
          tone={vendor.applicationStatus === "approved" ? "info" : "warning"}
        >{`Application: ${readable(vendor.applicationStatus)} · Listing: ${readable(vendor.status)}${vendor.reviewNote ? `\n${vendor.reviewNote}` : ""}`}</Notice>
        <View style={layout.wrap}>
          <Button
            title="Edit profile"
            icon="create-outline"
            variant="secondary"
            onPress={() => router.push({ pathname: "/vendor-profile", params: { vendorId: vendor.id } })}
          />
          <Button
            title="Inquiries"
            icon="chatbubbles-outline"
            onPress={() => router.push({ pathname: "/partner-inquiries", params: { vendorId: vendor.id } })}
          />
          <Button
            title="Billing & promotion"
            icon="card-outline"
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: "/partner-finance",
                params: { partnerType: "vendor", partnerId: vendor.id },
              })
            }
          />
        </View>
        {kpis.isPending ? (
          <LoadingView />
        ) : kpis.isError ? (
          <ErrorView error={kpis.error} onRetry={() => kpis.refetch()} />
        ) : stats ? (
          <>
            <Metrics
              items={[
                ["New inquiries", stats.inquiries.newCount],
                ["Confirmed events", stats.inquiries.upcomingConfirmedCount],
                ["Inquiry conversion", `${stats.inquiries.conversionRatePct}%`],
                ["Directory rank", stats.directoryRank.overallRank],
              ]}
            />
            <Panel title="Visibility & billing">
              <Text>
                {stats.visibility.verified ? "Verified business" : "Not verified"} ·{" "}
                {readable(stats.visibility.boostStatus)}
              </Text>
              <Text>{`Subscription: ${readable(stats.billing.subscriptionStatus)}`}</Text>
              {stats.billing.renewalDaysRemaining !== null ? (
                <Text>{`${stats.billing.renewalDaysRemaining} days until renewal`}</Text>
              ) : null}
              <Text>{`Open fees: ${etb(stats.billing.openStatementsEtb)} · Overdue: ${etb(stats.billing.overdueStatementsEtb)}`}</Text>
            </Panel>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
