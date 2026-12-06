"use client";

import React from "react";
import { Calendar, Clock, DoorOpen, Plus, Trash2, Unlock } from "lucide-react";
import { ManagerAvailabilityMonth } from "./ManagerAvailabilityMonth";
import type { ActiveSlotBlock, Hall, MonthAvailabilityDay, TimelineSlot } from "./types";

interface ManagerHallsTabProps {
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
  onReleaseBlock: (blockId: string) => void;
  onDeleteHall: (hallId: string, name: string) => void;
  hallName: string;
  setHallName: (val: string) => void;
  hallCapacity: string;
  setHallCapacity: (val: string) => void;
  hallSetting: string;
  setHallSetting: (val: string) => void;
  hallPricePerDay: string;
  setHallPricePerDay: (val: string) => void;
  hallMorningPrice: string;
  setHallMorningPrice: (val: string) => void;
  hallEveningPrice: string;
  setHallEveningPrice: (val: string) => void;
  hallNotes: string;
  setHallNotes: (val: string) => void;
  hallCreating: boolean;
  onCreateHall: (e: React.FormEvent) => void;
}

export function ManagerHallsTab(props: ManagerHallsTabProps) {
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
    onDeleteHall,
    hallName,
    setHallName,
    hallCapacity,
    setHallCapacity,
    hallSetting,
    setHallSetting,
    hallPricePerDay,
    setHallPricePerDay,
    hallMorningPrice,
    setHallMorningPrice,
    hallEveningPrice,
    setHallEveningPrice,
    hallNotes,
    setHallNotes,
    hallCreating,
    onCreateHall,
  } = props;

  return (
    <div className="card manager-halls-panel" style={{ padding: "24px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "18px", display: "flex", alignItems: "center", gap: "8px" }}>
            <DoorOpen size={20} style={{ color: "var(--teal)" }} />
            Bookable Halls ({halls.length})
          </h3>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            The hall is the core bookable unit. Each hall can be independently scheduled.
          </p>
        </div>
      </div>

      {halls.length === 0 ? (
        <div
          style={{
            textAlign: "center",
            padding: "32px 16px",
            background: "var(--paper)",
            borderRadius: "10px",
            border: "1px dashed var(--line)",
            marginBottom: "24px",
          }}
        >
          <DoorOpen size={28} style={{ color: "var(--muted)", margin: "0 auto 8px" }} />
          <p style={{ margin: 0, fontWeight: 600 }}>No halls added yet</p>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            Add your first hall below to make this venue discoverable and bookable.
          </p>
        </div>
      ) : (
        <div className="manager-cards-grid manager-halls-grid" style={{ marginBottom: "24px" }}>
          {halls.map((hall) => (
            <div
              key={hall.id}
              className="manager-hall-card"
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "12px",
                padding: "16px 18px",
                background: "var(--paper)",
                borderRadius: "10px",
                border: selectedHall?.id === hall.id ? "2px solid var(--teal)" : "1px solid var(--line)",
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
                  <strong style={{ fontSize: "15px" }}>{hall.name}</strong>
                  <span
                    style={{
                      fontSize: "11px",
                      fontWeight: 700,
                      padding: "2px 7px",
                      borderRadius: "4px",
                      background: "#e8f0ec",
                      color: "var(--teal)",
                      textTransform: "capitalize",
                    }}
                  >
                    {hall.setting}
                  </span>
                </div>
                <div style={{ fontSize: "13px", color: "var(--muted)", marginTop: "6px" }}>
                  Capacity: <strong>{hall.capacity} guests</strong>
                  {hall.pricePerDayEtb ? ` • Day: ETB ${hall.pricePerDayEtb.toLocaleString()}` : ""}
                  {hall.morningPriceEtb ? ` • Morning: ETB ${hall.morningPriceEtb.toLocaleString()}` : ""}
                  {hall.eveningPriceEtb ? ` • Evening: ETB ${hall.eveningPriceEtb.toLocaleString()}` : ""}
                  {hall.notes && <div>{hall.notes}</div>}
                </div>
              </div>

              <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setSelectedHall(selectedHall?.id === hall.id ? null : hall)}
                  className={`btn ${selectedHall?.id === hall.id ? "btn-primary" : "btn-secondary"}`}
                  style={{ padding: "6px 12px", fontSize: "12px" }}
                >
                  <Calendar size={13} aria-hidden="true" />
                  {selectedHall?.id === hall.id ? "Close Schedule" : "Schedule & Blocks"}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteHall(hall.id, hall.name)}
                  className="btn btn-secondary"
                  style={{ color: "#a32a2a", borderColor: "#f0c2c2", padding: "6px 10px", fontSize: "12px" }}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedHall && (
        <div
          style={{
            padding: "20px",
            background: "var(--paper)",
            borderRadius: "10px",
            border: "2px solid var(--teal)",
            marginBottom: "24px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "10px" }}>
            <div>
              <h4 style={{ margin: 0, fontSize: "16px", display: "flex", alignItems: "center", gap: "8px" }}>
                <Clock size={18} style={{ color: "var(--teal)" }} />
                Schedule &amp; Blocks for {selectedHall.name}
              </h4>
              <p style={{ margin: "4px 0 0", fontSize: "12px", color: "var(--muted)" }}>
                View booked slots and maintain availability blocks for this hall.
              </p>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <label htmlFor="sched-date" style={{ fontSize: "12px", fontWeight: 600 }}>Date:</label>
              <input
                id="sched-date"
                type="date"
                className="field"
                style={{ padding: "4px 8px", fontSize: "13px" }}
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
              />
            </div>
          </div>

          <ManagerAvailabilityMonth
            halls={halls}
            selectedHall={selectedHall}
            selectedDate={scheduleDate}
            setSelectedDate={setScheduleDate}
            monthCursor={monthCursor}
            setMonthCursor={setMonthCursor}
            days={monthAvailability}
            loading={monthAvailabilityLoading}
          />

          <div style={{ marginBottom: "18px", marginTop: "18px" }}>
            <label className="label" style={{ marginBottom: "8px" }}>Hourly Derived Availability</label>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))", gap: "8px" }}>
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

          {activeBlocks.length > 0 && (
            <div style={{ marginBottom: "18px" }}>
              <label className="label" style={{ marginBottom: "6px" }}>Active Blocks on this Hall</label>
              <div style={{ display: "grid", gap: "8px" }}>
                {activeBlocks.map((b) => (
                  <div
                    key={b.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "8px 12px",
                      background: "var(--surface)",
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

          <form onSubmit={onCreateBlock} style={{ background: "var(--surface)", padding: "14px", borderRadius: "8px", border: "1px solid var(--line)" }}>
            <h5 style={{ margin: "0 0 10px", fontSize: "13px", fontWeight: 700 }}>
              Lock Slot / Place Off-Platform Block (Tests Double-Booking Invariant)
            </h5>
            <div className="form-grid-3col" style={{ alignItems: "end" }}>
              <div>
                <label className="label" htmlFor="block-start" style={{ fontSize: "11px" }}>Start Hour</label>
                <select id="block-start" className="field" value={blockStartHour} onChange={(e) => setBlockStartHour(e.target.value)}>
                  {Array.from({ length: 14 }, (_, i) => i + 8).map((h) => {
                    const val = `${String(h).padStart(2, "0")}:00`;
                    return <option key={val} value={val}>{val}</option>;
                  })}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="block-end" style={{ fontSize: "11px" }}>End Hour</label>
                <select id="block-end" className="field" value={blockEndHour} onChange={(e) => setBlockEndHour(e.target.value)}>
                  {Array.from({ length: 14 }, (_, i) => i + 9).map((h) => {
                    const val = `${String(h).padStart(2, "0")}:00`;
                    return <option key={val} value={val}>{val}</option>;
                  })}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="block-reason" style={{ fontSize: "11px" }}>Reason</label>
                <input
                  id="block-reason"
                  className="field"
                  value={blockReason}
                  onChange={(e) => setBlockReason(e.target.value)}
                  placeholder="e.g. Phone booking, private event"
                />
              </div>
              <div className="form-grid-full" style={{ display: "flex", justifyContent: "flex-end" }}>
                <button type="submit" className="btn btn-primary" disabled={blockSubmitting} style={{ padding: "8px 16px", fontSize: "12px" }}>
                  {blockSubmitting ? "Locking..." : "Lock Slot"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Add Hall Inline Form */}
      <form
        className="manager-hall-form"
        onSubmit={onCreateHall}
        style={{
          padding: "20px",
          background: "var(--paper)",
          borderRadius: "10px",
          border: "1px solid var(--line)",
        }}
      >
        <h4 style={{ margin: "0 0 14px", fontSize: "15px", display: "flex", alignItems: "center", gap: "6px" }}>
          <Plus size={16} style={{ color: "var(--teal)" }} />
          Add a New Hall
        </h4>

        <div className="form-grid-3col">
          <div>
            <label className="label" htmlFor="hall-name">
              Hall Name <span aria-hidden="true">*</span>
            </label>
            <input
              id="hall-name"
              className="field"
              required
              value={hallName}
              onChange={(e) => setHallName(e.target.value)}
              placeholder="e.g. Grand Ballroom"
            />
          </div>

          <div>
            <label className="label" htmlFor="hall-capacity">
              Capacity <span aria-hidden="true">*</span>
            </label>
            <input
              id="hall-capacity"
              className="field"
              type="number"
              min={1}
              required
              value={hallCapacity}
              onChange={(e) => setHallCapacity(e.target.value)}
            />
          </div>

          <div>
            <label className="label" htmlFor="hall-setting">
              Setting <span aria-hidden="true">*</span>
            </label>
            <select
              id="hall-setting"
              className="field"
              value={hallSetting}
              onChange={(e) => setHallSetting(e.target.value)}
            >
              <option value="indoor">Indoor</option>
              <option value="covered-outdoor">Covered outdoor</option>
              <option value="uncovered-outdoor">Uncovered outdoor</option>
            </select>
          </div>

          <div>
            <label className="label" htmlFor="hall-price-day">Full-Day Rate (ETB)</label>
            <input
              id="hall-price-day"
              className="field"
              type="number"
              min={0}
              value={hallPricePerDay}
              onChange={(e) => setHallPricePerDay(e.target.value)}
              placeholder="e.g. 120000"
            />
          </div>

          <div>
            <label className="label" htmlFor="hall-price-morning">Morning Slot Rate (Optional ETB)</label>
            <input
              id="hall-price-morning"
              className="field"
              type="number"
              min={0}
              value={hallMorningPrice}
              onChange={(e) => setHallMorningPrice(e.target.value)}
              placeholder="e.g. 55000"
            />
          </div>

          <div>
            <label className="label" htmlFor="hall-price-evening">Evening Slot Rate (Optional ETB)</label>
            <input
              id="hall-price-evening"
              className="field"
              type="number"
              min={0}
              value={hallEveningPrice}
              onChange={(e) => setHallEveningPrice(e.target.value)}
              placeholder="e.g. 75000"
            />
          </div>

          <div className="form-grid-full">
            <label className="label" htmlFor="hall-notes">Optional Hall Notes</label>
            <input
              id="hall-notes"
              className="field"
              value={hallNotes}
              onChange={(e) => setHallNotes(e.target.value)}
              placeholder="e.g. Includes projector, separate VIP entrance"
            />
          </div>
        </div>

        <div style={{ marginTop: "16px", display: "flex", justifyContent: "flex-end" }}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={hallCreating || !hallName || Number(hallCapacity) <= 0}
          >
            <Plus size={15} aria-hidden="true" />
            {hallCreating ? "Adding Hall..." : "Add Hall"}
          </button>
        </div>
      </form>
    </div>
  );
}
