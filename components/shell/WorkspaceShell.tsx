"use client";

import React from "react";
import { useDemo } from "@/lib/store";
import { t } from "@/lib/i18n";
import {
  MANAGER_WORKSPACE_NAV,
  VENDOR_WORKSPACE_NAV,
  type NavItem,
} from "./shell-config";
import { SiteHeader } from "./SiteHeader";
import { VendorSidebar } from "@/components/vendor/VendorSidebar";
import { ManagerSidebar } from "./ManagerSidebar";
import { WorkspaceNavigation } from "./WorkspaceNavigation";

export type WorkspaceVariant = "manager" | "vendor";

const WORKSPACE_CONFIG: Record<
  WorkspaceVariant,
  {
    navItems: NavItem[];
    brandHref: string;
    subtitleKey: string;
    mainClass: string;
  }
> = {
  manager: {
    navItems: MANAGER_WORKSPACE_NAV,
    brandHref: "/manager/venue",
    subtitleKey: "venueWorkspace",
    mainClass: "manager-workspace-shell",
  },
  vendor: {
    navItems: VENDOR_WORKSPACE_NAV,
    brandHref: "/vendor",
    subtitleKey: "vendorPortal",
    mainClass: "vendor-area vendor-workspace-shell",
  },
};

export function WorkspaceShell({
  variant,
  children,
}: {
  variant: WorkspaceVariant;
  children: React.ReactNode;
}) {
  const { locale } = useDemo();
  const cfg = WORKSPACE_CONFIG[variant];

  return (
    <div className="shell">
      <a className="skip-link" href="#main-content">
        {t("skipContent", locale)}
      </a>

      <SiteHeader />

      <main
        id="main-content"
        className={`main-content site-wide-refresh ${cfg.mainClass}`}
        tabIndex={-1}
      >
        <div className={`vendor-dashboard-layout ${variant === "manager" ? "manager-dashboard-layout" : ""}`}>
          <WorkspaceNavigation>{variant === "vendor" ? <VendorSidebar /> : <ManagerSidebar />}</WorkspaceNavigation>
          <div className="vendor-dashboard-content">{children}</div>
        </div>
      </main>
    </div>
  );
}
