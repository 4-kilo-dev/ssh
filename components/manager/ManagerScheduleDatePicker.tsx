"use client";

import React, { useRef } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

interface ManagerScheduleDatePickerProps {
  value: string;
  onChange: (value: string) => void;
}

function shiftDate(value: string, offset: number) {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + offset);
  return date.toISOString().slice(0, 10);
}

function formatGregorian(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatEthiopian(value: string) {
  return new Intl.DateTimeFormat("am-ET-u-ca-ethiopic", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${value}T12:00:00`));
}

export function ManagerScheduleDatePicker({ value, onChange }: ManagerScheduleDatePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const openPicker = () => {
    const input = inputRef.current;
    if (!input) return;
    if (typeof input.showPicker === "function") input.showPicker();
    else input.click();
  };

  return (
    <div className="manager-schedule-date-picker" aria-label="Schedule date controls">
      <button type="button" className="manager-date-step" onClick={() => onChange(shiftDate(value, -1))} aria-label="Previous day">
        <ChevronLeft size={16} aria-hidden="true" />
      </button>
      <button type="button" className="manager-date-display" onClick={openPicker} aria-label={`Choose schedule date, currently ${formatGregorian(value)}`}>
        <CalendarDays size={18} aria-hidden="true" />
        <span>
          <strong>{formatGregorian(value)}</strong>
          <small>{formatEthiopian(value)}</small>
        </span>
      </button>
      <button type="button" className="manager-date-step" onClick={() => onChange(shiftDate(value, 1))} aria-label="Next day">
        <ChevronRight size={16} aria-hidden="true" />
      </button>
      <input
        ref={inputRef}
        className="manager-date-native-input"
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-hidden="true"
        tabIndex={-1}
      />
    </div>
  );
}
