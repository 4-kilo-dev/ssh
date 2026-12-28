"use client";

import React, { useState } from "react";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Moon,
  Palette,
  PanelLeft,
  PanelRight,
  Power,
  RotateCcw,
  Save,
  Sun,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { exportUiLabCss, isValidHex, parseUiLabJson } from "@/lib/ui-lab/css";
import { UI_LAB_PRESETS, getPresetById } from "@/lib/ui-lab/presets";
import type {
  CardStyle,
  DensityPreset,
  FontChoice,
  HeaderStyle,
  ShadowStrength,
  UiLabConfig,
  UiLabPalette,
  UiLabShape,
  UiLabSnapshot,
  UiLabSpacing,
  UiLabTypography,
} from "@/lib/ui-lab/types";
import "./ui-lab-drawer.css";

type DrawerTab = "presets" | "colors" | "type" | "spacing";

const COLOR_ROWS: { key: keyof UiLabPalette; label: string }[] = [
  { key: "accent", label: "Accent" },
  { key: "accentDark", label: "Accent Hover" },
  { key: "accentSoft", label: "Accent Soft" },
  { key: "paper", label: "Page Background" },
  { key: "surface", label: "Card Surface" },
  { key: "ink", label: "Primary Text" },
  { key: "muted", label: "Muted Text" },
  { key: "line", label: "Border Line" },
];

const FONT_OPTIONS: { value: FontChoice; label: string }[] = [
  { value: "jakarta", label: "Plus Jakarta Sans" },
  { value: "dm-sans", label: "DM Sans" },
  { value: "inter", label: "Inter" },
  { value: "fraunces", label: "Fraunces (Serif)" },
  { value: "system", label: "System (Arial)" },
];

const CARD_STYLES: { value: CardStyle; label: string }[] = [
  { value: "borderless", label: "Borderless" },
  { value: "flat", label: "Flat" },
  { value: "elevated", label: "Elevated" },
  { value: "tinted", label: "Tinted" },
];

const SHADOW_OPTIONS: { value: ShadowStrength; label: string }[] = [
  { value: "none", label: "None" },
  { value: "subtle", label: "Subtle" },
  { value: "medium", label: "Medium" },
  { value: "deep", label: "Deep" },
];

const HEADER_OPTIONS: { value: HeaderStyle; label: string }[] = [
  { value: "frosted", label: "Frosted" },
  { value: "solid", label: "Solid" },
  { value: "minimal", label: "Minimal" },
];

const DENSITY_OPTIONS: { value: DensityPreset; label: string }[] = [
  { value: "compact", label: "Compact" },
  { value: "balanced", label: "Balanced" },
  { value: "airy", label: "Airy" },
];

interface UiLabDrawerProps {
  enabled: boolean;
  comparingOriginal: boolean;
  open: boolean;
  dock: "right" | "left";
  peeking: boolean;
  autoDeriveAccent: boolean;
  theme: "light" | "dark";
  config: UiLabConfig;
  snapshots: UiLabSnapshot[];
  onSetEnabled: (value: boolean) => void;
  onSetComparingOriginal: (value: boolean) => void;
  onSetOpen: (value: boolean) => void;
  onToggleDock: () => void;
  onTogglePeek: () => void;
  onSetAutoDeriveAccent: (value: boolean) => void;
  onToggleTheme: () => void;
  onApplyPreset: (presetId: string) => void;
  onResetToPreset: () => void;
  onUpdatePalette: (key: keyof UiLabPalette, value: string) => void;
  onUpdateTypography: (patch: Partial<UiLabTypography>) => void;
  onUpdateShape: (patch: Partial<UiLabShape>) => void;
  onUpdateSpacing: (patch: Partial<UiLabSpacing>) => void;
  onApplyDensity: (density: DensityPreset) => void;
  onSaveSnapshot: (name: string) => void;
  onLoadSnapshot: (id: string) => void;
  onDeleteSnapshot: (id: string) => void;
  onImportConfig: (config: UiLabConfig) => void;
}

