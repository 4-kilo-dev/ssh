"use client";

import React, { useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";

export function useDemoLoading() {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setLoading(false), 220);
    return () => window.clearTimeout(timer);
  }, []);
  return loading;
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
