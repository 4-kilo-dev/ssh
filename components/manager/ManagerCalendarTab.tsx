"use client";

import React, { useMemo, useState } from "react";
import {
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LayoutList,
  Lock,
  Search,
  Unlock,
  XCircle,
} from "lucide-react";
import { ManagerAvailabilityMonth } from "./ManagerAvailabilityMonth";
import {
  formatAddisDateShort,
  formatAddisTime,
  shiftAddisDate,
  toAddisDateKey,
  todayInAddis,
} from "./manager-dates";
import { formatEtbAmount } from "@/lib/format";
import type {
  ActiveSlotBlock,
  BookingItem,
  CalendarClaimItem,
  Hall,
  MonthAvailabilityDay,
  TimelineSlot,
} from "./types";

interface ManagerCalendarTabProps {
  halls: Hall[];
  selectedHall: Hall | null;
  setSelectedHall: (hall: Hall | null) => void;
  scheduleDate: string;
  setScheduleDate: (val: string) => void;
  monthCursor: string;
  setMonthCursor: (val: string) => void;
  monthAvailability: MonthAvailabilityDay[];
  monthAvailabilityLoading: boolean;
  timelineSlots: TimelineSlot[];
  activeBlocks: ActiveSlotBlock[];
  blockStartHour: string;
  setBlockStartHour: (val: string) => void;
  blockEndHour: string;
  setBlockEndHour: (val: string) => void;
  blockReason: string;
  setBlockReason: (val: string) => void;
  blockSubmitting: boolean;
  onCreateBlock: (e: React.FormEvent) => void;
  onQuickHold?: (params: {
    hallId: string;
    date: string;
    startHour: string;
    endHour: string;
    reason: string;
  }) => Promise<boolean>;
  onReleaseBlock: (blockId: string, hallId?: string) => void;
  bookings: BookingItem[];
  bookingsLoading: boolean;
  onRefreshBookings: () => void;
  onConfirmBooking: (id: string) => void;
  onCancelBooking: (id: string, reason?: string) => void;
  canEdit?: boolean;
}

type HoldPreset = "morning" | "evening" | "fullDay" | "custom";
type BookingFilter = "pending" | "upcoming" | "past" | "cancelled" | "all";
type SheetRange = "14d" | "month" | "busy";

const HOLD_PRESETS: ReadonlyArray<{
  key: Exclude<HoldPreset, "custom">;
  label: string;
  hours: string;
  start: string;
  end: string;
}> = [
  { key: "morning", label: "Morning", hours: "08:00 – 14:00", start: "08:00", end: "14:00" },
  { key: "evening", label: "Evening", hours: "15:00 – 22:00", start: "15:00", end: "22:00" },
  { key: "fullDay", label: "Full Day", hours: "08:00 – 22:00", start: "08:00", end: "22:00" },
];

function formatEthiopianShort(dateStr: string): string {
  const date = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("am-ET-u-ca-ethiopic", {
    day: "numeric",
    month: "short",
  }).format(date);
}

function formatMonthHeading(monthCursor: string): { gregorian: string; ethiopian: string } {
  const date = new Date(`${monthCursor}T12:00:00Z`);
  return {
    gregorian: date.toLocaleDateString([], { month: "long", year: "numeric", timeZone: "UTC" }),
    ethiopian: new Intl.DateTimeFormat("am-ET-u-ca-ethiopic", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(date),
  };
}

function formatSheetDateHeading(dateStr: string): string {
  const date = new Date(`${dateStr}T12:00:00Z`);
  return date.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function shiftMonth(monthCursor: string, offset: number): string {
  const [y, m] = monthCursor.slice(0, 7).split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1 + offset, 1));
  return next.toISOString().slice(0, 10);
}

function cellStatusInfo(free?: { morning: boolean; evening: boolean; fullDay: boolean }) {
  if (!free) return { cls: "is-unknown", label: "—" };
  if (free.fullDay) return { cls: "is-open", label: "Open" };
  if (free.morning && !free.evening) return { cls: "is-partial", label: "AM free" };
  if (!free.morning && free.evening) return { cls: "is-partial", label: "PM free" };
  if (!free.morning && !free.evening) return { cls: "is-booked", label: "Booked" };
  return { cls: "is-partial", label: "Partial" };
}

