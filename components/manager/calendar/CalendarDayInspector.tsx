"use client";

import React, { useState } from "react";
import { Lock, Unlock } from "lucide-react";
import { formatEtbAmount } from "@/lib/format";
import { formatAddisDateShort, formatAddisTime } from "../manager-dates";
import type { ActiveSlotBlock, BookingItem, Hall } from "../types";
import {
  formatEthiopianShort,
  formatSheetDateHeading,
  HOLD_PRESETS,
  type HoldPreset,
} from "./calendar-helpers";

interface CalendarDayHoldItem {
  id: string;
  hallId: string;
  hallName: string;
  startTime: string;
  endTime: string;
  reason: string | null;
}

interface CalendarDayInspectorProps {
  halls: Hall[];
  activeHall: Hall | null;
  setSelectedHall: (hall: Hall | null) => void;
  scheduleDate: string;
  todayKey: string;
  canEdit: boolean;
  blockSubmitting: boolean;
  selectedDateBookings: BookingItem[];
  selectedDayHolds: CalendarDayHoldItem[];
  otherUpcomingHolds: ActiveSlotBlock[];
  onJumpToday: () => void;
  onQuickHold?: (params: {
    hallId: string;
    date: string;
    startHour: string;
    endHour: string;
    reason: string;
  }) => Promise<boolean>;
  onReleaseBlock: (blockId: string, hallId?: string) => void;
}

