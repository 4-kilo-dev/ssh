import { SignedInGate } from "@/components/AuthGate";
import { CustomerNotifications } from "@/components/CustomerExtras";


export default function NotificationsPage() {
  return (
    <SignedInGate>
      <CustomerNotifications />
    </SignedInGate>
  );
}
