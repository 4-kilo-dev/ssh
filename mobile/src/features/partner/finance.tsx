import { View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { partnerApi } from "@/api/partner";
import { useAuth } from "@/auth/AuthProvider";
import { Accounts } from "@/features/Accounts";
import { Button } from "@/ui/Button";
import { Notice } from "@/ui/Layout";
import { ActionRow, KeyValue, ListRow, RowGroup, SectionTitle, StatusBadge, etb, label, work } from "@/ui/Work";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Billing data for one venue or vendor: subscription and payment history. */
export function usePartnerFinance(partnerType: "venue" | "vendor", partnerId: string | undefined) {
  const { account } = useAuth();
  const valid = Boolean(account && partnerId);
  const subscriptions = useQuery({ queryKey: ["partnerSubscriptions", account?.id], queryFn: partnerApi.subscriptions, enabled: valid });
  const payments = useQuery({
    queryKey: ["partnerPayments", account?.id, partnerType, partnerId],
    queryFn: () => partnerApi.payments(partnerType === "venue" ? partnerId : undefined),
    enabled: valid,
  });
  const refetch = async () => {
    await Promise.all([subscriptions.refetch(), payments.refetch()]);
  };
  return { valid, subscriptions, payments, refetch };
}

export function FinanceView({ partnerType, partnerId }: { partnerType: "venue" | "vendor"; partnerId: string }) {
  const router = useRouter();
  const f = usePartnerFinance(partnerType, partnerId);
  const pay = (purpose: string, targetReferenceId?: string) =>
    router.push({ pathname: "/payment", params: { purpose, partnerType, partnerId, ...(targetReferenceId ? { targetReferenceId } : {}) } });

  const sub = f.subscriptions.data?.subscriptions.find((s) => s.partnerId === partnerId && s.partnerType === partnerType);
  const settings = f.subscriptions.data?.settings;
  const transactions = f.payments.data?.filter((p) => p.partnerId === partnerId || (partnerType === "venue" && p.venueId === partnerId)) ?? [];
  const subNeedsPayment = !sub || sub.status === "onboarding_grace" || sub.status === "past_due" || sub.status === "suspended";

  return (
    <>
      {/* Credit wallet, top-up and receiving accounts. */}
      <Accounts key={partnerId} partnerType={partnerType} partnerId={partnerId} />

      {subNeedsPayment ? (
        <RowGroup title="To pay">
          <ActionRow
            count="!"
            tone={sub?.status === "past_due" || sub?.status === "suspended" ? "danger" : "warning"}
            title="Annual subscription"
            detail={sub ? `${label(sub.status)} · ${etb(sub.annualFeeEtb)} per year` : "Keeps your listing visible"}
            onPress={() => pay("annual_subscription")}
          />
        </RowGroup>
      ) : null}

      <RowGroup title="Subscription">
        {f.subscriptions.isPending ? (
          <ListRow title="Loading…" />
        ) : sub ? (
          <>
            <KeyValue label="Status" value={<StatusBadge status={sub.status} />} />
            <KeyValue label="Annual fee" value={etb(sub.annualFeeEtb)} />
            <KeyValue label="Current period ends" value={day(sub.currentPeriodEnd)} />
          </>
        ) : (
          <ListRow title="No subscription yet" subtitle="Pay the annual fee to keep your listing visible." />
        )}
      </RowGroup>
      {sub && !subNeedsPayment ? <Button title="Pay next year early" variant="secondary" onPress={() => pay("annual_subscription")} /> : null}

      <View style={work.stack}>
        <SectionTitle>Promote your listing</SectionTitle>
        <RowGroup>
          <ListRow
            icon="star-outline"
            title={settings ? `${etb(settings.premiumBoostPriceEtb)} for ${settings.premiumBoostDurationDays} days` : "Show up first in search"}
            subtitle="Promotion starts once your payment is verified."
            onPress={settings ? () => pay("premium_boost") : undefined}
          />
        </RowGroup>
      </View>

      <RowGroup title="Payment history">
        {f.payments.isPending ? (
          <ListRow title="Loading…" />
        ) : transactions.length ? (
          transactions.map((p) => (
            <ListRow
              key={p.id}
              title={label(p.purpose)}
              subtitle={`${label(p.provider)} · Ref ${p.referenceCode}${p.rejectionReason ? `\nRejected: ${p.rejectionReason}` : ""}`}
              value={etb(p.amountEtb)}
              badge={<StatusBadge status={p.status} />}
              meta={day(p.createdAt)}
            />
          ))
        ) : (
          <ListRow title="No payments yet" />
        )}
      </RowGroup>

      {f.subscriptions.isError || f.payments.isError ? (
        <Notice tone="danger">Some billing information couldn't load. Pull down to try again.</Notice>
      ) : null}
    </>
  );
}
