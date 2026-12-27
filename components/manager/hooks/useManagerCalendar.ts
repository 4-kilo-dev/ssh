"use client";

import React, { useEffect, useState } from "react";
import { buildAddisIso, monthRangeOf, monthStartOf, todayInAddis } from "../manager-dates";
import type {
  ActiveSlotBlock,
  BookingItem,
  Hall,
  ManagerSectionKey,
  MonthAvailabilityDay,
  TimelineSlot,
} from "../types";
import type { ManagerStatusMessage } from "../useManagerWorkspace";

interface UseManagerCalendarParams {
  venueId: string | null;
  halls: Hall[];
  activeSection: ManagerSectionKey;
  setStatusMessage: React.Dispatch<React.SetStateAction<ManagerStatusMessage>>;
  loadKpis: (venueId: string) => Promise<void>;
}

export function useManagerCalendar({
  venueId,
  halls,
  activeSection,
  setStatusMessage,
  loadKpis,
}: UseManagerCalendarParams) {
  const [todayStr] = useState(() => todayInAddis());
  const [selectedHall, setSelectedHall] = useState<Hall | null>(null);
  const [scheduleDate, setScheduleDate] = useState(todayStr);
  const [monthCursor, setMonthCursor] = useState(() => monthStartOf(todayStr));
  const [monthAvailability, setMonthAvailability] = useState<MonthAvailabilityDay[]>([]);
  const [monthAvailabilityLoading, setMonthAvailabilityLoading] = useState(false);
  const [timelineSlots, setTimelineSlots] = useState<TimelineSlot[]>([]);
  const [activeBlocks, setActiveBlocks] = useState<ActiveSlotBlock[]>([]);
  const [blockStartHour, setBlockStartHour] = useState("14:00");
  const [blockEndHour, setBlockEndHour] = useState("18:00");
  const [blockReason, setBlockReason] = useState("Off-platform wedding reception");
  const [blockSubmitting, setBlockSubmitting] = useState(false);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);

  const loadHallSchedule = async (hallId: string, date: string) => {
    if (!venueId) return;
    try {
      const [availRes, blocksRes] = await Promise.all([
        fetch(`/api/venues/${venueId}/halls/${hallId}/availability?date=${date}`),
        fetch(`/api/venues/${venueId}/halls/${hallId}/blocks`),
      ]);
      if (availRes.ok) {
        const data = await availRes.json();
        setTimelineSlots(data.timeline?.slots || []);
      }
      if (blocksRes.ok) {
        const data = await blocksRes.json();
        setActiveBlocks(data.blocks || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const loadMonthAvailability = async (month: string, targetVenueId?: string) => {
    const vid = targetVenueId || venueId;
    if (!vid) return;
    setMonthAvailabilityLoading(true);
    try {
      const { from, to } = monthRangeOf(month);
      const res = await fetch(`/api/venues/${vid}/availability?from=${from}&to=${to}`);
      if (res.ok) {
        const data = await res.json();
        setMonthAvailability(Array.isArray(data.days) ? data.days : []);
      } else {
        setMonthAvailability([]);
      }
    } catch {
      setMonthAvailability([]);
    } finally {
      setMonthAvailabilityLoading(false);
    }
  };

  const loadBookings = async (targetVenueId?: string) => {
    setBookingsLoading(true);
    try {
      const vid = targetVenueId || venueId;
      const url = vid ? `/api/bookings?venueId=${encodeURIComponent(vid)}` : "/api/bookings";
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setBookings(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setBookingsLoading(false);
    }
  };

  useEffect(() => {
    const targetHall = selectedHall || halls[0] || null;
    if (targetHall && venueId && activeSection === "calendar") {
      void loadHallSchedule(targetHall.id, scheduleDate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedHall, halls, scheduleDate, venueId, activeSection]);

  useEffect(() => {
    if (venueId && (activeSection === "calendar" || activeSection === "spaces")) {
      void loadMonthAvailability(monthCursor);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthCursor, venueId, activeSection]);

  const handleCreateBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetHall = selectedHall || halls[0] || null;
    if (!venueId || !targetHall) return;
    setBlockSubmitting(true);
    setStatusMessage(null);
    try {
      const startIso = buildAddisIso(scheduleDate, blockStartHour);
      const endIso = buildAddisIso(scheduleDate, blockEndHour);
      const res = await fetch(`/api/venues/${venueId}/halls/${targetHall.id}/blocks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ startTime: startIso, endTime: endIso, reason: blockReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to block slot");
      setStatusMessage({
        type: "success",
        text: `Slot held: ${blockStartHour}–${blockEndHour} on ${scheduleDate} (${blockReason}).`,
      });
      await Promise.all([
        loadHallSchedule(targetHall.id, scheduleDate),
        loadMonthAvailability(monthCursor, venueId),
        loadKpis(venueId),
      ]);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error creating block",
      });
    } finally {
      setBlockSubmitting(false);
    }
  };

  const handleQuickHold = async (params: {
    hallId: string;
    date: string;
    startHour: string;
    endHour: string;
    reason: string;
  }): Promise<boolean> => {
    if (!venueId) return false;
    setBlockSubmitting(true);
    setStatusMessage(null);
    try {
      const startIso = buildAddisIso(params.date, params.startHour);
      const endIso = buildAddisIso(params.date, params.endHour);
      const res = await fetch(`/api/venues/${venueId}/halls/${params.hallId}/blocks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startTime: startIso,
          endTime: endIso,
          reason: params.reason.trim() || "Walk-in / phone hold",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to hold slot");
      setStatusMessage({
        type: "success",
        text: `Slot held: ${params.startHour}–${params.endHour} on ${params.date}.`,
      });
      await Promise.all([
        loadMonthAvailability(monthCursor, venueId),
        loadHallSchedule(params.hallId, params.date),
        loadKpis(venueId),
      ]);
      return true;
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error holding slot",
      });
      return false;
    } finally {
      setBlockSubmitting(false);
    }
  };

  const handleReleaseBlock = async (blockId: string, hallIdOverride?: string) => {
    const targetHallId = hallIdOverride || selectedHall?.id || halls[0]?.id || null;
    if (!venueId || !targetHallId) return;
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venueId}/halls/${targetHallId}/blocks/${blockId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to release block");
      }
      setStatusMessage({ type: "success", text: "Hold released. This time slot is free again." });
      await Promise.all([
        loadHallSchedule(targetHallId, scheduleDate),
        loadMonthAvailability(monthCursor, venueId),
        loadKpis(venueId),
      ]);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error releasing block",
      });
    }
  };

  const handleConfirmBooking = async (bookingId: string) => {
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/bookings/${bookingId}/confirm`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to confirm booking");
      setStatusMessage({
        type: "success",
        text: `Booking #${bookingId.slice(0, 8)} confirmed.`,
      });
      const tasks: Promise<unknown>[] = [
        loadBookings(venueId || undefined),
        loadMonthAvailability(monthCursor),
      ];
      if (venueId) tasks.push(loadKpis(venueId));
      const targetHall = selectedHall || halls[0] || null;
      if (targetHall) tasks.push(loadHallSchedule(targetHall.id, scheduleDate));
      await Promise.all(tasks);
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Confirmation failed" });
    }
  };

  const handleCancelBooking = async (bookingId: string, reason?: string) => {
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/bookings/${bookingId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason?.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to cancel booking");
      setStatusMessage({
        type: "success",
        text: `Booking #${bookingId.slice(0, 8)} cancelled. Time slots are now free.`,
      });
      const tasks: Promise<unknown>[] = [
        loadBookings(venueId || undefined),
        loadMonthAvailability(monthCursor),
      ];
      if (venueId) tasks.push(loadKpis(venueId));
      const targetHall = selectedHall || halls[0] || null;
      if (targetHall) tasks.push(loadHallSchedule(targetHall.id, scheduleDate));
      await Promise.all(tasks);
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Cancellation failed" });
    }
  };

  const resetCalendarState = () => {
    setSelectedHall(null);
    setBookings([]);
  };

  return {
    selectedHall,
    setSelectedHall,
    scheduleDate,
    setScheduleDate,
    monthCursor,
    setMonthCursor,
    monthAvailability,
    monthAvailabilityLoading,
    timelineSlots,
    activeBlocks,
    blockStartHour,
    setBlockStartHour,
    blockEndHour,
    setBlockEndHour,
    blockReason,
    setBlockReason,
    blockSubmitting,
    bookings,
    bookingsLoading,
    loadHallSchedule,
    loadMonthAvailability,
    loadBookings,
    handleCreateBlock,
    handleQuickHold,
    handleReleaseBlock,
    handleConfirmBooking,
    handleCancelBooking,
    resetCalendarState,
  };
}
