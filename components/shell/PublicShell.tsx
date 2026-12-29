"use client";

import React from "react";
import { useDemo } from "@/lib/store";
import { t } from "@/lib/i18n";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";
import { MobileBottomNav } from "./MobileBottomNav";

export function PublicShell({ children }: { children: React.ReactNode }) {
  const { locale } = useDemo();

  return (
    <div className="shell">
      <a className="skip-link" href="#main-content">
        {t("skipContent", locale)}
      </a>

      <SiteHeader />

      <main id="main-content" className="main-content site-wide-refresh container" tabIndex={-1}>
        {children}
      </main>

      <SiteFooter />
      <MobileBottomNav />
    </div>
  );
}
