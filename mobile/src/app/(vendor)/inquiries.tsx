import { InquiriesList, usePartnerInquiries } from "@/features/partner/inquiries";
import { useCurrentVendor } from "@/features/vendor/useCurrentVendor";
import { EmptyState } from "@/ui/States";
import { WorkPage } from "@/ui/WorkPage";

export default function VendorInquiries() {
  const { vendor } = useCurrentVendor();
  const query = usePartnerInquiries(vendor?.id);
  return (
    <WorkPage title="Inquiries" tab query={query}>
      {vendor ? <InquiriesList vendorId={vendor.id} /> : <EmptyState icon="chatbubbles-outline" title="No business yet" />}
    </WorkPage>
  );
}
