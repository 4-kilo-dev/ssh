"use client";

import React from "react";
import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";

export function useLoading() {
  const { catalogReady } = useDemo();
  return !catalogReady;
}

export function PageHeading({ title, description }: { title: string; description?: string }) {
  const { locale } = useDemo();
  return (
    <header className="page-heading">
      <p className="eyebrow">{t("homeKicker", locale)}</p>
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </header>
  );
}
