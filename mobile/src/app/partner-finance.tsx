import { Accounts } from "@/features/Accounts";
import { RefreshControl, ScrollView, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { partnerApi } from "@/api/partner";
import { usePullRefresh } from "@/api/queries";
import { useAuth } from "@/auth/AuthProvider";
import { etb, Panel, partnerContent, readable } from "@/features/PartnerControls";
import { colors, space } from "@/theme";
import { Button } from "@/ui/Button";
import { Card, Notice, layout } from "@/ui/Layout";
import { EmptyState, ErrorView, LoadingView } from "@/ui/States";
import { Text } from "@/ui/Text";

export default function PartnerFinance() {
  const { partnerType, partnerId } = useLocalSearchParams<{
    partnerType: "venue" | "vendor";
    partnerId: string;
  }>();
  const { account } = useAuth();
  const router = useRouter();
  const valid = Boolean(account && partnerId && (partnerType === "venue" || partnerType === "vendor"));
  const subscriptions = useQuery({
    queryKey: ["partnerSubscriptions", account?.id],
    queryFn: partnerApi.subscriptions,
    enabled: valid,
  });
  const payments = useQuery({
    queryKey: ["partnerPayments", account?.id, partnerType, partnerId],
    queryFn: () => partnerApi.payments(partnerType === "venue" ? partnerId : undefined),
    enabled: valid,
  });
  const { refreshing, onRefresh } = usePullRefresh(async () => {
    await Promise.all([subscriptions.refetch(), payments.refetch()]);
  });
  const pay = (purpose: string, targetReferenceId?: string) =>
    router.push({
      pathname: "/payment",
      params: { purpose, partnerType, partnerId, ...(targetReferenceId ? { targetReferenceId } : {}) },
    });
  if (!valid) return <EmptyState icon="card-outline" title="Choose a business to view billing" />;
  const sub = subscriptions.data?.subscriptions.find(
    (s) => s.partnerId === partnerId && s.partnerType === partnerType,
  );
  const transactions =
    payments.data?.filter(
      (p) => p.partnerId === partnerId || (partnerType === "venue" && p.venueId === partnerId),
    ) ?? [];
  return (
    <View style={layout.screen}>
      <Stack.Screen options={{ title: "Billing & payments" }} />
      <ScrollView
        contentContainerStyle={partnerContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.teal} />
        }
      >
        <Accounts key={partnerId} partnerType={partnerType} partnerId={partnerId} />
        <Panel title="Annual subscription">
          {subscriptions.isPending ? (
            <LoadingView />
          ) : subscriptions.isError ? (
            <ErrorView error={subscriptions.error} onRetry={() => subscriptions.refetch()} />
          ) : (
            <>
              {sub ? (
                <>
                  <Text>
                    {readable(sub.status)} · {etb(sub.annualFeeEtb)} per year
                  </Text>
                  <Text variant="caption">
                    Period ends {new Date(sub.currentPeriodEnd).toLocaleDateString()}
                  </Text>
                </>
              ) : (
                <Text>No subscription record yet.</Text>
              )}
              <Button
                title="Submit subscription payment"
                variant="secondary"
                onPress={() => pay("annual_subscription")}
              />
            </>
          )}
        </Panel>
        <Panel title="Promote your listing">
          {subscriptions.data ? (
            <Text>
              {etb(subscriptions.data.settings.premiumBoostPriceEtb)} for{" "}
              {subscriptions.data.settings.premiumBoostDurationDays} days
            </Text>
          ) : null}
          <Text variant="caption">Promotion begins after the payment is verified.</Text>
          <Button
            title="Submit promotion payment"
            variant="secondary"
            disabled={!subscriptions.data}
            onPress={() => pay("premium_boost")}
          />
        </Panel>

        <Panel title="Payment history">
          {payments.isPending ? (
            <LoadingView />
          ) : payments.isError ? (
            <ErrorView error={payments.error} onRetry={() => payments.refetch()} />
          ) : transactions.length === 0 ? (
            <Text>No payment transactions.</Text>
          ) : (
            transactions.map((p) => (
              <Card key={p.id} style={{ gap: space.xs }}>
                <Text variant="label">
                  {etb(p.amountEtb)} · {readable(p.status)}
                </Text>
                <Text>
                  {readable(p.purpose)} · {p.provider}
                </Text>
                <Text selectable variant="caption">
                  Reference: {p.referenceCode}
                </Text>
                {p.rejectionReason ? <Notice tone="warning">{p.rejectionReason}</Notice> : null}
              </Card>
            ))
          )}
        </Panel>
      </ScrollView>
    </View>
  );
}
