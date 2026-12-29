import { useT } from "@/i18n";
import { useLocalSearchParams } from "expo-router";
import { FinanceView, usePartnerFinance } from "@/features/partner/finance";
import { EmptyState } from "@/ui/States";
import { WorkPage } from "@/ui/WorkPage";

export default function PartnerFinance() {
  const t = useT();
  const { partnerType, partnerId } = useLocalSearchParams<{ partnerType: "venue" | "vendor"; partnerId: string }>();
  const type = partnerType === "venue" || partnerType === "vendor" ? partnerType : "vendor";
  const finance = usePartnerFinance(type, partnerId);
  if (!finance.valid || (partnerType !== "venue" && partnerType !== "vendor")) {
    return <EmptyState icon="card-outline" title={t("s_choose_a_business_to_view_billing")} />;
  }
  return (
    <WorkPage title={t("s_billing_payments")} query={{ ...finance.subscriptions, refetch: finance.refetch, isPending: false, isError: false }}>
      <FinanceView partnerType={type} partnerId={partnerId} />
    </WorkPage>
  );
}
