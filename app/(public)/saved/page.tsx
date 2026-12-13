import { CustomerGate } from "@/components/AuthGate";
import { CustomerSavedVendors } from "@/components/CustomerExtras";


export default function SavedVendorsPage() {
  return (
    <CustomerGate>
      <CustomerSavedVendors />
    </CustomerGate>
  );
}
