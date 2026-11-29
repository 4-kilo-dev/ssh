"use client";

import { usePathname } from "next/navigation";
import { AdminWorkspace } from "@/components/AdminTools";
import { AdminGate } from "@/components/AuthGate";

export default function AdminSubroutePage() {
  const pathname = usePathname();

  if (pathname === "/admin/login") {
    return (
      <div className="admin-subroute-shell">
        <AdminWorkspace pathname={pathname} />
      </div>
    );
  }

  return (
    <AdminGate>
      <div className="admin-subroute-shell">
        <AdminWorkspace pathname={pathname} />
      </div>
    </AdminGate>
  );
}
