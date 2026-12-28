"use client";

import React, { useMemo, useState } from "react";
import { CalendarCheck, CheckCircle2, Search, XCircle } from "lucide-react";
import { formatEtbAmount } from "@/lib/format";
import { formatAddisDateShort, formatAddisTime, toAddisDateKey } from "../manager-dates";
import type { BookingItem, Hall } from "../types";
import type { BookingFilter } from "./calendar-helpers";

interface CalendarBookingsListProps {
  halls: Hall[];
  bookings: BookingItem[];
  bookingsLoading: boolean;
  todayKey: string;
  canEdit: boolean;
  onRefreshBookings: () => void;
  onConfirmBooking: (id: string) => void;
  onCancelBooking: (id: string, reason?: string) => void;
}

export function CalendarBookingsList({
  halls,
  bookings,
  bookingsLoading,
  todayKey,
  canEdit,
  onRefreshBookings,
  onConfirmBooking,
  onCancelBooking,
}: CalendarBookingsListProps) {
  const [bookingFilter, setBookingFilter] = useState<BookingFilter>("upcoming");
  const [bookingSearch, setBookingSearch] = useState("");
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");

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
                      isConfirmed
                        ? b.paymentIssueFlag === "balance_payment_rejected" || b.holdStage === "confirmed_unpaid"
                          ? "is-draft"
                          : "is-published"
                        : isRequested
                          ? "is-draft"
                          : "is-teal"
                    }`}
                  >
                    {isConfirmed
                      ? b.holdStage === "confirmed_unpaid"
                        ? "Confirmed · Deposit pending"
                        : "Confirmed"
                      : isRequested
                        ? "Requested"
                        : b.cancelledLate
                          ? "Late cancellation"
                          : "Cancelled"}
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

                {b.paymentIssueFlag === "balance_payment_rejected" && (
                  <div
                    style={{
                      fontSize: "12px",
                      color: "var(--danger)",
                      background: "var(--danger-bg)",
                      padding: "6px 10px",
                      borderRadius: "6px",
                    }}
                  >
                    Balance payment rejected — action needed for reconciliation.
                  </div>
                )}

                {isCancelled && (b.cancellationReason || b.cancelledLate) && (
                  <div
                    style={{
                      fontSize: "12px",
                      color: "var(--danger)",
                      background: "var(--danger-bg)",
                      padding: "6px 10px",
                      borderRadius: "6px",
                    }}
                  >
                    {b.cancelledLate ? "Late cancellation" : ""}
                    {b.cancelledLate && (b.depositRetainedEtb ?? 0) > 0
                      ? ` · Deposit retained: ${formatEtbAmount(b.depositRetainedEtb ?? 0)}`
                      : ""}
                    {b.cancelledLate && b.cancellationReason ? " · " : ""}
                    {b.cancellationReason ? `Reason: ${b.cancellationReason}` : ""}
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
  );
}
