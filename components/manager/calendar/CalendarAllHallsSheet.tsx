"use client";

import React from "react";
import type { Hall, MonthAvailabilityDay } from "../types";
import {
  cellStatusInfo,
  formatEthiopianShort,
  formatSheetDateHeading,
  type SheetRange,
} from "./calendar-helpers";

interface CalendarAllHallsSheetProps {
  halls: Hall[];
  activeHall: Hall | null;
  visibleSheetDays: MonthAvailabilityDay[];
  sheetRange: SheetRange;
  monthAvailabilityLoading: boolean;
  todayKey: string;
  scheduleDate: string;
  onSelectDate: (date: string) => void;
  onSelectHallAndDate: (hall: Hall, date: string) => void;
}

export function CalendarAllHallsSheet({
  halls,
  activeHall,
  visibleSheetDays,
  sheetRange,
  monthAvailabilityLoading,
  todayKey,
  scheduleDate,
  onSelectDate,
  onSelectHallAndDate,
}: CalendarAllHallsSheetProps) {
  return (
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
                      onClick={() => onSelectDate(day.date)}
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
                    const isCellSelected = isSelectedDay && activeHall?.id === hall.id;
                    return (
                      <td key={hall.id}>
                        <button
                          type="button"
                          className={`mgr-sheet-cell ${info.cls} ${isCellSelected ? "is-selected" : ""}`}
                          onClick={() => onSelectHallAndDate(hall, day.date)}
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
  );
}
