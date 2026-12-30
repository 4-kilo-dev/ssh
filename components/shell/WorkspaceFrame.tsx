"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { LogOut, Menu } from "lucide-react";
import { Link } from "@/lib/nav";
import { ThemeToggle } from "@/components/shell/ThemeToggle";

export interface WorkspaceNavItem {
  key: string;
  label: string;
  Icon: React.ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
  active: boolean;
  href?: string;
  onClick?: () => void;
  onPrefetch?: () => void;
  badge?: number | null;
  badgeTone?: "neutral" | "alert";
  badgeAriaLabel?: string;
}

export interface WorkspaceShortcutLink {
  href: string;
  label: string;
  Icon: React.ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
  external?: boolean;
}

export interface WorkspaceFrameProps {
  shellClassName?: string;
  contentClassName?: string;
  skipLinkLabel?: string;
  brandHref: string;
  brandSubtitle: string;
  navAriaLabel: string;
  navSectionLabel?: string;
  navItems: ReadonlyArray<WorkspaceNavItem>;
  shortcuts?: ReadonlyArray<WorkspaceShortcutLink>;
  shortcutsLabel?: string;
  footerIcon: React.ReactNode;
  footerTitle: string;
  footerSubtitle: string;
  onLogout?: () => void;
  topbarTitle: string;
  topbarActionsSlot?: React.ReactNode;
  mobileOpen?: boolean;
  setMobileOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  statusBanner?: React.ReactNode;
  children: React.ReactNode;
}

