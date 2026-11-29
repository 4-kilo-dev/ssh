"use client";

import React from "react";
import { CalendarCheck, CheckCircle2, Clock, Unlock, Users, XCircle } from "lucide-react";
import type { ActiveSlotBlock, BookingItem, Hall, TimelineSlot } from "./types";

interface ManagerCalendarTabProps {
  halls: Hall[];
  selectedHall: Hall | null;
  setSelectedHall: (hall: Hall | null) => void;
  scheduleDate: string;
  setScheduleDate: (val: string) => void;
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
  onReleaseBlock: (blockId: string) => void;
  bookings: BookingItem[];
  bookingsLoading: boolean;
  onRefreshBookings: () => void;
  onConfirmBooking: (id: string) => void;
  onCancelBooking: (id: string) => void;
  testCustomerPreset: "A" | "B";
  setTestCustomerPreset: (val: "A" | "B") => void;
  testBookingDate: string;
  setTestBookingDate: (val: string) => void;
  testBookingStart: string;
  setTestBookingStart: (val: string) => void;
  testBookingEnd: string;
  setTestBookingEnd: (val: string) => void;
  testSelectedHalls: string[];
  setTestSelectedHalls: (val: string[]) => void;
  testGuestCount: string;
  setTestGuestCount: (val: string) => void;
  testNotes: string;
  setTestNotes: (val: string) => void;
  testSubmitting: boolean;
  onCreateCustomerBooking: (e: React.FormEvent) => void;
}

