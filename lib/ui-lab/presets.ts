import type { DensityPreset, UiLabConfig, UiLabPreset } from "./types";

export const DENSITY_PRESETS: Record<
  DensityPreset,
  {
    sectionGapPx: number;
    gridGapPx: number;
    cardPaddingPx: number;
    containerMaxPx: number;
    headerHeightPx: number;
  }
> = {
  compact: {
    sectionGapPx: 20,
    gridGapPx: 14,
    cardPaddingPx: 14,
    containerMaxPx: 1360,
    headerHeightPx: 66,
  },
  balanced: {
    sectionGapPx: 28,
    gridGapPx: 18,
    cardPaddingPx: 18,
    containerMaxPx: 1400,
    headerHeightPx: 74,
  },
  airy: {
    sectionGapPx: 38,
    gridGapPx: 24,
    cardPaddingPx: 22,
    containerMaxPx: 1440,
    headerHeightPx: 80,
  },
};

export function cloneUiLabConfig(config: UiLabConfig): UiLabConfig {
  return {
    presetId: config.presetId,
    light: { ...config.light },
    dark: { ...config.dark },
    typography: { ...config.typography },
    shape: { ...config.shape },
    spacing: { ...config.spacing },
  };
}

export const UI_LAB_PRESETS: UiLabPreset[] = [
  {
    id: "original",
    name: "Original Baseline",
    description: "Current mint/teal tokens with Arial & tinted cards",
    swatch: ["#f7f7f3", "#0d5d56", "#dce3df"],
    config: {
      presetId: "original",
      light: {
        paper: "#f7f7f3",
        surface: "#ffffff",
        ink: "#172b2a",
        muted: "#64716f",
        line: "#dce3df",
        accent: "#0d5d56",
        accentDark: "#084b46",
        accentSoft: "#e6f1ee",
      },
      dark: {
        paper: "#0d1715",
        surface: "#152420",
        ink: "#e6f0ed",
        muted: "#a5b7b1",
        line: "#2d4740",
        accent: "#177f72",
        accentDark: "#12695f",
        accentSoft: "#1b4039",
      },
      typography: {
        headingFont: "system",
        bodyFont: "system",
        baseSizePx: 15,
        headingTrackingEm: -0.055,
      },
      shape: {
        cardRadiusPx: 16,
        buttonRadiusPx: 10,
        inputRadiusPx: 11,
        cardStyle: "tinted",
        shadowStrength: "subtle",
        headerStyle: "frosted",
      },
      spacing: {
        density: "balanced",
        ...DENSITY_PRESETS.balanced,
      },
    },
  },
  {
    id: "airbnb-crisp",
    name: "Airbnb Crisp",
    description: "Pure white canvas, borderless cards, coral accent",
    swatch: ["#ffffff", "#e04f5f", "#ebebeb"],
    config: {
      presetId: "airbnb-crisp",
      light: {
        paper: "#ffffff",
        surface: "#ffffff",
        ink: "#222222",
        muted: "#717171",
        line: "#ebebeb",
        accent: "#e04f5f",
        accentDark: "#c73949",
        accentSoft: "#fff0f2",
      },
      dark: {
        paper: "#111111",
        surface: "#1c1c1c",
        ink: "#f5f5f5",
        muted: "#a3a3a3",
        line: "#2c2c2c",
        accent: "#ff5a6e",
        accentDark: "#e04457",
        accentSoft: "#331a1e",
      },
      typography: {
        headingFont: "jakarta",
        bodyFont: "jakarta",
        baseSizePx: 15,
        headingTrackingEm: -0.02,
      },
      shape: {
        cardRadiusPx: 16,
        buttonRadiusPx: 12,
        inputRadiusPx: 12,
        cardStyle: "borderless",
        shadowStrength: "subtle",
        headerStyle: "minimal",
      },
      spacing: {
        density: "airy",
        ...DENSITY_PRESETS.airy,
      },
    },
  },
  {
    id: "addis-warm",
    name: "Addis Warm Hospitality",
    description: "Warm ivory stone, Fraunces serif & terracotta",
    swatch: ["#faf8f5", "#c25934", "#e8e1d9"],
    config: {
      presetId: "addis-warm",
      light: {
        paper: "#faf8f5",
        surface: "#ffffff",
        ink: "#1f1b18",
        muted: "#6e655e",
        line: "#e8e1d9",
        accent: "#c25934",
        accentDark: "#9e4424",
        accentSoft: "#faece6",
      },
      dark: {
        paper: "#141210",
        surface: "#1e1a17",
        ink: "#f5f1ec",
        muted: "#a99f96",
        line: "#332c26",
        accent: "#e0754f",
        accentDark: "#c75d38",
        accentSoft: "#362119",
      },
      typography: {
        headingFont: "fraunces",
        bodyFont: "dm-sans",
        baseSizePx: 15,
        headingTrackingEm: -0.025,
      },
      shape: {
        cardRadiusPx: 14,
        buttonRadiusPx: 10,
        inputRadiusPx: 10,
        cardStyle: "flat",
        shadowStrength: "subtle",
        headerStyle: "solid",
      },
      spacing: {
        density: "airy",
        ...DENSITY_PRESETS.airy,
      },
    },
  },
  {
    id: "neutral-emerald",
    name: "Clean Neutral Teal",
    description: "Crisp neutral surfaces keeping signature teal",
    swatch: ["#ffffff", "#0d6e64", "#e5e7e6"],
    config: {
      presetId: "neutral-emerald",
      light: {
        paper: "#ffffff",
        surface: "#f8f9f8",
        ink: "#181a19",
        muted: "#666b69",
        line: "#e5e7e6",
        accent: "#0d6e64",
        accentDark: "#09544c",
        accentSoft: "#e7f3f1",
      },
      dark: {
        paper: "#101211",
        surface: "#191c1b",
        ink: "#f0f2f1",
        muted: "#9ea5a2",
        line: "#2b302e",
        accent: "#22a094",
        accentDark: "#1a8278",
        accentSoft: "#16302d",
      },
      typography: {
        headingFont: "jakarta",
        bodyFont: "jakarta",
        baseSizePx: 15,
        headingTrackingEm: -0.02,
      },
      shape: {
        cardRadiusPx: 14,
        buttonRadiusPx: 10,
        inputRadiusPx: 10,
        cardStyle: "elevated",
        shadowStrength: "subtle",
        headerStyle: "frosted",
      },
      spacing: {
        density: "balanced",
        ...DENSITY_PRESETS.balanced,
      },
    },
  },
  {
    id: "minimal-mono",
    name: "Minimal Mono Workspace",
    description: "Sharp monochrome SaaS layout, Inter & flat lines",
    swatch: ["#fafafa", "#111111", "#e5e5e5"],
    config: {
      presetId: "minimal-mono",
      light: {
        paper: "#fafafa",
        surface: "#ffffff",
        ink: "#111111",
        muted: "#666666",
        line: "#e5e5e5",
        accent: "#111111",
        accentDark: "#333333",
        accentSoft: "#efefef",
      },
      dark: {
        paper: "#0d0d0d",
        surface: "#161616",
        ink: "#f4f4f4",
        muted: "#999999",
        line: "#292929",
        accent: "#f4f4f4",
        accentDark: "#d4d4d4",
        accentSoft: "#262626",
      },
      typography: {
        headingFont: "inter",
        bodyFont: "inter",
        baseSizePx: 14,
        headingTrackingEm: -0.02,
      },
      shape: {
        cardRadiusPx: 8,
        buttonRadiusPx: 8,
        inputRadiusPx: 8,
        cardStyle: "flat",
        shadowStrength: "none",
        headerStyle: "solid",
      },
      spacing: {
        density: "compact",
        ...DENSITY_PRESETS.compact,
      },
    },
  },
];

const AIRBNB_PRESET = UI_LAB_PRESETS.find((preset) => preset.id === "airbnb-crisp")!;

export const DEFAULT_UI_LAB_CONFIG: UiLabConfig = cloneUiLabConfig(AIRBNB_PRESET.config);

export function getPresetById(id: string): UiLabPreset | undefined {
  return UI_LAB_PRESETS.find((preset) => preset.id === id);
}
