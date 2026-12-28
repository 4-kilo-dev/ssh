import { DEFAULT_UI_LAB_CONFIG } from "./presets";
import type {
  CardStyle,
  DensityPreset,
  FontChoice,
  HeaderStyle,
  ShadowStrength,
  UiLabConfig,
  UiLabPalette,
} from "./types";

const HEX_6_RE = /^#[0-9a-fA-F]{6}$/;
const HEX_3_RE = /^#[0-9a-fA-F]{3}$/;

export function isValidHex(value: string): boolean {
  return typeof value === "string" && (HEX_6_RE.test(value.trim()) || HEX_3_RE.test(value.trim()));
}

function normalizeHex(hex: string, fallback = "#0d5d56"): string {
  const trimmed = typeof hex === "string" ? hex.trim() : "";
  if (HEX_6_RE.test(trimmed)) return trimmed.toLowerCase();
  if (HEX_3_RE.test(trimmed)) {
    const [, r, g, b] = trimmed.toLowerCase();
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHex(hex).slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${clamp(r).toString(16).padStart(2, "0")}${clamp(g).toString(16).padStart(2, "0")}${clamp(b).toString(16).padStart(2, "0")}`;
}

function mixHex(a: string, b: string, weightB: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(ar + (br - ar) * w, ag + (bg - ag) * w, ab + (bb - ab) * w);
}

function relativeLuminance(hex: string): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function getReadableForeground(bgHex: string): string {
  return relativeLuminance(bgHex) > 0.45 ? "#111111" : "#ffffff";
}

export function deriveAccentShades(hex: string): {
  accentDark: string;
  accentSoftLight: string;
  accentSoftDark: string;
} {
  const base = normalizeHex(hex, "#e04f5f");
  const lum = relativeLuminance(base);
  const accentDark = lum < 0.08 ? mixHex(base, "#ffffff", 0.2) : mixHex(base, "#000000", 0.16);
  return {
    accentDark,
    accentSoftLight: mixHex(base, "#ffffff", 0.9),
    accentSoftDark: mixHex(base, "#141414", 0.8),
  };
}

export function resolveFontStack(choice: FontChoice): string {
  switch (choice) {
    case "jakarta":
      return 'var(--font-jakarta), var(--font-ethiopic), "Noto Sans Ethiopic", system-ui, sans-serif';
    case "dm-sans":
      return 'var(--font-dm-sans), var(--font-ethiopic), "Noto Sans Ethiopic", system-ui, sans-serif';
    case "inter":
      return 'var(--font-inter), var(--font-ethiopic), "Noto Sans Ethiopic", system-ui, sans-serif';
    case "fraunces":
      return 'var(--font-fraunces), Georgia, var(--font-ethiopic), "Noto Sans Ethiopic", serif';
    case "system":
    default:
      return 'Arial, "Noto Sans Ethiopic", "Noto Sans", system-ui, sans-serif';
  }
}

const SHADOW_SCALE_LIGHT: Record<ShadowStrength, { base: string; hover: string }> = {
  none: { base: "none", hover: "none" },
  subtle: {
    base: "0 2px 10px rgba(0, 0, 0, 0.05)",
    hover: "0 10px 26px rgba(0, 0, 0, 0.09)",
  },
  medium: {
    base: "0 6px 20px rgba(0, 0, 0, 0.08)",
    hover: "0 16px 34px rgba(0, 0, 0, 0.13)",
  },
  deep: {
    base: "0 12px 32px rgba(0, 0, 0, 0.13)",
    hover: "0 22px 48px rgba(0, 0, 0, 0.19)",
  },
};

const SHADOW_SCALE_DARK: Record<ShadowStrength, { base: string; hover: string }> = {
  none: { base: "none", hover: "none" },
  subtle: {
    base: "0 2px 12px rgba(0, 0, 0, 0.24)",
    hover: "0 10px 28px rgba(0, 0, 0, 0.36)",
  },
  medium: {
    base: "0 8px 24px rgba(0, 0, 0, 0.35)",
    hover: "0 18px 40px rgba(0, 0, 0, 0.48)",
  },
  deep: {
    base: "0 14px 36px rgba(0, 0, 0, 0.48)",
    hover: "0 24px 54px rgba(0, 0, 0, 0.62)",
  },
};

export function buildUiLabCssVars(
  config: UiLabConfig,
  theme: "light" | "dark"
): Record<string, string> {
  const palette = theme === "dark" ? config.dark : config.light;
  const shadows =
    theme === "dark"
      ? SHADOW_SCALE_DARK[config.shape.shadowStrength]
      : SHADOW_SCALE_LIGHT[config.shape.shadowStrength];

  return {
    "--lab-paper": palette.paper,
    "--lab-surface": palette.surface,
    "--lab-ink": palette.ink,
    "--lab-muted": palette.muted,
    "--lab-line": palette.line,
    "--lab-accent": palette.accent,
    "--lab-accent-dark": palette.accentDark,
    "--lab-accent-soft": palette.accentSoft,
    "--lab-accent-fg": getReadableForeground(palette.accent),
    "--lab-font-heading": resolveFontStack(config.typography.headingFont),
    "--lab-font-body": resolveFontStack(config.typography.bodyFont),
    "--lab-font-size": `${config.typography.baseSizePx}px`,
    "--lab-heading-tracking": `${config.typography.headingTrackingEm}em`,
    "--lab-radius-card": `${config.shape.cardRadiusPx}px`,
    "--lab-radius-btn": `${config.shape.buttonRadiusPx}px`,
    "--lab-radius-input": `${config.shape.inputRadiusPx}px`,
    "--lab-gap-section": `${config.spacing.sectionGapPx}px`,
    "--lab-gap-grid": `${config.spacing.gridGapPx}px`,
    "--lab-pad-card": `${config.spacing.cardPaddingPx}px`,
    "--lab-container-max": `${config.spacing.containerMaxPx}px`,
    "--lab-header-height": `${config.spacing.headerHeightPx}px`,
    "--lab-shadow-card": shadows.base,
    "--lab-shadow-card-hover": shadows.hover,
  };
}

export function exportUiLabCss(config: UiLabConfig): string {
  const light = config.light;
  const dark = config.dark;
  const { typography: typo, shape, spacing } = config;
  const lightFg = getReadableForeground(light.accent);
  const darkFg = getReadableForeground(dark.accent);

  return [
    `/* UI Lab Export — preset: ${config.presetId} */`,
    `/* Typography: heading=${typo.headingFont}, body=${typo.bodyFont}, base=${typo.baseSizePx}px, tracking=${typo.headingTrackingEm}em */`,
    `/* Shape: cardRadius=${shape.cardRadiusPx}px, btnRadius=${shape.buttonRadiusPx}px, inputRadius=${shape.inputRadiusPx}px, cardStyle=${shape.cardStyle}, shadow=${shape.shadowStrength}, header=${shape.headerStyle} */`,
    `/* Spacing: density=${spacing.density}, sectionGap=${spacing.sectionGapPx}px, gridGap=${spacing.gridGapPx}px, cardPad=${spacing.cardPaddingPx}px, containerMax=${spacing.containerMaxPx}px, headerHeight=${spacing.headerHeightPx}px */`,
    "",
    ":root {",
    `  --paper: ${light.paper};`,
    `  --surface: ${light.surface};`,
    `  --ink: ${light.ink};`,
    `  --muted: ${light.muted};`,
    `  --line: ${light.line};`,
    `  --teal: ${light.accent};`,
    `  --teal-dark: ${light.accentDark};`,
    `  --teal-soft: ${light.accentSoft};`,
    `  --accent-fg: ${lightFg};`,
    `  --font-heading: ${resolveFontStack(typo.headingFont)};`,
    `  --font-body: ${resolveFontStack(typo.bodyFont)};`,
    `  --base-font-size: ${typo.baseSizePx}px;`,
    `  --heading-tracking: ${typo.headingTrackingEm}em;`,
    `  --radius-card: ${shape.cardRadiusPx}px;`,
    `  --radius-btn: ${shape.buttonRadiusPx}px;`,
    `  --radius-input: ${shape.inputRadiusPx}px;`,
    `  --gap-section: ${spacing.sectionGapPx}px;`,
    `  --gap-grid: ${spacing.gridGapPx}px;`,
    `  --pad-card: ${spacing.cardPaddingPx}px;`,
    `  --container-max: ${spacing.containerMaxPx}px;`,
    `  --header-height: ${spacing.headerHeightPx}px;`,
    "}",
    "",
    ':root[data-theme="dark"] {',
    `  --paper: ${dark.paper};`,
    `  --surface: ${dark.surface};`,
    `  --ink: ${dark.ink};`,
    `  --muted: ${dark.muted};`,
    `  --line: ${dark.line};`,
    `  --teal: ${dark.accent};`,
    `  --teal-dark: ${dark.accentDark};`,
    `  --teal-soft: ${dark.accentSoft};`,
    `  --accent-fg: ${darkFg};`,
    "}",
  ].join("\n");
}

const FONT_CHOICES: readonly FontChoice[] = ["system", "jakarta", "dm-sans", "inter", "fraunces"];
const CARD_STYLES: readonly CardStyle[] = ["borderless", "flat", "elevated", "tinted"];
const SHADOW_STRENGTHS: readonly ShadowStrength[] = ["none", "subtle", "medium", "deep"];
const HEADER_STYLES: readonly HeaderStyle[] = ["frosted", "solid", "minimal"];
const DENSITY_CHOICES: readonly DensityPreset[] = ["compact", "balanced", "airy"];

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function sanitizePalette(raw: unknown, fallback: UiLabPalette): UiLabPalette {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const hexOr = (key: keyof UiLabPalette) =>
    typeof obj[key] === "string" && isValidHex(obj[key] as string)
      ? normalizeHex(obj[key] as string, fallback[key])
      : fallback[key];
  return {
    paper: hexOr("paper"),
    surface: hexOr("surface"),
    ink: hexOr("ink"),
    muted: hexOr("muted"),
    line: hexOr("line"),
    accent: hexOr("accent"),
    accentDark: hexOr("accentDark"),
    accentSoft: hexOr("accentSoft"),
  };
}

export function parseUiLabJson(raw: string): UiLabConfig | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    const typo =
      obj.typography && typeof obj.typography === "object"
        ? (obj.typography as Record<string, unknown>)
        : {};
    const shape =
      obj.shape && typeof obj.shape === "object"
        ? (obj.shape as Record<string, unknown>)
        : {};
    const spacing =
      obj.spacing && typeof obj.spacing === "object"
        ? (obj.spacing as Record<string, unknown>)
        : {};

    const d = DEFAULT_UI_LAB_CONFIG;
    return {
      presetId:
        typeof obj.presetId === "string" && obj.presetId.trim()
          ? obj.presetId.trim()
          : "custom",
      light: sanitizePalette(obj.light, d.light),
      dark: sanitizePalette(obj.dark, d.dark),
      typography: {
        headingFont: pickEnum(typo.headingFont, FONT_CHOICES, d.typography.headingFont),
        bodyFont: pickEnum(typo.bodyFont, FONT_CHOICES, d.typography.bodyFont),
        baseSizePx: Math.round(clampNum(typo.baseSizePx, 13, 17, d.typography.baseSizePx)),
        headingTrackingEm:
          Math.round(clampNum(typo.headingTrackingEm, -0.055, 0.01, d.typography.headingTrackingEm) * 1000) /
          1000,
      },
      shape: {
        cardRadiusPx: Math.round(clampNum(shape.cardRadiusPx, 0, 24, d.shape.cardRadiusPx)),
        buttonRadiusPx: Math.round(clampNum(shape.buttonRadiusPx, 0, 999, d.shape.buttonRadiusPx)),
        inputRadiusPx: Math.round(clampNum(shape.inputRadiusPx, 4, 16, d.shape.inputRadiusPx)),
        cardStyle: pickEnum(shape.cardStyle, CARD_STYLES, d.shape.cardStyle),
        shadowStrength: pickEnum(shape.shadowStrength, SHADOW_STRENGTHS, d.shape.shadowStrength),
        headerStyle: pickEnum(shape.headerStyle, HEADER_STYLES, d.shape.headerStyle),
      },
      spacing: {
        density: pickEnum(spacing.density, DENSITY_CHOICES, d.spacing.density),
        sectionGapPx: Math.round(clampNum(spacing.sectionGapPx, 16, 48, d.spacing.sectionGapPx)),
        gridGapPx: Math.round(clampNum(spacing.gridGapPx, 10, 32, d.spacing.gridGapPx)),
        cardPaddingPx: Math.round(clampNum(spacing.cardPaddingPx, 12, 32, d.spacing.cardPaddingPx)),
        containerMaxPx: Math.round(clampNum(spacing.containerMaxPx, 1120, 1600, d.spacing.containerMaxPx)),
        headerHeightPx: Math.round(clampNum(spacing.headerHeightPx, 60, 92, d.spacing.headerHeightPx)),
      },
    };
  } catch {
    return null;
  }
}
