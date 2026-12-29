import { Suspense } from "react";
import { CustomerGate } from "@/components/AuthGate";
import { BookingRequestForm } from "@/components/CoreFlow";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";


export default function NewBookingPage() {
  return (
    <CustomerGate>
      <Suspense fallback={<LoadingSkeleton label="Loading..." compact />}>
        <BookingRequestForm />
      </Suspense>
    </CustomerGate>
  );
}
