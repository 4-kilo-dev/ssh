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
        <div className="footer-brand-button" aria-describedby="footer-logo-help">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
          </span>
          <span>
            <strong>{t("brand", locale)}</strong>
            <small>{t("footerNote", locale)}</small>
          </span>
        </div>
        <p id="footer-logo-help" className="footer-demo-hint">
          {t("footerNote", locale)}
        </p>
        <div className="footer-links">
          <Link href="/faq">{t("faq", locale)}</Link>
          <Link href="/terms">{t("terms", locale)}</Link>
          <Link href="/privacy">{t("privacy", locale)}</Link>
          <Link href="/contact">{t("contact", locale)}</Link>
          <Link href="/venues/apply">List your venue</Link>
          <Link href="/vendor/apply">{t("vendorApplyTitle", locale)}</Link>
        </div>
      </div>
    </footer>
  );
}
