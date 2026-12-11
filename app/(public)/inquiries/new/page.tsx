import { CustomerGate } from "@/components/AuthGate";
import { InquiryRequest } from "@/components/VendorFlow";


export default function NewInquiryPage() {
  return (
    <CustomerGate>
      <InquiryRequest />
    </CustomerGate>
  );
}
