import { SignedInGate } from "@/components/AuthGate";
import { CustomerSettings } from "@/components/CustomerExtras";


export default function SettingsPage() {
  return (
    <SignedInGate>
      <CustomerSettings />
    </SignedInGate>
  );
}