export function ManagerCalendarTab(props: ManagerCalendarTabProps) {
  const {
    halls,
    selectedHall,
    setSelectedHall,
    scheduleDate,
    setScheduleDate,
    timelineSlots,
    activeBlocks,
    blockStartHour,
    setBlockStartHour,
    blockEndHour,
    setBlockEndHour,
    blockReason,
    setBlockReason,
    blockSubmitting,
    onCreateBlock,
    onReleaseBlock,
    bookings,
    bookingsLoading,
    onRefreshBookings,
    onConfirmBooking,
    onCancelBooking,
    testCustomerPreset,
    setTestCustomerPreset,
    testBookingDate,
    setTestBookingDate,
    testBookingStart,
    setTestBookingStart,
    testBookingEnd,
    setTestBookingEnd,
    testSelectedHalls,
    setTestSelectedHalls,
    testGuestCount,
    setTestGuestCount,
    testNotes,
    setTestNotes,
    testSubmitting,
    onCreateCustomerBooking,
  } = props;

  const activeHall = selectedHall || halls[0] || null;

  return (
    <div style={{ display: "grid", gap: "22px" }}>
      {/* Interactive Hall Schedule & SlotBlocks Card */}
      <div className="card" style={{ padding: "24px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "12px" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "18px", display: "flex", alignItems: "center", gap: "8px" }}>
              <Clock size={19} style={{ color: "var(--teal)" }} />
              Hall Availability Timeline &amp; Off-Platform Holds
            </h3>
            <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
              Select any hall and date to inspect hourly availability or lock slots for phone/walk-in events.
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            {halls.length > 0 && (
              <select
                aria-label="Select hall schedule"
                className="field"
                style={{ width: "auto", minWidth: "200px" }}
                value={activeHall?.id || ""}
                onChange={(e) => {
                  const found = halls.find((h) => h.id === e.target.value) || null;
                  setSelectedHall(found);
                }}
              >
                {halls.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.capacity} cap)
                  </option>
                ))}
              </select>
            )}
            <input
              type="date"
              aria-label="Schedule date"
              className="field"
              style={{ width: "auto" }}
              value={scheduleDate}
              onChange={(e) => setScheduleDate(e.target.value)}
            />
          </div>
        </div>

        {!activeHall ? (
          <div style={{ padding: "24px", textAlign: "center", background: "var(--paper)", borderRadius: "10px", border: "1px dashed var(--line)", color: "var(--muted)", fontSize: "13px" }}>
            Add a hall in the Halls &amp; Spaces tab to view schedules and place manual holds.
          </div>
        ) : (
          <div className="manager-overview-grid">
            {/* Left: Hourly Timeline */}
            <div>
              <label className="label" style={{ marginTop: 0, marginBottom: "8px" }}>
                Hourly Availability ({activeHall.name} • {scheduleDate})
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(128px, 1fr))", gap: "8px" }}>
                {timelineSlots.map((slot) => (
                  <div
                    key={slot.hour}
                    style={{
                      padding: "8px 10px",
                      borderRadius: "6px",
                      border: "1px solid",
                      borderColor: slot.status === "held" ? "#f0c2c2" : "#cce3d8",
                      background: slot.status === "held" ? "#fff5f5" : "#f0f8f4",
                      fontSize: "12px",
                    }}
                  >
                    <div style={{ fontWeight: 700, color: "var(--ink)" }}>{slot.timeLabel}</div>
                    <div style={{ marginTop: "4px", display: "flex", alignItems: "center", gap: "4px" }}>
                      <span
                        style={{
                          display: "inline-block",
                          width: "8px",
                          height: "8px",
                          borderRadius: "50%",
                          background: slot.status === "held" ? "#c53030" : "var(--teal)",
                        }}
                      />
                      <span style={{ fontWeight: 600, color: slot.status === "held" ? "#c53030" : "var(--teal)" }}>
                        {slot.status === "held" ? "HELD" : "FREE"}
                      </span>
                    </div>
                    {slot.reason && (
                      <div style={{ fontSize: "10px", color: "var(--muted)", marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {slot.reason}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Active Blocks & Manual Block Form */}
            <div style={{ display: "grid", gap: "14px" }}>
              {activeBlocks.length > 0 && (
                <div>
                  <label className="label" style={{ marginTop: 0, marginBottom: "6px" }}>
                    Active Blocks on {activeHall.name}
                  </label>
                  <div style={{ display: "grid", gap: "8px" }}>
                    {activeBlocks.map((b) => (
                      <div
                        key={b.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "8px 12px",
                          background: "var(--paper)",
                          borderRadius: "6px",
                          border: "1px solid var(--line)",
                          fontSize: "12px",
                        }}
                      >
                        <div>
                          <strong>
                            {new Date(b.startTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} -{" "}
                            {new Date(b.endTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </strong>
                          <span style={{ color: "var(--muted)", marginLeft: "8px" }}>{b.reason}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onReleaseBlock(b.id)}
                          className="btn btn-secondary"
                          style={{ padding: "4px 8px", fontSize: "11px" }}
                        >
                          <Unlock size={12} aria-hidden="true" /> Release Slot
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={onCreateBlock} style={{ background: "var(--paper)", padding: "16px", borderRadius: "8px", border: "1px solid var(--line)", display: "grid", gap: "10px" }}>
                <h5 style={{ margin: 0, fontSize: "13px", fontWeight: 700 }}>
                  Place Off-Platform Hold / Manual Block
                </h5>
                <div className="form-grid-2col">
                  <div>
                    <label className="label" htmlFor="cal-block-start" style={{ fontSize: "11px" }}>Start Hour</label>
                    <select id="cal-block-start" className="field" value={blockStartHour} onChange={(e) => setBlockStartHour(e.target.value)}>
                      {Array.from({ length: 14 }, (_, i) => i + 8).map((h) => {
                        const val = `${String(h).padStart(2, "0")}:00`;
                        return <option key={val} value={val}>{val}</option>;
                      })}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="cal-block-end" style={{ fontSize: "11px" }}>End Hour</label>
                    <select id="cal-block-end" className="field" value={blockEndHour} onChange={(e) => setBlockEndHour(e.target.value)}>
                      {Array.from({ length: 14 }, (_, i) => i + 9).map((h) => {
                        const val = `${String(h).padStart(2, "0")}:00`;
                        return <option key={val} value={val}>{val}</option>;
                      })}
                    </select>
                  </div>
                  <div className="form-grid-full">
                    <label className="label" htmlFor="cal-block-reason" style={{ fontSize: "11px" }}>Reason</label>
                    <input
                      id="cal-block-reason"
                      className="field"
                      value={blockReason}
                      onChange={(e) => setBlockReason(e.target.value)}
                      placeholder="e.g. Phone booking, private event"
                    />
                  </div>
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={blockSubmitting}
                    onClick={() => {
                      if (!selectedHall && activeHall) setSelectedHall(activeHall);
                    }}
                    style={{ padding: "8px 14px", fontSize: "12px" }}
                  >
                    {blockSubmitting ? "Locking..." : "Lock Slot"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>

      {/* Booking Lifecycle & Re-verification Card */}
      <div className="card" style={{ padding: "24px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "10px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <CalendarCheck size={20} style={{ color: "var(--teal)" }} />
            <div>
              <h3 style={{ margin: 0, fontSize: "17px" }}>Booking Requests &amp; Lifecycle ({bookings.length})</h3>
              <p style={{ margin: "2px 0 0", fontSize: "13px", color: "var(--muted)" }}>
                Re-verify availability and transition customer booking requests between Requested, Confirmed, and Cancelled.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRefreshBookings}
            className="btn btn-secondary"
            disabled={bookingsLoading}
            style={{ fontSize: "12px", padding: "6px 12px" }}
          >
            {bookingsLoading ? "Refreshing..." : "Refresh Bookings"}
          </button>
        </div>

        {bookings.length === 0 ? (
          <div
            style={{
              padding: "30px",
              textAlign: "center",
              background: "var(--paper)",
              borderRadius: "8px",
              border: "1px dashed var(--line)",
              color: "var(--muted)",
              fontSize: "13px",
            }}
          >
            <CalendarCheck size={28} style={{ margin: "0 auto 8px", opacity: 0.5 }} />
            <p style={{ margin: 0 }}>No booking requests yet for this venue.</p>
            <p style={{ margin: "4px 0 0", fontSize: "12px" }}>
              Use the customer booking simulator below to submit a multi-hall reservation request.
            </p>
          </div>
        ) : (
          <div className="manager-cards-grid">
            {bookings.map((b) => {
              const bHalls = b.halls.map((bh) => {
                const found = halls.find((h) => h.id === bh.hallId);
                return found ? found.name : bh.hallId.slice(0, 8);
              });
              const isRequested = b.status === "requested";
              const isConfirmed = b.status === "confirmed";
              const isCancelled = b.status === "cancelled";

              return (
                <div
                  key={b.id}
                  style={{
                    padding: "16px",
                    borderRadius: "10px",
                    border: "1px solid var(--line)",
                    background: "var(--paper)",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: "12px",
                  }}
                >
                  <div style={{ display: "grid", gap: "10px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span style={{ fontSize: "12px", fontWeight: 700 }}>Booking #{b.id.slice(0, 8)}</span>
                        <span style={{ fontSize: "12px", color: "var(--muted)" }}>
                          • {new Date(b.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      {isRequested && (
                        <span className="pill" style={{ background: "var(--warning-bg)", color: "var(--warning)", border: "1px solid var(--warning)", fontWeight: 700, fontSize: "11px" }}>
                          Requested
                        </span>
                      )}
                      {isConfirmed && (
                        <span className="pill" style={{ background: "var(--success-bg)", color: "var(--success)", border: "1px solid var(--success)", fontWeight: 700, fontSize: "11px" }}>
                          Confirmed
                        </span>
                      )}
                      {isCancelled && (
                        <span className="pill" style={{ background: "var(--surface)", color: "var(--muted)", border: "1px solid var(--line)", fontSize: "11px" }}>
                          Cancelled
                        </span>
                      )}
                    </div>

                    <div style={{ display: "grid", gap: "8px", fontSize: "13px" }}>
                      <div>
                        <span style={{ color: "var(--muted)", fontSize: "11px", display: "block" }}>Date &amp; Time</span>
                        <strong>
                          {new Date(b.startTime).toLocaleDateString()} •{" "}
                          {new Date(b.startTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} -{" "}
                          {new Date(b.endTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </strong>
                      </div>

                      <div>
                        <span style={{ color: "var(--muted)", fontSize: "11px", display: "block" }}>Halls Booked</span>
                        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", marginTop: "2px" }}>
                          {bHalls.map((hName, idx) => (
                            <span
                              key={idx}
                              style={{
                                background: "var(--teal-soft)",
                                color: "var(--teal-dark)",
                                padding: "2px 8px",
                                borderRadius: "4px",
                                fontSize: "11px",
                                fontWeight: 600,
                              }}
                            >
                              {hName}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span style={{ color: "var(--muted)", fontSize: "11px", display: "block" }}>Guest Count &amp; Pricing</span>
                        <span>{b.guestCount > 0 ? `${b.guestCount} guests` : "Not specified"}</span>
                        {b.packageName && (
                          <span style={{ color: "var(--teal-dark)", fontWeight: 600, marginLeft: "6px" }}>
                            • {b.packageName}
                          </span>
                        )}
                        {(b.subtotalEtb ?? 0) > 0 && (
                          <div style={{ fontSize: "12px", fontWeight: 700, marginTop: "2px" }}>
                            Total: ETB {Number(b.subtotalEtb).toLocaleString()} (Deposit: ETB {Number(b.depositRequiredEtb ?? 0).toLocaleString()})
                          </div>
                        )}
                        {b.notes && <div style={{ color: "var(--muted)", fontSize: "12px", marginTop: "2px" }}>{b.notes}</div>}
                      </div>
                    </div>

                    {isCancelled && b.cancellationReason && (
                      <div style={{ fontSize: "12px", color: "var(--danger)", background: "var(--danger-bg)", padding: "6px 10px", borderRadius: "4px" }}>
                        Cancellation Reason: {b.cancellationReason}
                      </div>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", flexWrap: "wrap" }}>
                    {isRequested && (
                      <>
                        <button
                          type="button"
                          onClick={() => onConfirmBooking(b.id)}
                          className="btn btn-primary"
                          style={{ padding: "6px 12px", fontSize: "12px" }}
                        >
                          <CheckCircle2 size={13} aria-hidden="true" />
                          Re-verify &amp; Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => onCancelBooking(b.id)}
                          className="btn btn-outline"
                          style={{ padding: "6px 12px", fontSize: "12px", color: "var(--danger)" }}
                        >
                          <XCircle size={13} aria-hidden="true" />
                          Decline Request
                        </button>
                      </>
                    )}
                    {isConfirmed && (
                      <button
                        type="button"
                        onClick={() => onCancelBooking(b.id)}
                        className="btn btn-outline"
                        style={{ padding: "6px 12px", fontSize: "12px", color: "var(--danger)" }}
                      >
                        <XCircle size={13} aria-hidden="true" />
                        Cancel Booking
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Customer Booking Request Simulator */}
      <div className="card" style={{ padding: "24px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px" }}>
          <Users size={20} style={{ color: "var(--teal)" }} />
          <div>
            <h3 style={{ margin: 0, fontSize: "17px" }}>Test booking request</h3>
            <p style={{ margin: "2px 0 0", fontSize: "13px", color: "var(--muted)" }}>
              Submit a multi-space booking request as a customer to verify reservation and confirmation flows.
            </p>
          </div>
        </div>

        <form
          onSubmit={onCreateCustomerBooking}
          style={{
            background: "var(--paper)",
            padding: "20px",
            borderRadius: "8px",
            border: "1px solid var(--line)",
          }}
        >
          <div className="form-grid-2col">
            <div>
              <label className="label" htmlFor="cust-preset">Acting Customer</label>
              <select
                id="cust-preset"
                className="field"
                value={testCustomerPreset}
                onChange={(e) => setTestCustomerPreset(e.target.value as "A" | "B")}
              >
                <option value="A">Customer Dawit (+251915112233)</option>
                <option value="B">Customer Sara (+251915999902)</option>
              </select>
            </div>

            <div>
              <label className="label" htmlFor="cust-date">Date</label>
              <input
                id="cust-date"
                className="field"
                type="date"
                value={testBookingDate}
                onChange={(e) => setTestBookingDate(e.target.value)}
              />
            </div>

            <div>
              <label className="label" htmlFor="cust-start">Start Time</label>
              <select
                id="cust-start"
                className="field"
                value={testBookingStart}
                onChange={(e) => setTestBookingStart(e.target.value)}
              >
                {Array.from({ length: 14 }, (_, i) => i + 8).map((h) => {
                  const val = `${String(h).padStart(2, "0")}:00`;
                  return <option key={val} value={val}>{val}</option>;
                })}
              </select>
            </div>

            <div>
              <label className="label" htmlFor="cust-end">End Time</label>
              <select
                id="cust-end"
                className="field"
                value={testBookingEnd}
                onChange={(e) => setTestBookingEnd(e.target.value)}
              >
                {Array.from({ length: 14 }, (_, i) => i + 9).map((h) => {
                  const val = `${String(h).padStart(2, "0")}:00`;
                  return <option key={val} value={val}>{val}</option>;
                })}
              </select>
            </div>
          </div>

          <div style={{ marginTop: "14px" }}>
            <label className="label" style={{ marginBottom: "6px" }}>
              Select Halls to Book Atomically ({testSelectedHalls.length} selected)
            </label>
            {halls.length === 0 ? (
              <p style={{ fontSize: "12px", color: "var(--muted)", margin: 0 }}>
                No halls defined yet. Please add at least one hall first.
              </p>
            ) : (
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                {halls.map((h) => {
                  const isChecked = testSelectedHalls.includes(h.id);
                  return (
                    <label
                      key={h.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        padding: "8px 12px",
                        background: isChecked ? "var(--teal-soft)" : "var(--surface)",
                        border: `1px solid ${isChecked ? "var(--teal)" : "var(--line)"}`,
                        borderRadius: "6px",
                        cursor: "pointer",
                        fontSize: "13px",
                        fontWeight: isChecked ? 600 : 400,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setTestSelectedHalls([...testSelectedHalls, h.id]);
                          } else {
                            setTestSelectedHalls(testSelectedHalls.filter((id) => id !== h.id));
                          }
                        }}
                      />
                      <span>{h.name}</span>
                      <span style={{ color: "var(--muted)", fontSize: "11px" }}>
                        ({h.capacity} cap, {h.setting})
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="form-grid-2col" style={{ marginTop: "14px" }}>
            <div>
              <label className="label" htmlFor="cust-guests">Guest Count</label>
              <input
                id="cust-guests"
                className="field"
                type="number"
                min={1}
                value={testGuestCount}
                onChange={(e) => setTestGuestCount(e.target.value)}
              />
            </div>

            <div>
              <label className="label" htmlFor="cust-notes">Customer Notes</label>
              <input
                id="cust-notes"
                className="field"
                value={testNotes}
                onChange={(e) => setTestNotes(e.target.value)}
                placeholder="e.g. Wedding banquet with catering"
              />
            </div>
          </div>

          <div style={{ marginTop: "18px", display: "flex", justifyContent: "flex-end" }}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={testSubmitting || testSelectedHalls.length === 0}
              style={{ padding: "8px 16px" }}
            >
              <CalendarCheck size={15} aria-hidden="true" />
              {testSubmitting ? "Submitting Booking..." : "Submit Booking Request as Customer"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
