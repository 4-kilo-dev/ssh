"use client";

import React from "react";
import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";

export const categoryKeys: Record<string, string> = {
  Photography: "categoryPhotography",
  Catering: "categoryCatering",
  Decor: "categoryDecor",
  "Decor & Stage": "categoryDecor",
  "Music & sound": "categoryMusic",
  "Sound & DJ": "categoryMusic",
  Beauty: "categoryBeauty",
  Video: "categoryVideo",
  Flowers: "categoryFlowers",
};

export function localCategory(value: string, locale: "en" | "am") {
  return categoryKeys[value] ? t(categoryKeys[value], locale) : value;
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

export function useListLoading() {
  const { catalogReady } = useDemo();
  return !catalogReady;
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
