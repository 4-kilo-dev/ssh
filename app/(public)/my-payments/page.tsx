import { CustomerGate } from "@/components/AuthGate";
import { CustomerPayments } from "@/components/CustomerExtras";


export default function MyPaymentsPage() {
  return (
    <CustomerGate>
      <CustomerPayments />
    </CustomerGate>
  );
}
