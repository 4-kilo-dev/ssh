import { useT } from "@/i18n";
import { InquiriesList, usePartnerInquiries } from "@/features/partner/inquiries";
import { useCurrentVendor } from "@/features/vendor/useCurrentVendor";
import { EmptyState } from "@/ui/States";
import { WorkPage } from "@/ui/WorkPage";

export default function VendorInquiries() {
  const t = useT();
  const { vendor } = useCurrentVendor();
  const query = usePartnerInquiries(vendor?.id);
  return (
    <WorkPage title={t("s_inquiries")} tab query={query}>
      {vendor ? <InquiriesList vendorId={vendor.id} /> : <EmptyState icon="chatbubbles-outline" title={t("s_no_business_yet")} />}
    </WorkPage>
  );
}
