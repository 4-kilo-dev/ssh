export type FontChoice = "system" | "jakarta" | "dm-sans" | "inter" | "fraunces";
export type CardStyle = "borderless" | "flat" | "elevated" | "tinted";
export type ShadowStrength = "none" | "subtle" | "medium" | "deep";
export type HeaderStyle = "frosted" | "solid" | "minimal";
export type DensityPreset = "compact" | "balanced" | "airy";

export interface UiLabPalette {
  paper: string;
  surface: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
  accentDark: string;
  accentSoft: string;
}

export interface UiLabTypography {
  headingFont: FontChoice;
  bodyFont: FontChoice;
  baseSizePx: number;
  headingTrackingEm: number;
}

export interface UiLabShape {
  cardRadiusPx: number;
  buttonRadiusPx: number;
  inputRadiusPx: number;
  cardStyle: CardStyle;
  shadowStrength: ShadowStrength;
  headerStyle: HeaderStyle;
}

export interface UiLabSpacing {
  density: DensityPreset;
  sectionGapPx: number;
  gridGapPx: number;
  cardPaddingPx: number;
  containerMaxPx: number;
  headerHeightPx: number;
}

export interface UiLabConfig {
  presetId: string;
  light: UiLabPalette;
  dark: UiLabPalette;
  typography: UiLabTypography;
  shape: UiLabShape;
  spacing: UiLabSpacing;
}

export interface UiLabPreset {
  id: string;
  name: string;
  description: string;
  swatch: [string, string, string];
  config: UiLabConfig;
}

export interface UiLabSnapshot {
  id: string;
  name: string;
  createdAt: string;
  config: UiLabConfig;
}
