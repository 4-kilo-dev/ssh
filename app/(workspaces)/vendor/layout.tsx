import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { PartnerSubscriptionLockGate } from "@/components/PartnerSubscriptionLockGate";

export default function VendorWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceShell variant="vendor">
      <PartnerSubscriptionLockGate partnerType="vendor">{children}</PartnerSubscriptionLockGate>
    </WorkspaceShell>
  );
}