export function CalendarDayInspector({
  halls,
  activeHall,
  setSelectedHall,
  scheduleDate,
  todayKey,
  canEdit,
  blockSubmitting,
  selectedDateBookings,
  selectedDayHolds,
  otherUpcomingHolds,
  onJumpToday,
  onQuickHold,
  onReleaseBlock,
}: CalendarDayInspectorProps) {
  const [preset, setPreset] = useState<HoldPreset>("evening");
  const [customStart, setCustomStart] = useState("14:00");
  const [customEnd, setCustomEnd] = useState("18:00");
  const [holdNote, setHoldNote] = useState("");
  const [showAllHolds, setShowAllHolds] = useState(false);

  const handleHoldSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeHall || !onQuickHold) return;
    const chosenPreset = HOLD_PRESETS.find((p) => p.key === preset);
    const startHour = chosenPreset ? chosenPreset.start : customStart;
    const endHour = chosenPreset ? chosenPreset.end : customEnd;
    const ok = await onQuickHold({
      hallId: activeHall.id,
      date: scheduleDate,
      startHour,
      endHour,
      reason: holdNote.trim() || "Walk-in / phone hold",
    });
    if (ok) setHoldNote("");
  };

  return (
    <aside className="card mgr-inspector" style={{ padding: "18px" }} aria-label="Selected day details">
      <div className="mgr-inspector-head">
        <div>
          <h3 className="mgr-inspector-date">{formatSheetDateHeading(scheduleDate)}</h3>
          <p className="mgr-inspector-sub">
            {formatEthiopianShort(scheduleDate)} · {scheduleDate}
          </p>
        </div>
        {scheduleDate !== todayKey && (
          <button type="button" className="mgr-panel-link" onClick={onJumpToday}>
            Today
          </button>
        )}
      </div>

      {canEdit && onQuickHold && (
        <form className="mgr-inspector-section" onSubmit={handleHoldSubmit}>
          <span className="mgr-inspector-label">
            <Lock size={11} style={{ display: "inline", marginRight: "4px", verticalAlign: "-1px" }} />
            Quick Hold (Phone / Walk-in)
          </span>

          <select
            aria-label="Hall to hold"
            className="field"
            value={activeHall?.id || ""}
            onChange={(e) => {
              const found = halls.find((h) => h.id === e.target.value) || null;
              setSelectedHall(found);
            }}
          >
            {halls.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({h.capacity} guests)
              </option>
            ))}
          </select>

          <div className="mgr-preset-grid" role="group" aria-label="Time slot preset">
            {HOLD_PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                className={`mgr-preset-btn ${preset === p.key ? "active" : ""}`}
                onClick={() => setPreset(p.key)}
              >
                <strong>{p.label}</strong>
                <span>{p.hours}</span>
              </button>
            ))}
            <button
              type="button"
              className={`mgr-preset-btn ${preset === "custom" ? "active" : ""}`}
              onClick={() => setPreset("custom")}
            >
              <strong>Custom</strong>
              <span>Pick hours</span>
            </button>
          </div>

          {preset === "custom" && (
            <div className="form-grid-2col">
              <div>
                <label className="label" htmlFor="hold-start" style={{ fontSize: "11px" }}>
                  Start
                </label>
                <select
                  id="hold-start"
                  className="field"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                >
                  {Array.from({ length: 14 }, (_, i) => i + 8).map((h) => {
                    const val = `${String(h).padStart(2, "0")}:00`;
                    return (
                      <option key={val} value={val}>
                        {val}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="hold-end" style={{ fontSize: "11px" }}>
                  End
                </label>
                <select
                  id="hold-end"
                  className="field"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                >
                  {Array.from({ length: 14 }, (_, i) => i + 9).map((h) => {
                    const val = `${String(h).padStart(2, "0")}:00`;
                    return (
                      <option key={val} value={val}>
                        {val}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>
          )}

          <input
            className="field"
            value={holdNote}
            onChange={(e) => setHoldNote(e.target.value)}
            placeholder="e.g. Abebe wedding — phone booking"
            aria-label="Client or event note"
          />

          <button
            type="submit"
            className="btn btn-primary"
            disabled={blockSubmitting || !activeHall}
            style={{ width: "100%", fontSize: "13px" }}
          >
            <Lock size={14} aria-hidden="true" />
            {blockSubmitting ? "Holding slot…" : "Hold Slot"}
          </button>
        </form>
      )}

      <div className="mgr-inspector-section">
        <span className="mgr-inspector-label">
          Bookings on this date ({selectedDateBookings.length})
        </span>
        {selectedDateBookings.length === 0 ? (
          <p style={{ margin: 0, fontSize: "12.5px", color: "var(--muted)" }}>
            No online bookings on this date.
          </p>
        ) : (
          selectedDateBookings.map((b) => {
            const hallNames = b.halls
              .map((item) => halls.find((h) => h.id === item.hallId)?.name || "Hall")
              .join(", ");
            return (
              <div key={b.id} className="mgr-hold-item" style={{ alignItems: "flex-start" }}>
                <div className="mgr-hold-item-meta">
                  <strong>{b.customer?.name || `Booking #${b.id.slice(0, 8)}`}</strong>
                  <span>
                    {hallNames} · {formatAddisTime(b.startTime)}–{formatAddisTime(b.endTime)}
                  </span>
                  <span>
                    {b.guestCount > 0 ? `${b.guestCount} guests` : "Guests TBC"}
                    {b.subtotalEtb ? ` · ${formatEtbAmount(b.subtotalEtb)}` : ""}
                  </span>
                </div>
                <span className={`mgr-pill ${b.status === "confirmed" ? "is-published" : "is-draft"}`}>
                  {b.status}
                </span>
              </div>
            );
          })
        )}
      </div>

      <div className="mgr-inspector-section">
        <span className="mgr-inspector-label">
          Manual holds on this date ({selectedDayHolds.length})
        </span>
        {selectedDayHolds.length === 0 ? (
          <p style={{ margin: 0, fontSize: "12.5px", color: "var(--muted)" }}>
            No manual holds on this date.
          </p>
        ) : (
          selectedDayHolds.map((h) => (
            <div key={h.id} className="mgr-hold-item">
              <div className="mgr-hold-item-meta">
                <strong>
                  {h.hallName} · {formatAddisTime(h.startTime)}–{formatAddisTime(h.endTime)}
                </strong>
                <span>{h.reason || "Walk-in / phone hold"}</span>
              </div>
              {canEdit && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: "4px 8px", fontSize: "11px" }}
                  onClick={() => onReleaseBlock(h.id, h.hallId)}
                >
                  <Unlock size={12} aria-hidden="true" />
                  Release
                </button>
              )}
            </div>
          ))
        )}

        {otherUpcomingHolds.length > 0 && (
          <div style={{ marginTop: "4px" }}>
            <button
              type="button"
              className="mgr-panel-link"
              onClick={() => setShowAllHolds((v) => !v)}
            >
              {showAllHolds ? "Hide" : "Show"} {otherUpcomingHolds.length} other hold
              {otherUpcomingHolds.length === 1 ? "" : "s"} on {activeHall?.name}
            </button>
            {showAllHolds && (
              <div style={{ display: "grid", gap: "6px", marginTop: "8px" }}>
                {otherUpcomingHolds.map((b) => (
                  <div key={b.id} className="mgr-hold-item">
                    <div className="mgr-hold-item-meta">
                      <strong>
                        {formatAddisDateShort(b.startTime)} · {formatAddisTime(b.startTime)}–
                        {formatAddisTime(b.endTime)}
                      </strong>
                      <span>{b.reason || "Hold"}</span>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: "4px 8px", fontSize: "11px" }}
                        onClick={() => onReleaseBlock(b.id, activeHall?.id)}
                      >
                        Release
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
