"use client";

import { useEffect } from "react";
import { useDemo } from "@/lib/store";

/** Syncs `<html lang>` and text direction globally across every route group. */
export function LocaleSync() {
  const { locale } = useDemo();

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = "ltr";
  }, [locale]);

  return null;
}
