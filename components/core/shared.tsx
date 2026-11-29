"use client";

import React from "react";
import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";

export function useDemoLoading() {
  const { catalogReady } = useDemo();
  return !catalogReady;
}

export function PageHeading({
  kicker,
  title,
  description,
}: {
  kicker?: string;
  title: string;
  description?: string;
}) {
  const { locale } = useDemo();
  return (
    <header className="page-heading">
      <div className="eyebrow">{kicker || t("homeKicker", locale)}</div>
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </header>
  );
}
