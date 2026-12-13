import { CustomerGate } from "@/components/AuthGate";
import { CustomerBookings } from "@/components/CustomerExtras";


export default function MyBookingsPage() {
  return (
    <CustomerGate>
      <CustomerBookings />
    </CustomerGate>
  );
}
