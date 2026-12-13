"use client";

import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";

export function LocaleLoading() {
  const { locale } = useDemo();
  return (
    <main className="app-loading-screen" role="status" aria-live="polite" aria-label={t("loading", locale)}>
      <div className="app-loading-header">
        <div className="app-loading-mark" aria-hidden="true">
          <span>A</span>
          <span>G</span>
        </div>
        <div>
          <p className="app-loading-kicker">ADDIS GATHERING</p>
          <h1>Preparing your workspace</h1>
          <p className="app-loading-copy">Loading your tools and latest activity…</p>
        </div>
      </div>

      <div className="app-loading-progress" aria-hidden="true">
        <span />
      </div>

      <div className="app-loading-layout" aria-hidden="true">
        <aside className="app-loading-sidebar">
          <div className="app-loading-line app-loading-line-brand" />
          <div className="app-loading-line app-loading-line-nav app-loading-line-active" />
          <div className="app-loading-line app-loading-line-nav" />
          <div className="app-loading-line app-loading-line-nav" />
          <div className="app-loading-line app-loading-line-nav" />
          <div className="app-loading-line app-loading-line-nav" />
        </aside>
        <section className="app-loading-content">
          <div className="app-loading-line app-loading-line-title" />
          <div className="app-loading-grid">
            <div className="app-loading-card app-loading-card-wide" />
            <div className="app-loading-card" />
            <div className="app-loading-card" />
          </div>
          <div className="app-loading-table">
            <div className="app-loading-line app-loading-line-table" />
            <div className="app-loading-line app-loading-line-table" />
            <div className="app-loading-line app-loading-line-table" />
          </div>
        </section>
      </div>
    </main>
  );
}
