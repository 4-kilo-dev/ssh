"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { VenueCalendarSlotProps } from "@/components/CoreFlow";
import { useDemo } from "@/lib/store";
import { t } from "@/lib/i18n";
import { formatDate, formatMonthYear, intlLocale } from "@/lib/format";

const pad = (value: number) => String(value).padStart(2, "0");
const dateKey = (year: number, month: number, day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;

function firstDayOfWeek(locale: string): number {
  try {
    const info = (new Intl.Locale(locale) as unknown as { weekInfo?: { firstDay?: number } }).weekInfo;
    const firstDay = info?.firstDay ?? 7;
    return firstDay === 7 ? 0 : firstDay;
  } catch {
    return 0;
  }
}

export function TgCalendar({ selectedDate, onSelectDate, heldDates }: VenueCalendarSlotProps) {
  const { locale } = useDemo();
  const today = new Date();
  const todayKey = today.toISOString().slice(0, 10);
  const [cursor, setCursor] = useState({ year: today.getFullYear(), month: today.getMonth() });

  const monthStart = new Date(cursor.year, cursor.month, 1);
  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const weekStart = firstDayOfWeek(intlLocale(locale));
  const lead = (new Date(cursor.year, cursor.month, 1).getDay() - weekStart + 7) % 7;


  const weekdays = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(intlLocale(locale), { weekday: "narrow" })
      .format(new Date(2024, 0, 7 + index + weekStart)));

  function shiftMonth(delta: number) {
    setCursor((current) => {
      const next = new Date(current.year, current.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  }

  return <div className="tg-calendar">
    <div className="tg-calendar-head">
      <button type="button" className="tg-icon-btn" onClick={() => shiftMonth(-1)} aria-label={t("previousMonth", locale)}>
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <strong>{formatMonthYear(monthStart, locale)}</strong>
      <button type="button" className="tg-icon-btn" onClick={() => shiftMonth(1)} aria-label={t("nextMonth", locale)}>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </div>

    <div className="tg-calendar-weekdays" aria-hidden="true">
      {weekdays.map((weekday, index) => <span key={index}>{weekday}</span>)}
    </div>

    <div className="tg-calendar-grid" role="group" aria-label={t("availability", locale)}>
      {Array.from({ length: lead }, (_, index) => <span className="tg-calendar-blank" key={`lead-${index}`} />)}
      {Array.from({ length: daysInMonth }, (_, index) => {
        const day = index + 1;
        const date = dateKey(cursor.year, cursor.month, day);
        const held = heldDates.includes(date);
        return <button
          key={date}
          type="button"
          className="tg-calendar-day"
          disabled={held || date < todayKey}
          aria-pressed={selectedDate === date}
          aria-label={`${formatDate(date, locale)}${held ? ` — ${t("reserved", locale)}` : ""}`}
          onClick={() => onSelectDate(date)}
        >{day}</button>;
      })}
    </div>

    <p className="availability-legend">
      <span className="legend-dot open" />{t("dateOpen", locale)} <span className="legend-dot held" />{t("reserved", locale)}
    </p>

  </div>;
}
