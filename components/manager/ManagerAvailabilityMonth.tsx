"use client";

import React from "react";
import { ChevronLeft, ChevronRight, CircleCheck, CircleX } from "lucide-react";
import type { Hall, MonthAvailabilityDay } from "./types";

interface ManagerAvailabilityMonthProps {
  halls: Hall[];
  selectedHall: Hall | null;
  selectedDate: string;
  setSelectedDate: (value: string) => void;
  monthCursor: string;
  setMonthCursor: (value: string) => void;
  days: MonthAvailabilityDay[];
  loading: boolean;
}

function formatDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function monthLabel(monthCursor: string) {
  return new Date(`${monthCursor}T12:00:00`).toLocaleDateString([], { month: "long", year: "numeric" });
}

export function ManagerAvailabilityMonth({
  halls,
  selectedHall,
  selectedDate,
  setSelectedDate,
  monthCursor,
  setMonthCursor,
  days,
  loading,
}: ManagerAvailabilityMonthProps) {
  const monthStart = new Date(`${monthCursor}T12:00:00`);
  const firstWeekday = monthStart.getDay();
  const daysInMonth = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
  const dayMap = new Map(days.map((day) => [day.date, day]));

  const moveMonth = (offset: number) => {
    const next = new Date(monthStart.getFullYear(), monthStart.getMonth() + offset, 1, 12);
    setMonthCursor(formatDate(next));
  };

  return (
    <section className="manager-availability-month" aria-label="Monthly hall availability">
      <div className="manager-availability-month-header">
        <div>
          <span className="manager-availability-kicker">Availability overview</span>
          <h4>{monthLabel(monthCursor)}</h4>
          <p>{selectedHall ? `Showing ${selectedHall.name}` : halls.length ? "Select a hall to inspect availability" : "Add a hall to start scheduling"}</p>
        </div>
        <div className="manager-availability-month-actions">
          <button type="button" className="btn btn-secondary" onClick={() => moveMonth(-1)} aria-label="Previous month"><ChevronLeft size={16} /></button>
          <button type="button" className="btn btn-secondary" onClick={() => moveMonth(1)} aria-label="Next month"><ChevronRight size={16} /></button>
        </div>
      </div>

      <div className="manager-availability-legend">
        <span><i className="is-available" /> Available</span>
        <span><i className="is-partial" /> Partly booked</span>
        <span><i className="is-unavailable" /> Unavailable</span>
      </div>

      <div className="manager-month-weekdays" aria-hidden="true">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <span key={day}>{day}</span>)}
      </div>
      <div className="manager-month-grid" aria-busy={loading}>
        {Array.from({ length: firstWeekday }, (_, index) => <span key={`blank-${index}`} className="manager-month-blank" />)}
        {Array.from({ length: daysInMonth }, (_, index) => {
          const date = new Date(monthStart.getFullYear(), monthStart.getMonth(), index + 1, 12);
          const dateValue = formatDate(date);
          const day = dayMap.get(dateValue);
          const hallAvailability = day?.halls.find((hall) => hall.hallId === selectedHall?.id);
          const freeCount = hallAvailability ? Object.values(hallAvailability.free).filter(Boolean).length : 0;
          const status = !hallAvailability ? "unknown" : freeCount === 3 ? "available" : freeCount > 0 ? "partial" : "unavailable";
          const isSelected = selectedDate === dateValue;
          return (
            <button
              key={dateValue}
              type="button"
              className={`manager-month-day is-${status}${isSelected ? " is-selected" : ""}`}
              onClick={() => setSelectedDate(dateValue)}
              aria-pressed={isSelected}
              aria-label={`${date.toLocaleDateString([], { month: "long", day: "numeric" })}: ${status === "unknown" ? "availability unavailable" : `${freeCount} of 3 time periods available`}`}
            >
              <strong>{index + 1}</strong>
              <span>{status === "unknown" ? "—" : `${freeCount}/3 free`}</span>
              {status === "available" ? <CircleCheck size={14} aria-hidden="true" /> : status === "unavailable" ? <CircleX size={14} aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div>
      {loading && <p className="manager-availability-loading">Updating availability…</p>}
    </section>
  );
}
