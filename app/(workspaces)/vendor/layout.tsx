import { WorkspaceShell } from "@/components/shell/WorkspaceShell";

export default function VendorWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <WorkspaceShell variant="vendor">{children}</WorkspaceShell>;
}
