"use client";

import React, { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, LayoutList } from "lucide-react";
import { ManagerAvailabilityMonth } from "./ManagerAvailabilityMonth";
import { shiftAddisDate, toAddisDateKey, todayInAddis } from "./manager-dates";
import type {
  ActiveSlotBlock,
  BookingItem,
  CalendarClaimItem,
  Hall,
  MonthAvailabilityDay,
  TimelineSlot,
} from "./types";
import { CalendarAllHallsSheet } from "./calendar/CalendarAllHallsSheet";
import { CalendarBookingsList } from "./calendar/CalendarBookingsList";
import { CalendarDayInspector } from "./calendar/CalendarDayInspector";
import { formatMonthHeading, shiftMonth, type SheetRange } from "./calendar/calendar-helpers";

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

  const selectedDayHolds = useMemo(() => {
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

  return (
    <div className="mgr-cal-stack">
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
            <div>
              {viewMode === "sheet" ? (
                <CalendarAllHallsSheet
                  halls={halls}
                  activeHall={activeHall}
                  visibleSheetDays={visibleSheetDays}
                  sheetRange={sheetRange}
                  monthAvailabilityLoading={monthAvailabilityLoading}
                  todayKey={todayKey}
                  scheduleDate={scheduleDate}
                  onSelectDate={selectScheduleDate}
                  onSelectHallAndDate={(hall, date) => {
                    setSelectedHall(hall);
                    selectScheduleDate(date);
                  }}
                />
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

            <CalendarDayInspector
              halls={halls}
              activeHall={activeHall}
              setSelectedHall={setSelectedHall}
              scheduleDate={scheduleDate}
              todayKey={todayKey}
              canEdit={canEdit}
              blockSubmitting={blockSubmitting}
              selectedDateBookings={selectedDateBookings}
              selectedDayHolds={selectedDayHolds}
              otherUpcomingHolds={otherUpcomingHolds}
              onJumpToday={handleJumpToday}
              onQuickHold={onQuickHold}
              onReleaseBlock={onReleaseBlock}
            />
          </div>
        )}
      </div>

      <CalendarBookingsList
        halls={halls}
        bookings={bookings}
        bookingsLoading={bookingsLoading}
        todayKey={todayKey}
        canEdit={canEdit}
        onRefreshBookings={onRefreshBookings}
        onConfirmBooking={onConfirmBooking}
        onCancelBooking={onCancelBooking}
      />
    </div>
  );
}
