import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildUiLabCssVars,
  deriveAccentShades,
  exportUiLabCss,
  isValidHex,
  parseUiLabJson,
} from "@/lib/ui-lab/css";
import { isUiLabEnabled } from "@/lib/ui-lab/gate";
import { UI_LAB_PRESETS, getPresetById } from "@/lib/ui-lab/presets";

describe("UI Lab utilities", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("round-trips every built-in preset cleanly through parseUiLabJson", () => {
    expect(UI_LAB_PRESETS.length).toBe(5);
    for (const preset of UI_LAB_PRESETS) {
      const parsed = parseUiLabJson(JSON.stringify(preset.config));
      expect(parsed).not.toBeNull();
      expect(parsed).toEqual(preset.config);
    }
  });

  it("derives valid 6-digit hex shades and handles invalid input safely", () => {
    const derived = deriveAccentShades("#e04f5f");
    expect(isValidHex(derived.accentDark)).toBe(true);
    expect(isValidHex(derived.accentSoftLight)).toBe(true);
    expect(isValidHex(derived.accentSoftDark)).toBe(true);
    expect(derived.accentDark).toMatch(/^#[0-9a-f]{6}$/);
    expect(derived.accentSoftLight).toMatch(/^#[0-9a-f]{6}$/);
    expect(derived.accentSoftDark).toMatch(/^#[0-9a-f]{6}$/);

    const fallback = deriveAccentShades("not-a-color");
    expect(fallback.accentDark).toMatch(/^#[0-9a-f]{6}$/);
    expect(fallback.accentSoftLight).toMatch(/^#[0-9a-f]{6}$/);
    expect(fallback.accentSoftDark).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("builds expected CSS vars for light and dark modes with readable accent foreground", () => {
    const airbnb = getPresetById("airbnb-crisp")!.config;
    const lightVars = buildUiLabCssVars(airbnb, "light");
    expect(lightVars["--lab-paper"]).toBe("#ffffff");
    expect(lightVars["--lab-accent"]).toBe("#e04f5f");
    expect(lightVars["--lab-accent-fg"]).toBe("#ffffff");
    expect(lightVars["--lab-radius-card"]).toBe("16px");
    expect(lightVars["--lab-font-heading"]).toContain("--font-jakarta");

    const mono = getPresetById("minimal-mono")!.config;
    const monoDarkVars = buildUiLabCssVars(mono, "dark");
    expect(monoDarkVars["--lab-accent"]).toBe("#f4f4f4");
    expect(monoDarkVars["--lab-accent-fg"]).toBe("#111111");
    expect(monoDarkVars["--lab-shadow-card"]).toBe("none");
  });

  it("exports copy-pasteable CSS tokens for both light and dark themes", () => {
    const warm = getPresetById("addis-warm")!.config;
    const css = exportUiLabCss(warm);
    expect(css).toContain(":root {");
    expect(css).toContain(':root[data-theme="dark"] {');
    expect(css).toContain(`--teal: ${warm.light.accent};`);
    expect(css).toContain(`--teal: ${warm.dark.accent};`);
    expect(css).toContain(`--heading-tracking: ${warm.typography.headingTrackingEm}em;`);
  });

  it("rejects invalid JSON and clamps out-of-range numbers and bad hex values", () => {
    expect(parseUiLabJson("{bad json")).toBeNull();
    expect(parseUiLabJson("[]")).toBeNull();
    expect(parseUiLabJson('"hello"')).toBeNull();

    const parsed = parseUiLabJson(
      JSON.stringify({
        presetId: "custom-test",
        light: { accent: "bad-hex", paper: "#fff" },
        typography: { baseSizePx: 99, headingTrackingEm: -2, headingFont: "comic-sans" },
        shape: { cardRadiusPx: 999, buttonRadiusPx: -5, inputRadiusPx: 1, cardStyle: "glass" },
        spacing: { sectionGapPx: 100, gridGapPx: 2, cardPaddingPx: 50, containerMaxPx: 4000, headerHeightPx: 10 },
      })
    );

    expect(parsed).not.toBeNull();
    expect(parsed!.light.accent).toBe("#e04f5f");
    expect(parsed!.light.paper).toBe("#ffffff");
    expect(parsed!.typography.baseSizePx).toBe(17);
    expect(parsed!.typography.headingTrackingEm).toBe(-0.055);
    expect(parsed!.typography.headingFont).toBe("jakarta");
    expect(parsed!.shape.cardRadiusPx).toBe(24);
    expect(parsed!.shape.buttonRadiusPx).toBe(0);
    expect(parsed!.shape.inputRadiusPx).toBe(4);
    expect(parsed!.shape.cardStyle).toBe("borderless");
    expect(parsed!.spacing.sectionGapPx).toBe(48);
    expect(parsed!.spacing.gridGapPx).toBe(10);
    expect(parsed!.spacing.cardPaddingPx).toBe(32);
    expect(parsed!.spacing.containerMaxPx).toBe(1600);
    expect(parsed!.spacing.headerHeightPx).toBe(60);
  });

  it("gates UI Lab strictly to development or explicit opt-in", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_ENABLE_UI_LAB", "");
    expect(isUiLabEnabled()).toBe(false);

    vi.stubEnv("NEXT_PUBLIC_ENABLE_UI_LAB", "true");
    expect(isUiLabEnabled()).toBe(true);

    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_ENABLE_UI_LAB", "");
    expect(isUiLabEnabled()).toBe(true);
  });
});
