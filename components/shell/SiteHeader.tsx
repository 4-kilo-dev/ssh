"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useDemo } from "@/lib/store";
import { t } from "@/lib/i18n";
import { HeaderAccountActions } from "./HeaderAccountActions";
import { useSession } from "@/components/SessionProvider";
import { getNavForRole, getRoleConfig, isNavActive } from "./shell-config";

const subtitleKey = "tagline";

export function SiteHeader() {
  const { locale } = useDemo();
  const { account } = useSession();
  const navItems = getNavForRole(account?.role);
  const brandHref =
    account?.role === "super_admin" || account?.role === "ops_admin" ? "/admin" : "/";
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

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
            <React.Fragment key={item.href}>
              <Link
                href={item.href}
                className={isNavActive(pathname, item) ? "active" : undefined}
              >
                {t(item.labelKey, locale)}
              </Link>
              {account && item.href === "/my-bookings" && (
                <Link
                  href={getRoleConfig(account.role).profileHref}
                  className="mobile-profile-link"
                  onClick={() => setMobileOpen(false)}
                >
                  <span>{t("profileSettingsTitle", locale)}</span>
                </Link>
              )}
            </React.Fragment>
          ))}

          {(!account || account.role === "user") && (
            <>
              <Link
                href="/venues/apply"
                className="mobile-profile-link"
                onClick={() => setMobileOpen(false)}
              >
                <span>Apply as a Venue Manager</span>
              </Link>
              <Link
                href="/vendor/apply"
                className="mobile-profile-link"
                onClick={() => setMobileOpen(false)}
              >
                <span>Apply as a Vendor</span>
              </Link>
            </>
          )}
        </nav>

        <HeaderAccountActions />
      </div>
    </header>
  );
}
