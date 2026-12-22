import { CustomerGate } from "@/components/AuthGate";
import { BookingSubmitted } from "@/components/CoreFlow";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { Suspense } from "react";


export default function BookingSubmittedPage() {
  return (
    <CustomerGate>
      <Suspense fallback={<LoadingSkeleton label="Loading receipt…" compact />}>
        <BookingSubmitted />
      </Suspense>
    </CustomerGate>
  );
}