export function UiLabDrawer(props: UiLabDrawerProps) {
  const {
    enabled,
    comparingOriginal,
    open,
    dock,
    peeking,
    autoDeriveAccent,
    theme,
    config,
    snapshots,
  } = props;

  const [tab, setTab] = useState<DrawerTab>("presets");
  const [snapshotName, setSnapshotName] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  const [hexDrafts, setHexDrafts] = useState<Partial<Record<keyof UiLabPalette, string>>>({});

  const activePreset = getPresetById(config.presetId);
  const activePalette = theme === "dark" ? config.dark : config.light;

  const showNotice = (msg: string) => {
    setCopiedNotice(msg);
    window.setTimeout(() => {
      setCopiedNotice((cur) => (cur === msg ? null : cur));
    }, 2000);
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showNotice(`${label} copied`);
    } catch {
      showNotice(`Unable to copy ${label}`);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        data-ui-lab-panel="true"
        className={`ui-lab-pill ${dock === "left" ? "is-left" : ""}`}
        onClick={() => props.onSetOpen(true)}
        title="Open UI Lab (Alt+Shift+U)"
      >
        <span className={`ui-lab-pill-dot ${enabled ? "is-active" : ""}`} />
        <Palette size={15} aria-hidden="true" />
        <span>UI Lab</span>
        {enabled && (
          <span className="ui-lab-pill-badge">{activePreset?.name ?? config.presetId}</span>
        )}
      </button>
    );
  }

  return (
    <aside
      data-ui-lab-panel="true"
      className={`ui-lab-drawer ${dock === "left" ? "is-left" : "is-right"} ${
        peeking ? "is-peeking" : ""
      }`}
      aria-label="UI Lab Design Studio"
    >
      <header className="ui-lab-header">
        <div className="ui-lab-title">
          <Palette size={15} aria-hidden="true" />
          <span>UI Lab</span>
          <small>DEV</small>
        </div>
        <div className="ui-lab-header-actions">
          <button
            type="button"
            className="ui-lab-icon-btn"
            onClick={props.onToggleTheme}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            aria-label="Toggle light or dark theme"
          >
            {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
          </button>
          <button
            type="button"
            className={`ui-lab-icon-btn ${peeking ? "is-active" : ""}`}
            onClick={props.onTogglePeek}
            title="Toggle translucent peek"
            aria-label="Toggle panel transparency"
          >
            {peeking ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
          <button
            type="button"
            className="ui-lab-icon-btn"
            onClick={props.onToggleDock}
            title={`Dock ${dock === "right" ? "left" : "right"}`}
            aria-label="Switch dock side"
          >
            {dock === "right" ? <PanelLeft size={14} /> : <PanelRight size={14} />}
          </button>
          <button
            type="button"
            className="ui-lab-icon-btn"
            onClick={() => props.onSetOpen(false)}
            title="Collapse drawer (Alt+Shift+U)"
            aria-label="Close UI Lab"
          >
            <X size={14} />
          </button>
        </div>
      </header>

      <div className="ui-lab-master-bar">
        <button
          type="button"
          className={`ui-lab-toggle-btn ${enabled ? "is-on" : ""}`}
          onClick={() => props.onSetEnabled(!enabled)}
          title="Toggle live overrides (Alt+Shift+O)"
        >
          <Power size={13} aria-hidden="true" />
          <span>{enabled ? "Overrides ON" : "Overrides OFF"}</span>
        </button>
        <button
          type="button"
          className={`ui-lab-compare-btn ${comparingOriginal ? "is-holding" : ""}`}
          disabled={!enabled}
          onMouseDown={() => props.onSetComparingOriginal(true)}
          onMouseUp={() => props.onSetComparingOriginal(false)}
          onMouseLeave={() => props.onSetComparingOriginal(false)}
          onTouchStart={() => props.onSetComparingOriginal(true)}
          onTouchEnd={() => props.onSetComparingOriginal(false)}
          onClick={() => {
            if (comparingOriginal) props.onSetComparingOriginal(false);
          }}
          title="Press & hold to peek at original baseline"
        >
          <span>{comparingOriginal ? "Original" : "Hold: Orig"}</span>
        </button>
      </div>

      <nav className="ui-lab-tabs" aria-label="UI Lab sections">
        {(
          [
            ["presets", "Presets"],
            ["colors", "Colors"],
            ["type", "Type & Feel"],
            ["spacing", "Spacing"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`ui-lab-tab ${tab === id ? "is-active" : ""}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="ui-lab-body">
        {!enabled && (
          <p className="ui-lab-note">
            Overrides are currently OFF so you are viewing the untouched app. Click{" "}
            <strong>Overrides ON</strong> or pick any preset below to preview live.
          </p>
        )}

        {tab === "presets" && (
          <>
            <section className="ui-lab-section">
              <h3 className="ui-lab-section-title">Built-in Vibes</h3>
              <div className="ui-lab-preset-grid">
                {UI_LAB_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`ui-lab-preset-card ${
                      config.presetId === preset.id ? "is-selected" : ""
                    }`}
                    onClick={() => props.onApplyPreset(preset.id)}
                  >
                    <span className="ui-lab-swatches" aria-hidden="true">
                      {preset.swatch.map((hex, i) => (
                        <span
                          key={`${preset.id}-${i}`}
                          className="ui-lab-swatch"
                          style={{ background: hex }}
                        />
                      ))}
                    </span>
                    <span className="ui-lab-preset-meta">
                      <strong>{preset.name}</strong>
                      <small>{preset.description}</small>
                    </span>
                    {config.presetId === preset.id && <Check size={14} color="#60a5fa" />}
                  </button>
                ))}
              </div>
            </section>

            <section className="ui-lab-section">
              <h3 className="ui-lab-section-title">
                <span>Saved Snapshots</span>
                <span>{snapshots.length}</span>
              </h3>
              <form
                className="ui-lab-snapshot-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!snapshotName.trim()) return;
                  props.onSaveSnapshot(snapshotName);
                  setSnapshotName("");
                  showNotice("Snapshot saved");
                }}
              >
                <input
                  type="text"
                  className="ui-lab-input"
                  placeholder="Name current tweaks..."
                  value={snapshotName}
                  onChange={(e) => setSnapshotName(e.target.value)}
                />
                <button type="submit" className="ui-lab-btn is-primary" title="Save snapshot">
                  <Save size={13} />
                </button>
              </form>
              {snapshots.length === 0 ? (
                <p className="ui-lab-note">No saved snapshots yet. Tweak values and save them here.</p>
              ) : (
                <div className="ui-lab-snapshot-list">
                  {snapshots.map((snap) => (
                    <div key={snap.id} className="ui-lab-snapshot-row">
                      <button
                        type="button"
                        className="ui-lab-snapshot-load"
                        onClick={() => props.onLoadSnapshot(snap.id)}
                        title={`Load "${snap.name}"`}
                      >
                        {snap.name}
                      </button>
                      <button
                        type="button"
                        className="ui-lab-icon-btn"
                        onClick={() => props.onDeleteSnapshot(snap.id)}
                        aria-label={`Delete snapshot ${snap.name}`}
                        title="Delete snapshot"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {tab === "colors" && (
          <section className="ui-lab-section">
            <h3 className="ui-lab-section-title">
              <span>Editing {theme === "dark" ? "Dark" : "Light"} Palette</span>
              <span>{theme.toUpperCase()}</span>
            </h3>
            <label className="ui-lab-checkbox-row">
              <input
                type="checkbox"
                checked={autoDeriveAccent}
                onChange={(e) => props.onSetAutoDeriveAccent(e.target.checked)}
              />
              <span>Auto-derive hover & soft shades from Accent</span>
            </label>
            {COLOR_ROWS.map(({ key, label }) => {
              const current = activePalette[key];
              const display = hexDrafts[key] ?? current;
              return (
                <div key={key} className="ui-lab-color-row">
                  <span className="ui-lab-color-label">{label}</span>
                  <input
                    type="color"
                    className="ui-lab-color-picker"
                    value={isValidHex(current) ? current : "#000000"}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHexDrafts((d) => {
                        const next = { ...d };
                        delete next[key];
                        return next;
                      });
                      props.onUpdatePalette(key, val);
                      if (!enabled) props.onSetEnabled(true);
                    }}
                    aria-label={`${label} color picker`}
                  />
                  <input
                    type="text"
                    className="ui-lab-input"
                    value={display}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHexDrafts((d) => ({ ...d, [key]: val }));
                      if (isValidHex(val)) {
                        props.onUpdatePalette(key, val);
                        if (!enabled) props.onSetEnabled(true);
                      }
                    }}
                    onBlur={() => {
                      setHexDrafts((d) => {
                        const next = { ...d };
                        delete next[key];
                        return next;
                      });
                    }}
                    aria-label={`${label} hex value`}
                  />
                </div>
              );
            })}
          </section>
        )}

        {tab === "type" && (
          <>
            <section className="ui-lab-section">
              <h3 className="ui-lab-section-title">Typography</h3>
              <label className="ui-lab-field">
                <span className="ui-lab-field-head">
                  <span>Heading Font</span>
                </span>
                <select
                  className="ui-lab-select"
                  value={config.typography.headingFont}
                  onChange={(e) => {
                    props.onUpdateTypography({ headingFont: e.target.value as FontChoice });
                    if (!enabled) props.onSetEnabled(true);
                  }}
                >
                  {FONT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ui-lab-field">
                <span className="ui-lab-field-head">
                  <span>Body Font</span>
                </span>
                <select
                  className="ui-lab-select"
                  value={config.typography.bodyFont}
                  onChange={(e) => {
                    props.onUpdateTypography({ bodyFont: e.target.value as FontChoice });
                    if (!enabled) props.onSetEnabled(true);
                  }}
                >
                  {FONT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ui-lab-field">
                <span className="ui-lab-field-head">
                  <span>Base Font Size</span>
                  <span>{config.typography.baseSizePx}px</span>
                </span>
                <input
                  type="range"
                  className="ui-lab-range"
                  min={13}
                  max={17}
                  step={1}
                  value={config.typography.baseSizePx}
                  onChange={(e) => {
                    props.onUpdateTypography({ baseSizePx: Number(e.target.value) });
                    if (!enabled) props.onSetEnabled(true);
                  }}
                />
              </label>
              <label className="ui-lab-field">
                <span className="ui-lab-field-head">
                  <span>Heading Tracking</span>
                  <span>{config.typography.headingTrackingEm}em</span>
                </span>
                <input
                  type="range"
                  className="ui-lab-range"
                  min={-0.055}
                  max={0.01}
                  step={0.005}
                  value={config.typography.headingTrackingEm}
                  onChange={(e) => {
                    props.onUpdateTypography({ headingTrackingEm: Number(e.target.value) });
                    if (!enabled) props.onSetEnabled(true);
                  }}
                />
              </label>
            </section>

            <section className="ui-lab-section">
              <h3 className="ui-lab-section-title">Radii & Feel</h3>
              <label className="ui-lab-field">
                <span className="ui-lab-field-head">
                  <span>Card Radius</span>
                  <span>{config.shape.cardRadiusPx}px</span>
                </span>
                <input
                  type="range"
                  className="ui-lab-range"
                  min={0}
                  max={24}
                  step={1}
                  value={config.shape.cardRadiusPx}
                  onChange={(e) => {
                    props.onUpdateShape({ cardRadiusPx: Number(e.target.value) });
                    if (!enabled) props.onSetEnabled(true);
                  }}
                />
              </label>
              <div className="ui-lab-field">
                <span className="ui-lab-field-head">
                  <span>Button Radius</span>
                  <span>
                    {config.shape.buttonRadiusPx >= 999 ? "Pill" : `${config.shape.buttonRadiusPx}px`}
                  </span>
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <input
                    type="range"
                    className="ui-lab-range"
                    min={0}
                    max={28}
                    step={1}
                    value={Math.min(28, config.shape.buttonRadiusPx)}
                    onChange={(e) => {
                      props.onUpdateShape({ buttonRadiusPx: Number(e.target.value) });
                      if (!enabled) props.onSetEnabled(true);
                    }}
                  />
                  <button
                    type="button"
                    className={`ui-lab-pill-opt ${
                      config.shape.buttonRadiusPx >= 999 ? "is-active" : ""
                    }`}
                    style={{ flex: "none", minWidth: 46 }}
                    onClick={() => {
                      props.onUpdateShape({
                        buttonRadiusPx: config.shape.buttonRadiusPx >= 999 ? 10 : 999,
                      });
                      if (!enabled) props.onSetEnabled(true);
                    }}
                  >
                    Pill
                  </button>
                </div>
              </div>
              <label className="ui-lab-field">
                <span className="ui-lab-field-head">
                  <span>Input Radius</span>
                  <span>{config.shape.inputRadiusPx}px</span>
                </span>
                <input
                  type="range"
                  className="ui-lab-range"
                  min={4}
                  max={16}
                  step={1}
                  value={config.shape.inputRadiusPx}
                  onChange={(e) => {
                    props.onUpdateShape({ inputRadiusPx: Number(e.target.value) });
                    if (!enabled) props.onSetEnabled(true);
                  }}
                />
              </label>

              <div className="ui-lab-field">
                <span className="ui-lab-field-head">
                  <span>Card Style</span>
                </span>
                <div className="ui-lab-pills">
                  {CARD_STYLES.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`ui-lab-pill-opt ${
                        config.shape.cardStyle === opt.value ? "is-active" : ""
                      }`}
                      onClick={() => {
                        props.onUpdateShape({ cardStyle: opt.value });
                        if (!enabled) props.onSetEnabled(true);
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ui-lab-field">
                <span className="ui-lab-field-head">
                  <span>Shadow Strength</span>
                </span>
                <div className="ui-lab-pills">
                  {SHADOW_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`ui-lab-pill-opt ${
                        config.shape.shadowStrength === opt.value ? "is-active" : ""
                      }`}
                      onClick={() => {
                        props.onUpdateShape({ shadowStrength: opt.value });
                        if (!enabled) props.onSetEnabled(true);
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ui-lab-field">
                <span className="ui-lab-field-head">
                  <span>Header Style</span>
                </span>
                <div className="ui-lab-pills">
                  {HEADER_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`ui-lab-pill-opt ${
                        config.shape.headerStyle === opt.value ? "is-active" : ""
                      }`}
                      onClick={() => {
                        props.onUpdateShape({ headerStyle: opt.value });
                        if (!enabled) props.onSetEnabled(true);
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}

        {tab === "spacing" && (
          <>
            <section className="ui-lab-section">
              <h3 className="ui-lab-section-title">Density Preset</h3>
              <div className="ui-lab-pills">
                {DENSITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`ui-lab-pill-opt ${
                      config.spacing.density === opt.value ? "is-active" : ""
                    }`}
                    onClick={() => {
                      props.onApplyDensity(opt.value);
                      if (!enabled) props.onSetEnabled(true);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="ui-lab-section">
              <h3 className="ui-lab-section-title">Layout Sliders</h3>
              {(
                [
                  ["sectionGapPx", "Section Gap", 16, 48, 2],
                  ["gridGapPx", "Grid Gap", 10, 32, 2],
                  ["cardPaddingPx", "Card Padding", 12, 32, 2],
                  ["containerMaxPx", "Max Container Width", 1120, 1600, 20],
                  ["headerHeightPx", "Header Height", 60, 92, 2],
                ] as const
              ).map(([key, label, min, max, step]) => (
                <label key={key} className="ui-lab-field">
                  <span className="ui-lab-field-head">
                    <span>{label}</span>
                    <span>{config.spacing[key]}px</span>
                  </span>
                  <input
                    type="range"
                    className="ui-lab-range"
                    min={min}
                    max={max}
                    step={step}
                    value={config.spacing[key]}
                    onChange={(e) => {
                      props.onUpdateSpacing({ [key]: Number(e.target.value) });
                      if (!enabled) props.onSetEnabled(true);
                    }}
                  />
                </label>
              ))}
            </section>

            <section className="ui-lab-section">
              <h3 className="ui-lab-section-title">Export & Import</h3>
              <div className="ui-lab-btn-row">
                <button
                  type="button"
                  className="ui-lab-btn is-primary"
                  onClick={() => copyText(exportUiLabCss(config), "CSS Tokens")}
                >
                  <Copy size={12} />
                  <span>Copy CSS</span>
                </button>
                <button
                  type="button"
                  className="ui-lab-btn"
                  onClick={() => copyText(JSON.stringify(config, null, 2), "JSON")}
                >
                  <Copy size={12} />
                  <span>Copy JSON</span>
                </button>
              </div>
              <div className="ui-lab-btn-row">
                <button
                  type="button"
                  className="ui-lab-btn"
                  onClick={() => {
                    setImportOpen((v) => !v);
                    setImportError(null);
                  }}
                >
                  <Upload size={12} />
                  <span>Import JSON</span>
                </button>
                <button type="button" className="ui-lab-btn" onClick={props.onResetToPreset}>
                  <RotateCcw size={12} />
                  <span>Reset Preset</span>
                </button>
              </div>

              {importOpen && (
                <div className="ui-lab-section">
                  <textarea
                    className="ui-lab-textarea"
                    placeholder="Paste UI Lab JSON config here..."
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                  />
                  {importError && <span className="ui-lab-error">{importError}</span>}
                  <button
                    type="button"
                    className="ui-lab-btn is-primary"
                    onClick={() => {
                      const parsed = parseUiLabJson(importText);
                      if (!parsed) {
                        setImportError("Invalid UI Lab JSON configuration.");
                        return;
                      }
                      setImportError(null);
                      props.onImportConfig(parsed);
                      setImportOpen(false);
                      setImportText("");
                      showNotice("JSON imported");
                    }}
                  >
                    Apply JSON
                  </button>
                </div>
              )}

              {copiedNotice && <span className="ui-lab-status">{copiedNotice}</span>}
            </section>
          </>
        )}
      </div>

      <footer className="ui-lab-footer">
        <span>Alt+Shift+U: Panel</span>
        <span>Alt+Shift+O: Toggle</span>
      </footer>
    </aside>
  );
}
