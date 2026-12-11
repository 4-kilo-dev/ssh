import { CustomerGate } from "@/components/AuthGate";
import { BookingSubmitted } from "@/components/CoreFlow";


export default function BookingSubmittedPage() {
  return (
    <CustomerGate>
      <BookingSubmitted />
    </CustomerGate>
  );
}
