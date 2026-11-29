import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { ManagerGate } from "@/components/AuthGate";

export default function ManagerWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceShell variant="manager">
      <ManagerGate>{children}</ManagerGate>
    </WorkspaceShell>
  );
}
