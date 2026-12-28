"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { useDemo } from "@/lib/store";
import { t } from "@/lib/i18n";

export type Theme = "light" | "dark";
const THEME_KEY = "addis-gathering-theme";
const THEME_EVENT = "addis-gathering-theme-change";

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function ThemeSync() {
  useEffect(() => {
    const stored = window.localStorage.getItem(THEME_KEY) as Theme | null;
    const preferred = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    applyTheme(stored === "dark" || stored === "light" ? stored : preferred);
  }, []);

  return null;
}

export function ThemeToggle() {
  const { locale } = useDemo();
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    const current = document.documentElement.dataset.theme as Theme | undefined;
    if (current) setTheme(current);

    const handleThemeChange = () => {
      setTheme((document.documentElement.dataset.theme as Theme | undefined) || "light");
    };
    window.addEventListener(THEME_EVENT, handleThemeChange);
    return () => window.removeEventListener(THEME_EVENT, handleThemeChange);
  }, []);

  const nextTheme: Theme = theme === "dark" ? "light" : "dark";
  const label = t(nextTheme === "dark" ? "darkMode" : "lightMode", locale);

  return (
    <button
      type="button"
      className="theme-toggle icon-link"
      aria-label={label}
      title={label}
      onClick={() => {
        applyTheme(nextTheme);
        window.localStorage.setItem(THEME_KEY, nextTheme);
        setTheme(nextTheme);
        window.dispatchEvent(new Event(THEME_EVENT));
      }}
    >
      {theme === "dark" ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
    </button>
  );
}
