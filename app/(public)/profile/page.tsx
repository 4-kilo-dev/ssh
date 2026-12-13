import { SignedInGate } from "@/components/AuthGate";
import { CustomerSettings } from "@/components/CustomerExtras";


export default function ProfilePage() {
  return (
    <SignedInGate>
      <CustomerSettings />
    </SignedInGate>
  );
}
