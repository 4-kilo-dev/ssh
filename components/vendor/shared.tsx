"use client";

import React, { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";

export const categoryKeys: Record<string, string> = {
  Photography: "categoryPhotography",
  Catering: "categoryCatering",
  Decor: "categoryDecor",
  "Music & sound": "categoryMusic",
  Beauty: "categoryBeauty",
  Video: "categoryVideo",
  Flowers: "categoryFlowers",
};

export function localCategory(value: string, locale: "en" | "am") {
  return t(categoryKeys[value] || "categoryOther", locale);
}

export function categoryLabel(category: string, locale: "en" | "am") {
  return categoryKeys[category] ? t(categoryKeys[category], locale) : category;
}

export function splitLines(value: string) {
  return value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function getPreviewVendor(demo: ReturnType<typeof useDemo>) {
  return demo.vendors.find((vendor) => vendor.id === demo.previewVendorId) || demo.vendors[0];
}

export function useListLoading() {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setLoading(false), 220);
    return () => window.clearTimeout(timer);
  }, []);
  return loading;
}

export function Heading({ title, description }: { title: string; description?: string }) {
  const { locale } = useDemo();
  return (
    <header className="page-heading">
      <p className="eyebrow">{t("homeKicker", locale)}</p>
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </header>
  );
}

export function DemoNotice() {
  const { locale } = useDemo();
  return (
    <div className="demo-notice" role="note">
      <ShieldAlert size={18} aria-hidden="true" />
      <div>
        <strong>{t("demoNotice", locale)}</strong>
        <p>
          {t("noTransactions", locale)} {t("noCredentials", locale)}
        </p>
      </div>
    </div>
  );
}
