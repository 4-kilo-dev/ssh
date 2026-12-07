"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, Languages, LogOut } from "lucide-react";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { apiSend } from "@/lib/api";
import { t } from "@/lib/i18n";
import { getRoleConfig } from "./shell-config";
import { ThemeToggle } from "./ThemeToggle";

export function HeaderAccountActions() {
  const { locale, setLocale } = useDemo();
  const { account, status, clear: clearSession } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  const handleLogout = async () => {
    try {
      await apiSend("/api/auth/logout", "POST");
      clearSession();
      router.push("/login");
    } catch (err) {
      console.error("Logout failed:", err);
    }
  };

  const renderAuthControls = () => {
    if (status === "checking") {
      return <span className="header-auth-skeleton" aria-hidden="true" />;
    }

    if (!account) {
      return (
        <Link className="btn btn-primary sign-in-link" href="/login">
          {t("signIn", locale)}
        </Link>
      );
    }

    const roleConfig = getRoleConfig(account.role);
    const RoleIcon = roleConfig.icon;
    const isWorkspacePage =
      (account.role === "venue_manager" && pathname.startsWith("/manager")) ||
      (account.role === "vendor" && pathname.startsWith("/vendor"));

    return (
      <div className="header-user-cluster">
        {account.role !== "user" && !isWorkspacePage && (
          <Link
            href={roleConfig.workspaceHref}
            className="btn btn-secondary header-workspace-btn"
          >
            <RoleIcon size={14} aria-hidden="true" />
            <span>{t(roleConfig.workspaceLabelKey, locale)}</span>
          </Link>
        )}

        <Link
          className="icon-link header-icon-btn"
          href={roleConfig.notificationsHref}
          aria-label={t("notifications", locale)}
          title={t("notifications", locale)}
        >
          <Bell size={18} aria-hidden="true" />
        </Link>

        <Link
          href={roleConfig.profileHref}
          className="header-profile-pill"
          title={t("profile", locale)}
        >
          <RoleIcon size={14} aria-hidden="true" />
          <span>{account.name}</span>
        </Link>

        <button
          type="button"
          onClick={handleLogout}
          className="btn btn-secondary header-signout-btn"
          title={t("signOut", locale)}
        >
          <LogOut size={13} aria-hidden="true" />
          <span>{t("signOut", locale)}</span>
        </button>
      </div>
    );
  };

  return (
    <div className="header-actions">
      <label className="sr-only" htmlFor="locale-select">
        {t("ariaLanguage", locale)}
      </label>
      <span className="language-symbol" aria-hidden="true">
        <Languages size={17} />
      </span>
      <select
        id="locale-select"
        className="locale-select"
        value={locale}
        aria-label={t("ariaLanguage", locale)}
        onChange={(e) => setLocale(e.target.value as "en" | "am")}
      >
        <option value="en">{t("languageEnglish", locale)}</option>
        <option value="am">{t("languageAmharic", locale)}</option>
      </select>

      <ThemeToggle />

      {renderAuthControls()}
    </div>
  );
}
