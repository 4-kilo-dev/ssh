"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  CalendarCheck2,
  Heart,
  HelpCircle,
  Languages,
  LogIn,
  Menu,
  MessageSquare,
  Search,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { t } from "@/lib/i18n";
import { getRoleConfig } from "./shell-config";
import { ThemeToggle } from "./ThemeToggle";

const HIDDEN_PREFIXES = [
  "/login",
  "/sign-in",
  "/verify-otp",
  "/forgot-password",
  "/reset-password",
  "/bookings/new",
  "/payments",
  "/admin",
  "/manager",
  "/vendor/",
];

function shouldHideBottomNav(pathname: string): boolean {
  if (!pathname) return false;
  return HIDDEN_PREFIXES.some((prefix) =>
    prefix.endsWith("/")
      ? pathname.startsWith(prefix)
      : pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function isRouteActive(pathname: string, targets: string[]): boolean {
  return targets.some((target) =>
    target === "/"
      ? pathname === "/"
      : pathname === target || pathname.startsWith(`${target}/`)
  );
}

export function MobileBottomNav() {
  const pathname = usePathname() || "/";
  const { locale, setLocale } = useDemo();
  const { account } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  if (shouldHideBottomNav(pathname)) return null;

  const isLoggedOut = !account;
  const isCustomer = account?.role === "user";
  const roleConfig = getRoleConfig(account?.role);
  const WorkspaceIcon = roleConfig.icon;

  return (
    <>
      <nav
        className="ab-mobile-bottom-nav ab-portal-surface"
        aria-label="Mobile navigation"
      >
        <Link
          href="/"
          className={`ab-bottom-tab ${isRouteActive(pathname, ["/", "/venues"]) ? "is-active" : ""}`}
        >
          <Search size={20} strokeWidth={1.9} aria-hidden="true" />
          <span>Explore</span>
        </Link>

        {isLoggedOut && (
          <>
            <Link
              href="/vendors"
              className={`ab-bottom-tab ${isRouteActive(pathname, ["/vendors"]) ? "is-active" : ""}`}
            >
              <Sparkles size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>Vendors</span>
            </Link>
            <Link
              href="/saved"
              className={`ab-bottom-tab ${isRouteActive(pathname, ["/saved"]) ? "is-active" : ""}`}
            >
              <Heart size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>Saved</span>
            </Link>
            <Link
              href="/login"
              className={`ab-bottom-tab ${isRouteActive(pathname, ["/login"]) ? "is-active" : ""}`}
            >
              <User size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>Log in</span>
            </Link>
            <button
              type="button"
              className={`ab-bottom-tab ${menuOpen ? "is-active" : ""}`}
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <Menu size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>Menu</span>
            </button>
          </>
        )}

        {isCustomer && (
          <>
            <Link
              href="/saved"
              className={`ab-bottom-tab ${isRouteActive(pathname, ["/saved"]) ? "is-active" : ""}`}
            >
              <Heart size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>Saved</span>
            </Link>
            <Link
              href="/my-bookings"
              className={`ab-bottom-tab ${isRouteActive(pathname, ["/my-bookings", "/bookings"]) ? "is-active" : ""}`}
            >
              <CalendarCheck2 size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>Bookings</span>
            </Link>
            <Link
              href="/my-inquiries"
              className={`ab-bottom-tab ${isRouteActive(pathname, ["/my-inquiries", "/inquiries"]) ? "is-active" : ""}`}
            >
              <MessageSquare size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>Inbox</span>
            </Link>
            <Link
              href="/profile"
              className={`ab-bottom-tab ${isRouteActive(pathname, ["/profile", "/settings"]) ? "is-active" : ""}`}
            >
              <User size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>Profile</span>
            </Link>
          </>
        )}

        {!isLoggedOut && !isCustomer && (
          <>
            <Link
              href="/vendors"
              className={`ab-bottom-tab ${isRouteActive(pathname, ["/vendors"]) ? "is-active" : ""}`}
            >
              <Sparkles size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>Vendors</span>
            </Link>
            <Link
              href={roleConfig.workspaceHref}
              className={`ab-bottom-tab ${isRouteActive(pathname, [roleConfig.workspaceHref]) ? "is-active" : ""}`}
            >
              <WorkspaceIcon size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>Workspace</span>
            </Link>
            <Link
              href={roleConfig.profileHref}
              className={`ab-bottom-tab ${isRouteActive(pathname, [roleConfig.profileHref]) ? "is-active" : ""}`}
            >
              <User size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>Profile</span>
            </Link>
          </>
        )}
      </nav>

      {menuOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="ab-modal-root ab-portal-surface"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ab-mobile-menu-title"
          >
            <button
              type="button"
              className="ab-modal-backdrop"
              aria-hidden="true"
              tabIndex={-1}
              onClick={() => setMenuOpen(false)}
            />
            <div className="ab-modal-sheet ab-mobile-menu-sheet">
              <header className="ab-modal-header">
                <button
                  type="button"
                  className="ab-modal-close"
                  aria-label="Close menu"
                  onClick={() => setMenuOpen(false)}
                >
                  <X size={18} aria-hidden="true" />
                </button>
                <h2 id="ab-mobile-menu-title">Menu</h2>
                <span className="ab-modal-spacer" aria-hidden="true" />
              </header>

              <div className="ab-modal-body ab-mobile-menu-body">
                <div className="ab-mobile-menu-row">
                  <span className="ab-mobile-menu-label">
                    <Languages size={17} aria-hidden="true" />
                    <span>{t("ariaLanguage", locale)}</span>
                  </span>
                  <div className="ab-chip-group" role="group" aria-label={t("ariaLanguage", locale)}>
                    <button
                      type="button"
                      className={`ab-chip ${locale === "en" ? "is-selected" : ""}`}
                      onClick={() => setLocale("en")}
                    >
                      {t("languageEnglish", locale)}
                    </button>
                    <button
                      type="button"
                      className={`ab-chip ${locale === "am" ? "is-selected" : ""}`}
                      onClick={() => setLocale("am")}
                    >
                      {t("languageAmharic", locale)}
                    </button>
                  </div>
                </div>

                <div className="ab-mobile-menu-row is-inline">
                  <span className="ab-mobile-menu-label">Appearance</span>
                  <ThemeToggle />
                </div>

                <div className="ab-mobile-menu-links">
                  <Link
                    href="/venues/apply"
                    className="ab-mobile-menu-link"
                    onClick={() => setMenuOpen(false)}
                  >
                    <Building2 size={18} aria-hidden="true" />
                    <span>List your venue</span>
                  </Link>
                  <Link
                    href="/vendor/apply"
                    className="ab-mobile-menu-link"
                    onClick={() => setMenuOpen(false)}
                  >
                    <Sparkles size={18} aria-hidden="true" />
                    <span>{t("vendorApplyTitle", locale)}</span>
                  </Link>
                  <Link
                    href="/faq"
                    className="ab-mobile-menu-link"
                    onClick={() => setMenuOpen(false)}
                  >
                    <HelpCircle size={18} aria-hidden="true" />
                    <span>{t("faq", locale)}</span>
                  </Link>
                  <Link
                    href="/login"
                    className="ab-mobile-menu-link"
                    onClick={() => setMenuOpen(false)}
                  >
                    <LogIn size={18} aria-hidden="true" />
                    <span>{t("signIn", locale)}</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