export function WorkspaceFrame({
  shellClassName,
  contentClassName,
  skipLinkLabel,
  brandHref,
  brandSubtitle,
  navAriaLabel,
  navSectionLabel = "Menu",
  navItems,
  shortcuts = [],
  shortcutsLabel = "Workspaces",
  footerIcon,
  footerTitle,
  footerSubtitle,
  onLogout,
  topbarTitle,
  topbarActionsSlot,
  mobileOpen: controlledMobileOpen,
  setMobileOpen: setControlledMobileOpen,
  statusBanner,
  children,
}: WorkspaceFrameProps) {
  const pathname = usePathname();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);

  const isControlled =
    controlledMobileOpen !== undefined && setControlledMobileOpen !== undefined;
  const drawerOpen = isControlled ? controlledMobileOpen : uncontrolledOpen;
  const setDrawerOpen = useCallback<React.Dispatch<React.SetStateAction<boolean>>>(
    (next) => {
      if (isControlled) {
        setControlledMobileOpen(next);
      } else {
        setUncontrolledOpen(next);
      }
    },
    [isControlled, setControlledMobileOpen]
  );
  const closeDrawer = useCallback(() => setDrawerOpen(false), [setDrawerOpen]);

  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    closeDrawer();
  }, [pathname, closeDrawer]);

  useEffect(() => {
    if (!drawerOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    sidebarRef.current?.querySelector<HTMLElement>("button, a")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
        return;
      }
      if (event.key === "Tab") {
        const items = Array.from(
          sidebarRef.current?.querySelectorAll<HTMLElement>(
            "a[href], button:not([disabled])"
          ) ?? []
        );
        if (!items.length) return;
        if (event.shiftKey && document.activeElement === items[0]) {
          event.preventDefault();
          items.at(-1)?.focus();
        } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
          event.preventDefault();
          items[0].focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      (previous || menuTriggerRef.current)?.focus();
    };
  }, [drawerOpen, setDrawerOpen]);

  return (
    <div className={`admin-shell${shellClassName ? ` ${shellClassName}` : ""}`}>
      {skipLinkLabel ? (
        <a className="skip-link" href="#main-content">
          {skipLinkLabel}
        </a>
      ) : null}

      <aside
        ref={sidebarRef}
        className={`admin-frame-sidebar${drawerOpen ? " is-open" : ""}`}
        aria-label={navAriaLabel}
      >
        <button
          type="button"
          className="admin-mobile-close btn btn-secondary"
          onClick={closeDrawer}
        >
          Close menu
        </button>

        <div className="admin-frame-sidebar-header">
          <Link href={brandHref} className="brand-lockup" onClick={closeDrawer}>
            <span className="brand-mark" aria-hidden="true">
              <span />
              <span />
            </span>
            <span>
              <strong>Addis Gathering</strong>
              <small>{brandSubtitle}</small>
            </span>
          </Link>
        </div>

        <nav className="admin-frame-nav">
          <span className="admin-nav-section-title">{navSectionLabel}</span>

          {navItems.map((item) => {
            const { Icon } = item;
            const showBadge =
              typeof item.badge === "number" &&
              (item.badgeTone === "alert" ? item.badge > 0 : item.badge >= 0);
            const badgeNode = showBadge ? (
              <span
                className={`admin-nav-badge${item.badgeTone === "alert" ? " is-alert" : ""}`}
                aria-label={item.badgeAriaLabel}
              >
                {item.badge}
              </span>
            ) : null;

            const className = `admin-frame-nav-link${item.active ? " active" : ""}`;

            if (item.href !== undefined) {
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className={className}
                  onMouseEnter={item.onPrefetch}
                  onFocus={item.onPrefetch}
                  onClick={() => {
                    item.onClick?.();
                    closeDrawer();
                  }}
                >
                  <Icon size={16} aria-hidden={true} />
                  <span>{item.label}</span>
                  {badgeNode}
                </Link>
              );
            }

            return (
              <button
                key={item.key}
                type="button"
                className={className}
                onMouseEnter={item.onPrefetch}
                onFocus={item.onPrefetch}
                onClick={() => {
                  item.onClick?.();
                  closeDrawer();
                }}
              >
                <Icon size={16} aria-hidden={true} />
                <span>{item.label}</span>
                {badgeNode}
              </button>
            );
          })}

          {shortcuts.length > 0 ? (
            <div className="admin-sidebar-mobile-shortcuts">
              <span className="admin-nav-section-title">{shortcutsLabel}</span>
              {shortcuts.map(({ href, label, Icon, external }) => (
                <Link
                  key={`${href}-${label}`}
                  href={href}
                  target={external ? "_blank" : undefined}
                  rel={external ? "noreferrer" : undefined}
                  className="admin-frame-nav-link"
                  onClick={closeDrawer}
                >
                  <Icon size={16} aria-hidden={true} />
                  <span>{label}</span>
                </Link>
              ))}
            </div>
          ) : null}
        </nav>

        <div className="admin-frame-sidebar-footer">
          <div className="admin-user-tile">
            <div className="admin-user-avatar">{footerIcon}</div>
            <div className="admin-user-meta">
              <div className="admin-user-name">{footerTitle}</div>
              <div className="admin-user-role">{footerSubtitle}</div>
            </div>
            {onLogout ? (
              <button
                type="button"
                onClick={onLogout}
                className="admin-logout-icon-btn"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut size={15} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      </aside>

      {drawerOpen ? (
        <div
          className="mobile-nav-backdrop"
          onClick={closeDrawer}
          style={{ zIndex: 30 }}
        />
      ) : null}

      <header className="admin-frame-topbar">
        <div className="admin-topbar-left">
          <button
            ref={menuTriggerRef}
            type="button"
            className="admin-sidebar-toggle btn btn-secondary"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen((v) => !v)}
            aria-label="Toggle navigation"
          >
            <Menu size={16} aria-hidden="true" />
          </button>
          <span className="admin-topbar-title">{topbarTitle}</span>
        </div>

        <div className="admin-topbar-right">
          <ThemeToggle />
          {topbarActionsSlot}
          {shortcuts.map(({ href, label, Icon, external }) => (
            <Link
              key={`topbar-${href}-${label}`}
              href={href}
              target={external ? "_blank" : undefined}
              rel={external ? "noreferrer" : undefined}
              className="btn btn-secondary admin-topbar-ext-link"
            >
              <Icon size={13} aria-hidden={true} />
              <span>{external ? `${label} ↗` : label}</span>
            </Link>
          ))}
        </div>
      </header>

      <main
        id="main-content"
        className={`admin-frame-content${contentClassName ? ` ${contentClassName}` : ""}`}
        tabIndex={-1}
      >
        {statusBanner}
        {children}
      </main>
    </div>
  );
}
