import { CustomerGate } from "@/components/AuthGate";
import { CustomerInquiries } from "@/components/VendorFlow";


export default function MyInquiriesPage() {
  return (
    <CustomerGate>
      <CustomerInquiries />
    </CustomerGate>
  );
}
