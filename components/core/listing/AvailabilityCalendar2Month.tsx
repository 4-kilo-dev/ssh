"use client";

import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatDate, formatMonthYear } from "@/lib/format";
import { t, type Locale } from "@/lib/i18n";
import { dateKey, monthKey } from "./listing-helpers";

interface AvailabilityCalendar2MonthProps {
  availabilityMonth: string;
  currentMonthKey: string;
  todayKey: string;
  loading: boolean;
  locale: Locale;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onShiftMonth: (offset: number) => void;
  getDayStatus: (date: string) => { kind: "open" | "partial" | "held" | "unknown" };
  showClearButton?: boolean;
  children?: React.ReactNode;
}

export function AvailabilityCalendar2Month({
  availabilityMonth,
  currentMonthKey,
  todayKey,
  loading,
  locale,
  selectedDate,
  onSelectDate,
  onShiftMonth,
  getDayStatus,
  showClearButton = false,
  children,
}: AvailabilityCalendar2MonthProps) {
  const firstMonthStart = new Date(`${availabilityMonth}T12:00:00`);
  const secondMonthStart = new Date(
    firstMonthStart.getFullYear(),
    firstMonthStart.getMonth() + 1,
    1,
    12
  );

  const renderMonth = (monthStart: Date, showPrev: boolean, showNext: boolean) => {
    const daysInMonth = new Date(
      monthStart.getFullYear(),
      monthStart.getMonth() + 1,
      0
    ).getDate();
    const lead = monthStart.getDay();

    return (
      <div className="vd-cal-month" key={monthKey(monthStart)}>
        <div className="vd-cal-month-bar">
          {showPrev ? (
            <button
              type="button"
              className="vd-cal-step"
              onClick={() => onShiftMonth(-1)}
              disabled={availabilityMonth <= currentMonthKey}
              aria-label="Previous month"
            >
              <ChevronLeft size={16} />
            </button>
          ) : (
            <span style={{ width: 32 }} />
          )}
          <div className="vd-cal-month-title">
            <strong>{formatMonthYear(monthStart, locale)}</strong>
            <small>
              {new Intl.DateTimeFormat("am-ET-u-ca-ethiopic", {
                month: "long",
                year: "numeric",
              }).format(monthStart)}
            </small>
          </div>
          {showNext ? (
            <button
              type="button"
              className="vd-cal-step"
              onClick={() => onShiftMonth(1)}
              disabled={loading}
              aria-label="Next month"
            >
              <ChevronRight size={16} />
            </button>
          ) : (
            <span style={{ width: 32 }} />
          )}
        </div>

        <div className="vd-cal-weekdays" aria-hidden="true">
          {Array.from({ length: 7 }, (_, i) =>
            new Intl.DateTimeFormat(locale === "am" ? "am-ET" : "en-US", {
              weekday: "narrow",
            }).format(new Date(2024, 0, 7 + i))
          ).map((wd, idx) => (
            <span key={`${wd}-${idx}`}>{wd}</span>
          ))}
        </div>

        <div className="vd-cal-grid" aria-busy={loading}>
          {Array.from({ length: lead }, (_, idx) => (
            <span key={`blank-${idx}`} />
          ))}
          {Array.from({ length: daysInMonth }, (_, i) => {
            const day = i + 1;
            const date = dateKey(
              new Date(monthStart.getFullYear(), monthStart.getMonth(), day, 12)
            );
            const status = getDayStatus(date);
            const past = date < todayKey;
            const unavailable = status.kind === "held" || status.kind === "unknown";
            return (
              <button
                key={date}
                type="button"
                className={`vd-cal-day is-${status.kind} ${selectedDate === date ? "is-selected" : ""}`}
                disabled={unavailable || past}
                aria-label={`${formatDate(date, locale)} — ${
                  status.kind === "held"
                    ? t("reserved", locale)
                    : status.kind === "partial"
                      ? "Partly booked"
                      : status.kind === "open"
                        ? t("dateOpen", locale)
                        : "Loading"
                }`}
                aria-pressed={selectedDate === date}
                onClick={() => onSelectDate(date)}
              >
                {day}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="vd-cal-months">
        {renderMonth(firstMonthStart, true, false)}
        {renderMonth(secondMonthStart, false, true)}
      </div>

      {children}

      <div className="vd-cal-footer">
        <span style={{ display: "inline-flex", alignItems: "center", gap: "12px" }}>
          <span className="legend-dot open" /> Open
          <span className="legend-dot partial" /> Partial
          <span className="legend-dot held" /> Booked
        </span>
        {showClearButton && selectedDate && (
          <button
            type="button"
            className="vd-text-btn"
            onClick={() => onSelectDate("")}
          >
            Clear date
          </button>
        )}
      </div>
    </>
  );
}
