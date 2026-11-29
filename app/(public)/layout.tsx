import { PublicShell } from "@/components/shell/PublicShell";

export default function PublicGroupLayout({ children }: { children: React.ReactNode }) {
  return <PublicShell>{children}</PublicShell>;
}
