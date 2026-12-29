import { useT } from "@/i18n";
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
  const t = useT();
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
        <RowGroup title={t("s_to_pay")}>
          <ActionRow
            count="!"
            tone={sub?.status === "past_due" || sub?.status === "suspended" ? "danger" : "warning"}
            title={t("v_annual_subscription")}
            detail={sub ? t("perYear", { status: label(sub.status), fee: etb(sub.annualFeeEtb) }) : t("keepsListingVisible")}
            onPress={() => pay("annual_subscription")}
          />
        </RowGroup>
      ) : null}

      <RowGroup title={t("subscriptionLabel")}>
        {f.subscriptions.isPending ? (
          <ListRow title={t("s_loading")} />
        ) : sub ? (
          <>
            <KeyValue label={t("status")} value={<StatusBadge status={sub.status} />} />
            <KeyValue label={t("s_annual_fee")} value={etb(sub.annualFeeEtb)} />
            <KeyValue label={t("s_current_period_ends")} value={day(sub.currentPeriodEnd)} />
          </>
        ) : (
          <ListRow title={t("s_no_subscription_yet")} subtitle={t("s_pay_the_annual_fee_to_keep_your_list")} />
        )}
      </RowGroup>
      {sub && !subNeedsPayment ? <Button title={t("s_pay_next_year_early")} variant="secondary" onPress={() => pay("annual_subscription")} /> : null}

      <View style={work.stack}>
        <SectionTitle>Promote your listing</SectionTitle>
        <RowGroup>
          <ListRow
            icon="star-outline"
            title={settings ? `${etb(settings.premiumBoostPriceEtb)} for ${settings.premiumBoostDurationDays} days` : "Show up first in search"}
            subtitle={t("s_promotion_starts_once_your_payment_i")}
            onPress={settings ? () => pay("premium_boost") : undefined}
          />
        </RowGroup>
      </View>

      <RowGroup title={t("paymentHistory")}>
        {f.payments.isPending ? (
          <ListRow title={t("s_loading")} />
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
          <ListRow title={t("s_no_payments_yet")} />
        )}
      </RowGroup>

      {f.subscriptions.isError || f.payments.isError ? (
        <Notice tone="danger">{t("s_some_billing_information_couldn_t_lo")}</Notice>
      ) : null}
    </>
  );
}
