import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { ManagerGate } from "@/components/AuthGate";
import { ManagerWorkspaceProvider } from "@/components/manager/ManagerWorkspaceContext";

export default function ManagerWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <ManagerWorkspaceProvider>
      <WorkspaceShell variant="manager">
        <ManagerGate>{children}</ManagerGate>
      </WorkspaceShell>
    </ManagerWorkspaceProvider>
  );
}
