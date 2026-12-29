import { useT } from "@/i18n";
import { FinanceView, usePartnerFinance } from "@/features/partner/finance";
import { useCurrentVendor } from "@/features/vendor/useCurrentVendor";
import { EmptyState } from "@/ui/States";
import { WorkPage } from "@/ui/WorkPage";

export default function VendorBilling() {
  const t = useT();
  const { vendor } = useCurrentVendor();
  const finance = usePartnerFinance("vendor", vendor?.id);
  return (
    <WorkPage title={t("s_billing")} tab query={{ ...finance.subscriptions, refetch: finance.refetch, isPending: Boolean(vendor) && finance.subscriptions.isPending, isError: false }}>
      {vendor ? <FinanceView key={vendor.id} partnerType="vendor" partnerId={vendor.id} /> : <EmptyState icon="card-outline" title={t("s_no_business_yet")} />}
    </WorkPage>
  );
}
