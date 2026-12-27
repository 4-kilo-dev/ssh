"use client";

import React, { useState } from "react";
import { Calendar, DoorOpen, Edit3, Image as ImageIcon, Plus, Save, Trash2, X } from "lucide-react";
import { summarizeHallMonthAvailability } from "./HallPhotoManager";
import { formatEtbAmount } from "@/lib/format";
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
  onUpdateHall?: (
    hallId: string,
    payload: {
      name: string;
      capacity: number;
      setting: string;
      notes: string;
      pricePerDayEtb: number;
      morningPriceEtb: number | null;
      eveningPriceEtb: number | null;
    }
  ) => Promise<boolean>;
  onOpenHallSchedule?: (hall: Hall) => void;
  onOpenPhotos?: () => void;
  canEdit?: boolean;
  hallPhotoUploadingId: string | null;
  hallPhotoDeletingUrl: string | null;
  onUploadHallPhoto: (hallId: string, file: File) => Promise<boolean>;
  onDeleteHallPhoto: (hallId: string, photoUrl: string) => void;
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
    scheduleDate,
    monthAvailability,
    monthAvailabilityLoading,
    onDeleteHall,
    onUpdateHall,
    onOpenHallSchedule,
    onOpenPhotos,
    canEdit = true,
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

  const [showAddForm, setShowAddForm] = useState(halls.length === 0);
  const [editingHallId, setEditingHallId] = useState<string | null>(null);
  const [savingHall, setSavingHall] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [editName, setEditName] = useState("");
  const [editCapacity, setEditCapacity] = useState("200");
  const [editSetting, setEditSetting] = useState("indoor");
  const [editDayPrice, setEditDayPrice] = useState("0");
  const [editMorningPrice, setEditMorningPrice] = useState("");
  const [editEveningPrice, setEditEveningPrice] = useState("");
  const [editNotes, setEditNotes] = useState("");

  const startEdit = (hall: Hall) => {
    setEditingHallId(hall.id);
    setConfirmDeleteId(null);
    setEditName(hall.name);
    setEditCapacity(String(hall.capacity));
    setEditSetting(hall.setting);
    setEditDayPrice(String(hall.pricePerDayEtb ?? 0));
    setEditMorningPrice(hall.morningPriceEtb != null ? String(hall.morningPriceEtb) : "");
    setEditEveningPrice(hall.eveningPriceEtb != null ? String(hall.eveningPriceEtb) : "");
    setEditNotes(hall.notes || "");
  };

  const handleSaveEdit = async (e: React.FormEvent, hallId: string) => {
    e.preventDefault();
    if (!onUpdateHall) return;
    setSavingHall(true);
    const ok = await onUpdateHall(hallId, {
      name: editName.trim(),
      capacity: Number(editCapacity),
      setting: editSetting,
      notes: editNotes.trim(),
      pricePerDayEtb: Number(editDayPrice) || 0,
      morningPriceEtb: editMorningPrice ? Number(editMorningPrice) : null,
      eveningPriceEtb: editEveningPrice ? Number(editEveningPrice) : null,
    });
    setSavingHall(false);
    if (ok) setEditingHallId(null);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    onCreateHall(e);
  };

  return (
    <div className="card" style={{ padding: "22px", display: "grid", gap: "18px" }}>
      <div className="mgr-section-head">
        <div>
          <h3 style={{ margin: 0, fontSize: "18px", display: "flex", alignItems: "center", gap: "8px" }}>
            <DoorOpen size={20} style={{ color: "var(--teal)" }} aria-hidden="true" />
            Halls &amp; Pricing ({halls.length})
          </h3>
          <p style={{ margin: "3px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            Each hall can be booked and priced independently. Edit rates anytime.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            className={`btn ${showAddForm ? "btn-secondary" : "btn-primary"}`}
            style={{ fontSize: "12.5px" }}
            onClick={() => setShowAddForm((v) => !v)}
          >
            {showAddForm ? (
              <>
                <X size={14} aria-hidden="true" /> Close Form
              </>
            ) : (
              <>
                <Plus size={14} aria-hidden="true" /> Add Hall
              </>
            )}
          </button>
        )}
      </div>

      {canEdit && showAddForm && (
        <form className="mgr-space-form" onSubmit={handleAddSubmit}>
          <h4 style={{ margin: 0, fontSize: "14.5px", color: "var(--ink)" }}>Add a New Hall</h4>
          <div className="form-grid-3col">
            <div>
              <label className="label" htmlFor="hall-name">Hall Name *</label>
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
              <label className="label" htmlFor="hall-capacity">Capacity (guests) *</label>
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
              <label className="label" htmlFor="hall-setting">Setting *</label>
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
              />
            </div>
            <div>
              <label className="label" htmlFor="hall-price-morning">Morning Rate (optional)</label>
              <input
                id="hall-price-morning"
                className="field"
                type="number"
                min={0}
                value={hallMorningPrice}
                onChange={(e) => setHallMorningPrice(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="hall-price-evening">Evening Rate (optional)</label>
              <input
                id="hall-price-evening"
                className="field"
                type="number"
                min={0}
                value={hallEveningPrice}
                onChange={(e) => setHallEveningPrice(e.target.value)}
              />
            </div>
            <div className="form-grid-full">
              <label className="label" htmlFor="hall-notes">Notes (optional)</label>
              <input
                id="hall-notes"
                className="field"
                value={hallNotes}
                onChange={(e) => setHallNotes(e.target.value)}
                placeholder="Includes projector, VIP entrance, sound system..."
              />
            </div>
          </div>
          <div className="mgr-space-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={hallCreating || !hallName || Number(hallCapacity) <= 0}
            >
              <Plus size={14} aria-hidden="true" />
              {hallCreating ? "Adding…" : "Add Hall"}
            </button>
          </div>
        </form>
      )}

      {halls.length === 0 ? (
        <div
          style={{
            textAlign: "center",
            padding: "32px 16px",
            background: "var(--paper)",
            borderRadius: "10px",
            border: "1px dashed var(--line)",
            color: "var(--muted)",
          }}
        >
          <DoorOpen size={28} style={{ margin: "0 auto 8px", opacity: 0.6 }} />
          <p style={{ margin: 0, fontWeight: 600, color: "var(--ink)" }}>No halls added yet</p>
          <p style={{ margin: "4px 0 0", fontSize: "13px" }}>
            Add your first hall above so customers can discover and book it.
          </p>
        </div>
      ) : (
        <div className="manager-cards-grid">
          {halls.map((hall) => {
            const hallPhotos = Array.isArray(hall.photos) ? hall.photos : [];
            const coverPhoto = hallPhotos[0] || null;
            const summary = summarizeHallMonthAvailability(hall.id, monthAvailability, scheduleDate);
            const isEditing = editingHallId === hall.id;
            const isConfirmingDelete = confirmDeleteId === hall.id;

            return (
              <div key={hall.id} className="mgr-space-card">
                {isEditing ? (
                  <form
                    onSubmit={(e) => handleSaveEdit(e, hall.id)}
                    style={{ display: "grid", gap: "10px" }}
                  >
                    <strong style={{ fontSize: "14px", color: "var(--ink)" }}>
                      Edit {hall.name}
                    </strong>
                    <div className="form-grid-2col">
                      <div className="form-grid-full">
                        <label className="label" style={{ fontSize: "11px" }}>Hall Name</label>
                        <input
                          className="field"
                          required
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="label" style={{ fontSize: "11px" }}>Capacity</label>
                        <input
                          className="field"
                          type="number"
                          min={1}
                          required
                          value={editCapacity}
                          onChange={(e) => setEditCapacity(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="label" style={{ fontSize: "11px" }}>Setting</label>
                        <select
                          className="field"
                          value={editSetting}
                          onChange={(e) => setEditSetting(e.target.value)}
                        >
                          <option value="indoor">Indoor</option>
                          <option value="covered-outdoor">Covered outdoor</option>
                          <option value="uncovered-outdoor">Uncovered outdoor</option>
                        </select>
                      </div>
                      <div>
                        <label className="label" style={{ fontSize: "11px" }}>Full-Day (ETB)</label>
                        <input
                          className="field"
                          type="number"
                          min={0}
                          value={editDayPrice}
                          onChange={(e) => setEditDayPrice(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="label" style={{ fontSize: "11px" }}>Morning (ETB)</label>
                        <input
                          className="field"
                          type="number"
                          min={0}
                          value={editMorningPrice}
                          onChange={(e) => setEditMorningPrice(e.target.value)}
                          placeholder="Optional"
                        />
                      </div>
                      <div>
                        <label className="label" style={{ fontSize: "11px" }}>Evening (ETB)</label>
                        <input
                          className="field"
                          type="number"
                          min={0}
                          value={editEveningPrice}
                          onChange={(e) => setEditEveningPrice(e.target.value)}
                          placeholder="Optional"
                        />
                      </div>
                      <div className="form-grid-full">
                        <label className="label" style={{ fontSize: "11px" }}>Notes</label>
                        <input
                          className="field"
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="mgr-space-actions">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: "5px 10px", fontSize: "12px" }}
                        onClick={() => setEditingHallId(null)}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={savingHall || !editName.trim()}
                        style={{ padding: "5px 12px", fontSize: "12px" }}
                      >
                        <Save size={13} aria-hidden="true" />
                        {savingHall ? "Saving…" : "Save"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                      <div
                        style={{
                          width: "76px",
                          height: "58px",
                          borderRadius: "8px",
                          overflow: "hidden",
                          border: "1px solid var(--line)",
                          background: "var(--surface)",
                          flexShrink: 0,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        {coverPhoto ? (
                          <img
                            src={coverPhoto}
                            alt={`${hall.name} cover`}
                            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                          />
                        ) : (
                          <ImageIcon size={20} style={{ color: "var(--muted)" }} aria-hidden="true" />
                        )}
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                          <strong style={{ fontSize: "15px", color: "var(--ink)" }}>{hall.name}</strong>
                          <span className="mgr-pill is-teal" style={{ textTransform: "capitalize" }}>
                            {hall.setting.replace("-", " ")}
                          </span>
                        </div>
                        <div className="mgr-tabular" style={{ fontSize: "12.5px", color: "var(--muted)", marginTop: "4px" }}>
                          <strong>{hall.capacity}</strong> guests
                          {hall.pricePerDayEtb ? ` · Day ${formatEtbAmount(hall.pricePerDayEtb)}` : ""}
                          {hall.morningPriceEtb ? ` · AM ${formatEtbAmount(hall.morningPriceEtb)}` : ""}
                          {hall.eveningPriceEtb ? ` · PM ${formatEtbAmount(hall.eveningPriceEtb)}` : ""}
                        </div>
                        {hall.notes && (
                          <div style={{ fontSize: "12px", color: "var(--muted)", marginTop: "4px" }}>
                            {hall.notes}
                          </div>
                        )}
                        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "8px" }}>
                          <span className={`mgr-pill ${hallPhotos.length > 0 ? "is-published" : "is-draft"}`}>
                            {hallPhotos.length} photo{hallPhotos.length === 1 ? "" : "s"}
                          </span>
                          {!monthAvailabilityLoading && summary.totalDays > 0 && (
                            <span className="mgr-pill is-teal mgr-tabular">
                              {summary.openDays}/{summary.totalDays} days open
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {isConfirmingDelete ? (
                      <div className="mgr-inline-confirm">
                        <span style={{ flex: 1 }}>Delete <strong>{hall.name}</strong>?</span>
                        <button
                          type="button"
                          className="btn btn-secondary mgr-btn-danger"
                          style={{ padding: "4px 10px", fontSize: "11.5px" }}
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteHall(hall.id, hall.name);
                          }}
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: "4px 10px", fontSize: "11.5px" }}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="mgr-space-actions">
                        {onOpenHallSchedule && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: "5px 10px", fontSize: "12px" }}
                            onClick={() => onOpenHallSchedule(hall)}
                          >
                            <Calendar size={13} aria-hidden="true" />
                            Calendar
                          </button>
                        )}
                        {onOpenPhotos && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: "5px 10px", fontSize: "12px" }}
                            onClick={onOpenPhotos}
                          >
                            <ImageIcon size={13} aria-hidden="true" />
                            Photos
                          </button>
                        )}
                        {canEdit && onUpdateHall && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: "5px 10px", fontSize: "12px" }}
                            onClick={() => startEdit(hall)}
                          >
                            <Edit3 size={13} aria-hidden="true" />
                            Edit
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            className="btn btn-secondary mgr-btn-danger"
                            style={{ padding: "5px 9px", fontSize: "12px" }}
                            onClick={() => setConfirmDeleteId(hall.id)}
                            aria-label={`Delete ${hall.name}`}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
