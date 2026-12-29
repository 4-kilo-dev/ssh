import { Suspense } from "react";
import { CustomerGate } from "@/components/AuthGate";
import { PaymentScreen } from "@/components/CoreFlow";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";


export default function DepositPaymentPage() {
  return (
    <CustomerGate>
      <Suspense fallback={<LoadingSkeleton label="Loading..." compact />}>
        <PaymentScreen />
      </Suspense>
    </CustomerGate>
  );
}
