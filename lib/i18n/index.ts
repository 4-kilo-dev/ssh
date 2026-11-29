import { en } from "./en";
import { am } from "./am";
import type { Locale } from "./types";

export type { Locale, CopyKey, Dictionary } from "./types";

const dictionaries: Record<Locale, Record<string, string>> = { en, am };

export function t(key: string, locale: Locale): string {
  return dictionaries[locale][key] ?? dictionaries.en[key] ?? key;
}
