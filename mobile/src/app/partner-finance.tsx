import { useLocalSearchParams } from "expo-router";
import { FinanceView, usePartnerFinance } from "@/features/partner/finance";
import { EmptyState } from "@/ui/States";
import { WorkPage } from "@/ui/WorkPage";

export default function PartnerFinance() {
  const { partnerType, partnerId } = useLocalSearchParams<{ partnerType: "venue" | "vendor"; partnerId: string }>();
  const type = partnerType === "venue" || partnerType === "vendor" ? partnerType : "vendor";
  const finance = usePartnerFinance(type, partnerId);
  if (!finance.valid || (partnerType !== "venue" && partnerType !== "vendor")) {
    return <EmptyState icon="card-outline" title="Choose a business to view billing" />;
  }
  return (
    <WorkPage title="Billing & payments" query={{ ...finance.subscriptions, refetch: finance.refetch, isPending: false, isError: false }}>
      <FinanceView partnerType={type} partnerId={partnerId} />
    </WorkPage>
  );
}
