"use client";

import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";

export function LocaleLoading() {
  const { locale } = useDemo();
  return (
    <main className="app-loading-screen" role="status" aria-live="polite" aria-label={t("loading", locale)}>
      <p className="sr-only">Loading Addis Gathering</p>
      <div className="app-loading-brand" aria-hidden="true">
        <div className="app-loading-mark" aria-hidden="true">
          <span>A</span>
          <span>G</span>
        </div>
        <strong>Addis Gathering</strong>
      </div>

      <section className="app-loading-consumer" aria-hidden="true">
        <div className="app-loading-line app-loading-line-title" />
        <div className="app-loading-line app-loading-line-copy" />
        <div className="app-loading-search" />
        <div className="app-loading-card-grid">
          <div className="app-loading-card app-loading-card-feature" />
          <div className="app-loading-card" />
          <div className="app-loading-card" />
        </div>
      </section>
    </main>
  );
}
