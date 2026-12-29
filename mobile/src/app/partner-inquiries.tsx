import { useT } from "@/i18n";
import { useLocalSearchParams } from "expo-router";
import { useAuth } from "@/auth/AuthProvider";
import { InquiriesList, usePartnerInquiries } from "@/features/partner/inquiries";
import { EmptyState } from "@/ui/States";
import { WorkPage } from "@/ui/WorkPage";

/** Customer inquiries, opened from notifications and partner screens. */
export default function PartnerInquiries() {
  const t = useT();
  const { vendorId } = useLocalSearchParams<{ vendorId?: string }>();
  const { account } = useAuth();
  const query = usePartnerInquiries(vendorId);
  if (!account) return <EmptyState icon="person-outline" title={t("s_sign_in_to_view_inquiries")} />;
  return (
    <WorkPage title={t("s_customer_inquiries")} query={query}>
      <InquiriesList vendorId={vendorId} showVendor={!vendorId} />
    </WorkPage>
  );
}
