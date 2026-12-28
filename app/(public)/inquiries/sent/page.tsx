import { CustomerGate } from "@/components/AuthGate";
import { InquirySent } from "@/components/VendorFlow";


export default function InquirySentPage() {
  return (
    <CustomerGate>
      <InquirySent />
    </CustomerGate>
  );
}
