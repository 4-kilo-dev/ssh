"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu, UserRound, X } from "lucide-react";
import { useDemo } from "@/lib/store";
import { t } from "@/lib/i18n";
import { apiSend } from "@/lib/api";
import { HeaderAccountActions } from "./HeaderAccountActions";
import { useSession } from "@/components/SessionProvider";
import { getNavForRole, getRoleConfig, isNavActive } from "./shell-config";

const subtitleKey = "tagline";

export function SiteHeader() {
  const { locale } = useDemo();
  const { account, clear: clearSession } = useSession();
  const navItems = getNavForRole(account?.role);
  const brandHref =
    account?.role === "super_admin" || account?.role === "ops_admin" ? "/admin" : "/";
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleMobileLogout = async () => {
    try {
      await apiSend("/api/auth/logout", "POST");
    } finally {
      clearSession();
      setMobileOpen(false);
      window.location.assign("/login");
    }
  };

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link
          className="brand-lockup"
          href={brandHref}
          aria-label={`${t("brand", locale)} — ${t("home", locale)}`}
        >
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
          </span>
          <span>
            <strong>{t("brand", locale)}</strong>
            <small>{t(subtitleKey, locale)}</small>
          </span>
        </Link>

        <button
          className="mobile-nav-toggle btn btn-secondary"
          type="button"
          aria-expanded={mobileOpen}
          aria-controls="primary-navigation"
          aria-label={t(mobileOpen ? "menuClose" : "menuOpen", locale)}
          onClick={() => setMobileOpen((v) => !v)}
        >
          {mobileOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          <span className="sr-only">{t(mobileOpen ? "menuClose" : "menuOpen", locale)}</span>
        </button>

        {mobileOpen && (
          <button
            className="mobile-nav-backdrop"
            type="button"
            aria-label={t("menuClose", locale)}
            onClick={() => setMobileOpen(false)}
          />
        )}

        <nav
          id="primary-navigation"
          className={`primary-nav ${mobileOpen ? "is-open" : ""}`}
          aria-label={t("ariaNavigation", locale)}
        >
          <div className="mobile-nav-drawer-head">
            <strong>{t("brand", locale)}</strong>
            <button
              className="mobile-nav-close"
              type="button"
              aria-label={t("menuClose", locale)}
              onClick={() => setMobileOpen(false)}
            >
              <X size={21} aria-hidden="true" />
            </button>
          </div>

          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={isNavActive(pathname, item) ? "active" : undefined}
            >
              {t(item.labelKey, locale)}
            </Link>
          ))}

          {account && (
            <div className="mobile-nav-account-actions">
              <Link href={getRoleConfig(account.role).profileHref} onClick={() => setMobileOpen(false)}>
                <UserRound size={18} aria-hidden="true" />
                <span>{t("profile", locale)}</span>
              </Link>
              <button type="button" onClick={handleMobileLogout}>
                <LogOut size={18} aria-hidden="true" />
                <span>{t("signOut", locale)}</span>
              </button>
            </div>
          )}
        </nav>

        <HeaderAccountActions />
      </div>
    </header>
  );
}
