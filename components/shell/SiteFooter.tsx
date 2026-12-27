"use client";

import React from "react";
import Link from "next/link";
import { useDemo } from "@/lib/store";
import { t } from "@/lib/i18n";

export function SiteFooter() {
  const { locale } = useDemo();

  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <span className="footer-copy">
          &copy; {new Date().getFullYear()} {t("brand", locale)}
        </span>
        <nav className="footer-links" aria-label="Footer">
          <Link href="/faq">{t("faq", locale)}</Link>
          <Link href="/terms">{t("terms", locale)}</Link>
          <Link href="/privacy">{t("privacy", locale)}</Link>
          <Link href="/contact">{t("contact", locale)}</Link>
          <Link href="/venues/apply">List your venue</Link>
          <Link href="/vendor/apply">{t("vendorApplyTitle", locale)}</Link>
        </nav>
      </div>
    </footer>
  );
}
