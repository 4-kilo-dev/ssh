import { CustomerGate } from "@/components/AuthGate";
import { BookingRequestForm } from "@/components/CoreFlow";


export default function NewBookingPage() {
  return (
    <CustomerGate>
      <BookingRequestForm />
    </CustomerGate>
  );
}
