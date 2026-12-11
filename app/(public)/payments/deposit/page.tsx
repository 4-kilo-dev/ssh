import { CustomerGate } from "@/components/AuthGate";
import { PaymentScreen } from "@/components/CoreFlow";


export default function DepositPaymentPage() {
  return (
    <CustomerGate>
      <PaymentScreen />
    </CustomerGate>
  );
}
