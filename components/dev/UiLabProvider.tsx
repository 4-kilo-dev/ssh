"use client";

import React, { useCallback, useEffect, useState } from "react";
import { buildUiLabCssVars, deriveAccentShades, parseUiLabJson } from "@/lib/ui-lab/css";
import {
  DEFAULT_UI_LAB_CONFIG,
  DENSITY_PRESETS,
  cloneUiLabConfig,
  getPresetById,
} from "@/lib/ui-lab/presets";
import type {
  DensityPreset,
  UiLabConfig,
  UiLabPalette,
  UiLabShape,
  UiLabSnapshot,
  UiLabSpacing,
  UiLabTypography,
} from "@/lib/ui-lab/types";
import { UiLabDrawer } from "./UiLabDrawer";

const STATE_KEY = "addis-ui-lab-state-v1";
const SNAPSHOTS_KEY = "addis-ui-lab-snapshots-v1";
const THEME_KEY = "addis-gathering-theme";
const THEME_EVENT = "addis-gathering-theme-change";

interface PersistedState {
  enabled: boolean;
  open: boolean;
  dock: "right" | "left";
  autoDeriveAccent: boolean;
  config: UiLabConfig;
}

export function UiLabProvider() {
  const [hydrated, setHydrated] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [comparingOriginal, setComparingOriginal] = useState(false);
  const [open, setOpen] = useState(false);
  const [dock, setDock] = useState<"right" | "left">("right");
  const [peeking, setPeeking] = useState(false);
  const [autoDeriveAccent, setAutoDeriveAccent] = useState(true);
  const [config, setConfig] = useState<UiLabConfig>(() => cloneUiLabConfig(DEFAULT_UI_LAB_CONFIG));
  const [snapshots, setSnapshots] = useState<UiLabSnapshot[]>([]);
  const [theme, setTheme] = useState<"light" | "dark">("light");

  // Sync theme with ThemeToggle.tsx
  useEffect(() => {
    const syncTheme = () => {
      const current = document.documentElement.dataset.theme;
      setTheme(current === "dark" ? "dark" : "light");
    };
    syncTheme();
    window.addEventListener(THEME_EVENT, syncTheme);
    return () => window.removeEventListener(THEME_EVENT, syncTheme);
  }, []);

  // Hydrate persisted state & snapshots from localStorage
  useEffect(() => {
    try {
      const rawState = window.localStorage.getItem(STATE_KEY);
      if (rawState) {
        const parsed = JSON.parse(rawState) as Partial<PersistedState>;
        if (typeof parsed.enabled === "boolean") setEnabled(parsed.enabled);
        if (typeof parsed.open === "boolean") setOpen(parsed.open);
        if (parsed.dock === "left" || parsed.dock === "right") setDock(parsed.dock);
        if (typeof parsed.autoDeriveAccent === "boolean") {
          setAutoDeriveAccent(parsed.autoDeriveAccent);
        }
        if (parsed.config) {
          const valid = parseUiLabJson(JSON.stringify(parsed.config));
          if (valid) setConfig(valid);
        }
      }
    } catch {
      // Ignore corrupt local storage
    }

    try {
      const rawSnaps = window.localStorage.getItem(SNAPSHOTS_KEY);
      if (rawSnaps) {
        const parsed = JSON.parse(rawSnaps) as UiLabSnapshot[];
        if (Array.isArray(parsed)) {
          setSnapshots(
            parsed.filter(
              (s) => s && typeof s.id === "string" && typeof s.name === "string" && s.config
            )
          );
        }
      }
    } catch {
      // Ignore corrupt snapshots
    }

    setHydrated(true);
  }, []);

  // Persist state changes
  useEffect(() => {
    if (!hydrated) return;
    try {
      const payload: PersistedState = { enabled, open, dock, autoDeriveAccent, config };
      window.localStorage.setItem(STATE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [hydrated, enabled, open, dock, autoDeriveAccent, config]);

  // Persist snapshots
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(snapshots));
    } catch {
      // Ignore quota errors
    }
  }, [hydrated, snapshots]);

  // Apply or clear CSS vars and data attributes on <html>
  useEffect(() => {
    const root = document.documentElement;
    const isActive = enabled && !comparingOriginal;
    const appliedKeys: string[] = [];

    if (isActive) {
      root.dataset.uiLab = "on";
      root.dataset.uiLabCardStyle = config.shape.cardStyle;
      root.dataset.uiLabHeaderStyle = config.shape.headerStyle;
      const vars = buildUiLabCssVars(config, theme);
      for (const [key, value] of Object.entries(vars)) {
        root.style.setProperty(key, value);
        appliedKeys.push(key);
      }
    } else {
      delete root.dataset.uiLab;
      delete root.dataset.uiLabCardStyle;
      delete root.dataset.uiLabHeaderStyle;
    }

    return () => {
      delete root.dataset.uiLab;
      delete root.dataset.uiLabCardStyle;
      delete root.dataset.uiLabHeaderStyle;
      for (const key of appliedKeys) {
        root.style.removeProperty(key);
      }
    };
  }, [enabled, comparingOriginal, config, theme]);

  // Keyboard shortcuts: Alt+Shift+U (drawer), Alt+Shift+O (enabled ON/OFF)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.altKey || !event.shiftKey) return;
      const key = event.key.toLowerCase();
      if (key === "u") {
        event.preventDefault();
        setOpen((v) => !v);
      } else if (key === "o") {
        event.preventDefault();
        setEnabled((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const toggleTheme = useCallback(() => {
    const next: "light" | "dark" = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // Ignore storage error
    }
    setTheme(next);
    window.dispatchEvent(new Event(THEME_EVENT));
  }, [theme]);

  const applyPreset = useCallback((presetId: string) => {
    const preset = getPresetById(presetId);
    if (!preset) return;
    setConfig(cloneUiLabConfig(preset.config));
    setEnabled(true);
  }, []);

  const resetToPreset = useCallback(() => {
    const preset = getPresetById(config.presetId) ?? getPresetById("airbnb-crisp");
    if (preset) {
      setConfig(cloneUiLabConfig(preset.config));
    }
  }, [config.presetId]);

  const updatePalette = useCallback(
    (key: keyof UiLabPalette, value: string) => {
      setConfig((prev) => {
        const currentPalette = theme === "dark" ? prev.dark : prev.light;
        const nextPalette: UiLabPalette = { ...currentPalette, [key]: value };
        if (key === "accent" && autoDeriveAccent) {
          const derived = deriveAccentShades(value);
          nextPalette.accentDark = derived.accentDark;
          nextPalette.accentSoft =
            theme === "dark" ? derived.accentSoftDark : derived.accentSoftLight;
        }
        return theme === "dark"
          ? { ...prev, dark: nextPalette }
          : { ...prev, light: nextPalette };
      });
    },
    [theme, autoDeriveAccent]
  );

  const updateTypography = useCallback((patch: Partial<UiLabTypography>) => {
    setConfig((prev) => ({ ...prev, typography: { ...prev.typography, ...patch } }));
  }, []);

  const updateShape = useCallback((patch: Partial<UiLabShape>) => {
    setConfig((prev) => ({ ...prev, shape: { ...prev.shape, ...patch } }));
  }, []);

  const updateSpacing = useCallback((patch: Partial<UiLabSpacing>) => {
    setConfig((prev) => ({ ...prev, spacing: { ...prev.spacing, ...patch } }));
  }, []);

  const applyDensity = useCallback((density: DensityPreset) => {
    setConfig((prev) => ({
      ...prev,
      spacing: { density, ...DENSITY_PRESETS[density] },
    }));
  }, []);

  const saveSnapshot = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const snapshot: UiLabSnapshot = {
        id: `snap-${Date.now()}`,
        name: trimmed,
        createdAt: new Date().toISOString(),
        config: cloneUiLabConfig(config),
      };
      setSnapshots((prev) => [snapshot, ...prev]);
    },
    [config]
  );

  const loadSnapshot = useCallback((snapshotId: string) => {
    setSnapshots((current) => {
      const target = current.find((s) => s.id === snapshotId);
      if (target) {
        setConfig(cloneUiLabConfig(target.config));
        setEnabled(true);
      }
      return current;
    });
  }, []);

  const deleteSnapshot = useCallback((snapshotId: string) => {
    setSnapshots((prev) => prev.filter((s) => s.id !== snapshotId));
  }, []);

  const importConfig = useCallback((nextConfig: UiLabConfig) => {
    setConfig(cloneUiLabConfig(nextConfig));
    setEnabled(true);
  }, []);

  if (!hydrated) return null;

  return (
    <UiLabDrawer
      enabled={enabled}
      comparingOriginal={comparingOriginal}
      open={open}
      dock={dock}
      peeking={peeking}
      autoDeriveAccent={autoDeriveAccent}
      theme={theme}
      config={config}
      snapshots={snapshots}
      onSetEnabled={setEnabled}
      onSetComparingOriginal={setComparingOriginal}
      onSetOpen={setOpen}
      onToggleDock={() => setDock((d) => (d === "right" ? "left" : "right"))}
      onTogglePeek={() => setPeeking((p) => !p)}
      onSetAutoDeriveAccent={setAutoDeriveAccent}
      onToggleTheme={toggleTheme}
      onApplyPreset={applyPreset}
      onResetToPreset={resetToPreset}
      onUpdatePalette={updatePalette}
      onUpdateTypography={updateTypography}
      onUpdateShape={updateShape}
      onUpdateSpacing={updateSpacing}
      onApplyDensity={applyDensity}
      onSaveSnapshot={saveSnapshot}
      onLoadSnapshot={loadSnapshot}
      onDeleteSnapshot={deleteSnapshot}
      onImportConfig={importConfig}
    />
  );
}