export function ManagerCalendarTab(props: ManagerCalendarTabProps) {
  const {
    halls,
    selectedHall,
    setSelectedHall,
    scheduleDate,
    setScheduleDate,
    monthCursor,
    setMonthCursor,
    monthAvailability,
    monthAvailabilityLoading,
    activeBlocks,
    blockSubmitting,
    onQuickHold,
    onReleaseBlock,
    bookings,
    bookingsLoading,
    onRefreshBookings,
    onConfirmBooking,
    onCancelBooking,
    canEdit = true,
  } = props;

  const todayKey = todayInAddis();
  const [viewMode, setViewMode] = useState<"sheet" | "month">("sheet");
  const [sheetRange, setSheetRange] = useState<SheetRange>("14d");

  // Quick hold local state
  const [preset, setPreset] = useState<HoldPreset>("evening");
  const [customStart, setCustomStart] = useState("14:00");
  const [customEnd, setCustomEnd] = useState("18:00");
  const [holdNote, setHoldNote] = useState("");
  const [showAllHolds, setShowAllHolds] = useState(false);

  // Bookings filter & inline cancel state
  const [bookingFilter, setBookingFilter] = useState<BookingFilter>("upcoming");
  const [bookingSearch, setBookingSearch] = useState("");
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const activeHall = selectedHall || halls[0] || null;
  const monthLabel = formatMonthHeading(monthCursor);

  const selectScheduleDate = (value: string) => {
    setScheduleDate(value);
    const nextMonth = `${value.slice(0, 7)}-01`;
    if (nextMonth !== monthCursor) setMonthCursor(nextMonth);
  };

  const handleJumpToday = () => {
    selectScheduleDate(todayKey);
  };

  const visibleSheetDays = useMemo(() => {
    if (sheetRange === "month") return monthAvailability;
    if (sheetRange === "busy") {
      return monthAvailability.filter(
        (day) =>
          (day.claims && day.claims.length > 0) ||
          day.halls.some((h) => !h.free.morning || !h.free.evening)
      );
    }
    const todayIdx = monthAvailability.findIndex((d) => d.date >= todayKey);
    const startIdx = todayIdx >= 0 ? todayIdx : 0;
    return monthAvailability.slice(startIdx, startIdx + 14);
  }, [monthAvailability, sheetRange, todayKey]);

  const selectedDayEntry = useMemo(
    () => monthAvailability.find((d) => d.date === scheduleDate) || null,
    [monthAvailability, scheduleDate]
  );

  const selectedDateBookings = useMemo(
    () =>
      bookings.filter(
        (b) => b.status !== "cancelled" && toAddisDateKey(b.startTime) === scheduleDate
      ),
    [bookings, scheduleDate]
  );

  // Manual holds on selectedDate (prefer monthAvailability claims across all halls; fallback to activeBlocks)
  const selectedDayHolds: Array<{
    id: string;
    hallId: string;
    hallName: string;
    startTime: string;
    endTime: string;
    reason: string | null;
  }> = useMemo(() => {
    if (selectedDayEntry?.claims) {
      return selectedDayEntry.claims
        .filter((c: CalendarClaimItem) => c.type === "block")
        .map((c) => ({
          id: c.id,
          hallId: c.hallId,
          hallName: halls.find((h) => h.id === c.hallId)?.name || "Hall",
          startTime: c.startTime,
          endTime: c.endTime,
          reason: c.reason,
        }));
    }
    return activeBlocks
      .filter((b) => toAddisDateKey(b.startTime) === scheduleDate)
      .map((b) => ({
        id: b.id,
        hallId: activeHall?.id || "",
        hallName: activeHall?.name || "Hall",
        startTime: b.startTime,
        endTime: b.endTime,
        reason: b.reason,
      }));
  }, [selectedDayEntry, activeBlocks, scheduleDate, halls, activeHall]);

  const otherUpcomingHolds = useMemo(
    () =>
      activeBlocks.filter(
        (b) =>
          toAddisDateKey(b.startTime) !== scheduleDate &&
          toAddisDateKey(b.startTime) >= shiftAddisDate(todayKey, -1)
      ),
    [activeBlocks, scheduleDate, todayKey]
  );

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
    if (ok) {
      setHoldNote("");
    }
  };

  // Bookings filtering & counts
  const bookingCounts = useMemo(() => {
    const counts = { pending: 0, upcoming: 0, past: 0, cancelled: 0, all: bookings.length };
    for (const b of bookings) {
      const dateKey = toAddisDateKey(b.startTime);
      if (b.status === "cancelled") {
        counts.cancelled += 1;
      } else if (b.status === "requested") {
        counts.pending += 1;
        if (dateKey >= todayKey) counts.upcoming += 1;
        else counts.past += 1;
      } else if (dateKey >= todayKey) {
        counts.upcoming += 1;
      } else {
        counts.past += 1;
      }
    }
    return counts;
  }, [bookings, todayKey]);

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    return bookings.filter((b) => {
      const dateKey = toAddisDateKey(b.startTime);
      const matchesFilter =
        bookingFilter === "all"
          ? true
          : bookingFilter === "cancelled"
            ? b.status === "cancelled"
            : bookingFilter === "pending"
              ? b.status === "requested"
              : bookingFilter === "upcoming"
                ? b.status !== "cancelled" && dateKey >= todayKey
                : b.status !== "cancelled" && dateKey < todayKey;
      if (!matchesFilter) return false;
      if (!q) return true;
      const hallNames = b.halls
        .map((bh) => halls.find((h) => h.id === bh.hallId)?.name || "")
        .join(" ");
      const haystack = [
        b.customer?.name || "",
        b.customer?.phone || "",
        b.packageName || "",
        hallNames,
        dateKey,
        b.id,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [bookings, bookingFilter, bookingSearch, halls, todayKey]);

  const submitCancel = (bookingId: string) => {
    onCancelBooking(bookingId, cancelReason.trim() || undefined);
    setCancellingId(null);
    setCancelReason("");
  };

  return (
    <div className="mgr-cal-stack">
      {/* Calendar Header & Toolbar */}
      <div className="card" style={{ padding: "18px 20px", display: "grid", gap: "14px" }}>
        <div className="mgr-cal-toolbar">
          <div className="mgr-cal-toolbar-group">
            <div className="mgr-seg" role="tablist" aria-label="Calendar view mode">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "sheet"}
                className={`mgr-seg-btn ${viewMode === "sheet" ? "active" : ""}`}
                onClick={() => setViewMode("sheet")}
              >
                <LayoutList size={14} aria-hidden="true" />
                All-Halls Sheet
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "month"}
                className={`mgr-seg-btn ${viewMode === "month" ? "active" : ""}`}
                onClick={() => setViewMode("month")}
              >
                <CalendarDays size={14} aria-hidden="true" />
                Month Calendar
              </button>
            </div>

            {viewMode === "sheet" && (
              <div className="mgr-filter-pills" role="group" aria-label="Date range filter">
                {(
                  [
                    ["14d", "14 Days"],
                    ["month", "Full Month"],
                    ["busy", "Busy Only"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`mgr-filter-pill ${sheetRange === key ? "active" : ""}`}
                    onClick={() => setSheetRange(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mgr-cal-toolbar-group">
            <button
              type="button"
              className="btn btn-secondary"
              style={{ fontSize: "12px", padding: "6px 12px" }}
              onClick={handleJumpToday}
            >
              Today
            </button>
            <div className="mgr-month-nav">
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: "6px 8px" }}
                aria-label="Previous month"
                onClick={() => setMonthCursor(shiftMonth(monthCursor, -1))}
              >
                <ChevronLeft size={15} />
              </button>
              <div className="mgr-month-label">
                <strong>{monthLabel.gregorian}</strong>
                <small>{monthLabel.ethiopian}</small>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: "6px 8px" }}
                aria-label="Next month"
                onClick={() => setMonthCursor(shiftMonth(monthCursor, 1))}
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        </div>

        {halls.length === 0 ? (
          <div className="mgr-hall-empty">
            <span>Add a hall inside Venue &amp; Spaces to start tracking dates and placing holds.</span>
          </div>
        ) : (
          <div className="mgr-cal-layout">
            {/* Left: All-Halls Sheet OR Month Calendar */}
            <div>
              {viewMode === "sheet" ? (
                <div className="mgr-sheet-wrap" aria-busy={monthAvailabilityLoading}>
                  {visibleSheetDays.length === 0 ? (
                    <div style={{ padding: "28px", textAlign: "center", fontSize: "13px", color: "var(--muted)" }}>
                      {sheetRange === "busy"
                        ? "No booked or held dates in this month."
                        : "Loading availability…"}
                    </div>
                  ) : (
                    <table className="mgr-sheet-table">
                      <thead>
                        <tr>
                          <th className="mgr-sheet-date-col">
                            Date
                            <small>Gregorian · Ethiopian</small>
                          </th>
                          {halls.map((hall) => (
                            <th key={hall.id}>
                              {hall.name}
                              <small>{hall.capacity} guests</small>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {visibleSheetDays.map((day) => {
                          const isToday = day.date === todayKey;
                          const isSelectedDay = day.date === scheduleDate;
                          return (
                            <tr
                              key={day.date}
                              className={`mgr-sheet-row ${isToday ? "is-today" : ""} ${isSelectedDay ? "is-selected" : ""}`}
                            >
                              <td className="mgr-sheet-date-col">
                                <button
                                  type="button"
                                  className="mgr-sheet-date-btn"
                                  onClick={() => selectScheduleDate(day.date)}
                                >
                                  <strong>
                                    {formatSheetDateHeading(day.date)}
                                    {isToday && <span className="mgr-today-dot">Today</span>}
                                  </strong>
                                  <small>{formatEthiopianShort(day.date)}</small>
                                </button>
                              </td>
                              {halls.map((hall) => {
                                const hallEntry = day.halls.find((h) => h.hallId === hall.id);
                                const info = cellStatusInfo(hallEntry?.free);
                                const isCellSelected =
                                  isSelectedDay && activeHall?.id === hall.id;
                                return (
                                  <td key={hall.id}>
                                    <button
                                      type="button"
                                      className={`mgr-sheet-cell ${info.cls} ${isCellSelected ? "is-selected" : ""}`}
                                      onClick={() => {
                                        setSelectedHall(hall);
                                        selectScheduleDate(day.date);
                                      }}
                                      aria-label={`${hall.name} on ${day.date}: ${info.label}`}
                                    >
                                      {info.label}
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              ) : (
                <div style={{ display: "grid", gap: "12px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <label htmlFor="cal-month-hall" style={{ fontSize: "12px", fontWeight: 600, color: "var(--muted)" }}>
                      Hall:
                    </label>
                    <select
                      id="cal-month-hall"
                      className="field"
                      style={{ width: "auto", minWidth: "220px" }}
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
                  </div>
                  <ManagerAvailabilityMonth
                    halls={halls}
                    selectedHall={activeHall}
                    selectedDate={scheduleDate}
                    setSelectedDate={selectScheduleDate}
                    monthCursor={monthCursor}
                    setMonthCursor={setMonthCursor}
                    days={monthAvailability}
                    loading={monthAvailabilityLoading}
                  />
                </div>
              )}
            </div>

            {/* Right: Sticky Day Inspector & 1-Tap Quick Hold */}
            <aside className="card mgr-inspector" style={{ padding: "18px" }} aria-label="Selected day details">
              <div className="mgr-inspector-head">
                <div>
                  <h3 className="mgr-inspector-date">{formatSheetDateHeading(scheduleDate)}</h3>
                  <p className="mgr-inspector-sub">
                    {formatEthiopianShort(scheduleDate)} · {scheduleDate}
                  </p>
                </div>
                {scheduleDate !== todayKey && (
                  <button
                    type="button"
                    className="mgr-panel-link"
                    onClick={handleJumpToday}
                  >
                    Today
                  </button>
                )}
              </div>

              {/* Quick Hold Form */}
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

              {/* Bookings on selected day */}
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
                        <span
                          className={`mgr-pill ${b.status === "confirmed" ? "is-published" : "is-draft"}`}
                        >
                          {b.status}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Holds on selected day */}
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
          </div>
        )}
      </div>

      {/* Bookings List */}
      <section className="card" style={{ padding: "20px", display: "grid", gap: "14px" }} aria-label="Bookings list">
        <div className="mgr-bookings-bar">
          <div>
            <h3 style={{ margin: 0, fontSize: "17px", display: "flex", alignItems: "center", gap: "8px" }}>
              <CalendarCheck size={19} style={{ color: "var(--teal)" }} aria-hidden="true" />
              Bookings ({bookings.length})
            </h3>
            <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--muted)" }}>
              Confirm requests or cancel bookings to free up time slots immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshBookings}
            className="btn btn-secondary"
            disabled={bookingsLoading}
            style={{ fontSize: "12px", padding: "6px 12px" }}
          >
            {bookingsLoading ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        <div className="mgr-bookings-bar">
          <div className="mgr-filter-pills" role="tablist" aria-label="Filter bookings">
            {(
              [
                ["pending", "Pending"],
                ["upcoming", "Upcoming"],
                ["past", "Past"],
                ["cancelled", "Cancelled"],
                ["all", "All"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={bookingFilter === key}
                className={`mgr-filter-pill ${bookingFilter === key ? "active" : ""}`}
                onClick={() => setBookingFilter(key)}
              >
                {label} <span className="mgr-tabular">({bookingCounts[key]})</span>
              </button>
            ))}
          </div>

          <div className="mgr-search-input">
            <Search size={14} aria-hidden="true" />
            <input
              className="field"
              value={bookingSearch}
              onChange={(e) => setBookingSearch(e.target.value)}
              placeholder="Search client, phone, hall…"
              aria-label="Search bookings"
            />
          </div>
        </div>

        {filteredBookings.length === 0 ? (
          <div
            style={{
              padding: "24px",
              textAlign: "center",
              background: "var(--paper)",
              borderRadius: "10px",
              border: "1px dashed var(--line)",
              color: "var(--muted)",
              fontSize: "13px",
            }}
          >
            {bookings.length === 0
              ? "No booking requests yet for this venue."
              : "No bookings match this filter."}
          </div>
        ) : (
          <div className="mgr-bookings-list">
            {filteredBookings.map((b) => {
              const bHalls = b.halls
                .map((bh) => halls.find((h) => h.id === bh.hallId)?.name || bh.hallId.slice(0, 8))
                .join(", ");
              const isRequested = b.status === "requested";
              const isConfirmed = b.status === "confirmed";
              const isCancelled = b.status === "cancelled";
              const isCancelling = cancellingId === b.id;

              return (
                <article key={b.id} className="mgr-booking-row">
                  <div className="mgr-booking-row-top">
                    <div>
                      <strong style={{ fontSize: "14px", color: "var(--ink)" }}>
                        {b.customer?.name || `Customer ${b.customerId.slice(0, 8)}`}
                      </strong>
                      <div style={{ fontSize: "12px", color: "var(--muted)", marginTop: "2px" }}>
                        #{b.id.slice(0, 8)}
                        {b.customer?.phone ? ` · ${b.customer.phone}` : ""}
                      </div>
                    </div>
                    <span
                      className={`mgr-pill ${
                        isConfirmed ? "is-published" : isRequested ? "is-draft" : "is-teal"
                      }`}
                    >
                      {isConfirmed ? "Confirmed" : isRequested ? "Requested" : "Cancelled"}
                    </span>
                  </div>

                  <div className="mgr-booking-meta">
                    <div>
                      <span>Date &amp; Time</span>
                      <strong>
                        {formatAddisDateShort(b.startTime)} · {formatAddisTime(b.startTime)}–
                        {formatAddisTime(b.endTime)}
                      </strong>
                    </div>
                    <div>
                      <span>Hall(s)</span>
                      <strong>{bHalls || "—"}</strong>
                    </div>
                    <div>
                      <span>Guests</span>
                      <strong className="mgr-tabular">
                        {b.guestCount > 0 ? b.guestCount.toLocaleString() : "—"}
                      </strong>
                    </div>
                    <div>
                      <span>Package / Total</span>
                      <strong className="mgr-tabular">
                        {b.packageName ? `${b.packageName} · ` : ""}
                        {(b.subtotalEtb ?? 0) > 0 ? formatEtbAmount(b.subtotalEtb) : "Custom"}
                      </strong>
                    </div>
                  </div>

                  {b.notes && (
                    <div style={{ fontSize: "12px", color: "var(--muted)" }}>
                      Note: {b.notes}
                    </div>
                  )}

                  {isCancelled && b.cancellationReason && (
                    <div
                      style={{
                        fontSize: "12px",
                        color: "var(--danger)",
                        background: "var(--danger-bg)",
                        padding: "6px 10px",
                        borderRadius: "6px",
                      }}
                    >
                      Reason: {b.cancellationReason}
                    </div>
                  )}

                  {canEdit && (isRequested || isConfirmed) && (
                    isCancelling ? (
                      <div className="mgr-inline-confirm">
                        <input
                          className="field"
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Optional reason for cancelling…"
                          aria-label="Cancellation reason"
                        />
                        <button
                          type="button"
                          className="btn btn-secondary mgr-btn-danger"
                          style={{ padding: "6px 12px", fontSize: "12px" }}
                          onClick={() => submitCancel(b.id)}
                        >
                          Confirm Cancel
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: "6px 12px", fontSize: "12px" }}
                          onClick={() => {
                            setCancellingId(null);
                            setCancelReason("");
                          }}
                        >
                          Keep Booking
                        </button>
                      </div>
                    ) : (
                      <div className="mgr-booking-actions">
                        {isRequested && (
                          <button
                            type="button"
                            onClick={() => onConfirmBooking(b.id)}
                            className="btn btn-primary"
                            style={{ padding: "6px 12px", fontSize: "12px" }}
                          >
                            <CheckCircle2 size={13} aria-hidden="true" />
                            Confirm Booking
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setCancellingId(b.id);
                            setCancelReason("");
                          }}
                          className="btn btn-outline mgr-btn-danger"
                          style={{ padding: "6px 12px", fontSize: "12px" }}
                        >
                          <XCircle size={13} aria-hidden="true" />
                          {isRequested ? "Decline" : "Cancel"}
                        </button>
                      </div>
                    )
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
