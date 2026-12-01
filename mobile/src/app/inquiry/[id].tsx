import { useLocalSearchParams } from "expo-router";
import { InquiryDetail, usePartnerInquiries } from "@/features/partner/inquiries";
import { Notice } from "@/ui/Layout";
import { WorkPage } from "@/ui/WorkPage";

/** A customer inquiry to a vendor (vendors, and admins helping them). */
export default function InquiryScreen() {
  const { id, vendorId } = useLocalSearchParams<{ id: string; vendorId?: string }>();
  const query = usePartnerInquiries(vendorId || undefined);
  const item = query.data?.find((i) => i.id === id);
  return (
    <WorkPage title="Inquiry" query={query}>
      {item ? <InquiryDetail key={item.id} item={item} /> : <Notice tone="warning">This inquiry is no longer available.</Notice>}
    </WorkPage>
  );
}
