"use client";

import React, { useState } from "react";
import {
  Calendar,
  Camera,
  DoorOpen,
  Edit3,
  Plus,
  Save,
  Trash2,
  Users,
  X,
} from "lucide-react";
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

  const editingHall = editingHallId ? halls.find((h) => h.id === editingHallId) || null : null;

  const startEdit = (hall: Hall) => {
    if (editingHallId === hall.id) {
      setEditingHallId(null);
      return;
    }
    setShowAddForm(false);
    setConfirmDeleteId(null);
    setEditingHallId(hall.id);
    setEditName(hall.name);
    setEditCapacity(String(hall.capacity));
    setEditSetting(hall.setting);
    setEditDayPrice(String(hall.pricePerDayEtb ?? 0));
    setEditMorningPrice(hall.morningPriceEtb != null ? String(hall.morningPriceEtb) : "");
    setEditEveningPrice(hall.eveningPriceEtb != null ? String(hall.eveningPriceEtb) : "");
    setEditNotes(hall.notes || "");
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateHall || !editingHallId) return;
    setSavingHall(true);
    const ok = await onUpdateHall(editingHallId, {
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

  return (
    <div className="mgr-list-stack">
      <div className="mgr-list-toolbar">
        <p className="mgr-list-summary">
          {halls.length} bookable space{halls.length === 1 ? "" : "s"} · Click any photo to manage
          images, or open the availability pill for Calendar.
        </p>

        {canEdit && (
          <button
            type="button"
            className={`btn ${showAddForm ? "btn-secondary" : "btn-primary"}`}
            style={{ fontSize: "12.5px" }}
            onClick={() => {
              setEditingHallId(null);
              setShowAddForm((v) => !v);
            }}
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

      {/* Spacious Full-Width Add Form */}
      {canEdit && showAddForm && (
        <form className="card mgr-space-form" onSubmit={onCreateHall}>
          <h4 style={{ margin: 0, fontSize: "15px", color: "var(--ink)" }}>Add a New Hall</h4>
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
              <label className="label" htmlFor="hall-notes">Description / Notes (optional)</label>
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

      {/* Spacious Full-Width Edit Panel */}
      {canEdit && editingHall && onUpdateHall && (
        <form className="card mgr-space-form mgr-hall-edit-panel" onSubmit={handleSaveEdit}>
          <div className="mgr-section-head">
            <h4 style={{ margin: 0, fontSize: "15px", color: "var(--ink)" }}>
              Editing {editingHall.name}
            </h4>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: "4px 8px" }}
              onClick={() => setEditingHallId(null)}
              aria-label="Close edit form"
            >
              <X size={14} />
            </button>
          </div>

          <div className="form-grid-3col">
            <div>
              <label className="label" style={{ fontSize: "11.5px" }}>Hall Name *</label>
              <input
                className="field"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </div>
            <div>
              <label className="label" style={{ fontSize: "11.5px" }}>Capacity (guests) *</label>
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
              <label className="label" style={{ fontSize: "11.5px" }}>Setting *</label>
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
              <label className="label" style={{ fontSize: "11.5px" }}>Full-Day Rate (ETB)</label>
              <input
                className="field"
                type="number"
                min={0}
                value={editDayPrice}
                onChange={(e) => setEditDayPrice(e.target.value)}
              />
            </div>
            <div>
              <label className="label" style={{ fontSize: "11.5px" }}>Morning Rate (ETB)</label>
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
              <label className="label" style={{ fontSize: "11.5px" }}>Evening Rate (ETB)</label>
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
              <label className="label" style={{ fontSize: "11.5px" }}>Description / Notes</label>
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
              onClick={() => setEditingHallId(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={savingHall || !editName.trim()}
            >
              <Save size={14} aria-hidden="true" />
              {savingHall ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </form>
      )}

      {halls.length === 0 ? (
        <div className="card mgr-empty-card">
          <DoorOpen size={28} className="mgr-empty-icon" aria-hidden="true" />
          <p style={{ margin: 0, fontWeight: 600, color: "var(--ink)" }}>No halls added yet</p>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            Add your first hall above so customers can discover and book it.
          </p>
        </div>
      ) : (
        <div className="mgr-hall-grid" data-count={halls.length}>
          {halls.map((hall) => {
            const hallPhotos = Array.isArray(hall.photos) ? hall.photos : [];
            const coverPhoto = hallPhotos[0] || null;
            const summary = summarizeHallMonthAvailability(
              hall.id,
              monthAvailability,
              scheduleDate
            );
            const isConfirmingDelete = confirmDeleteId === hall.id;

            return (
              <article key={hall.id} className="mgr-hall-card">
                <button
                  type="button"
                  className="mgr-hall-media"
                  onClick={onOpenPhotos}
                  disabled={!onOpenPhotos}
                  aria-label={`Manage photos for ${hall.name} (${hallPhotos.length})`}
                >
                  {coverPhoto ? (
                    <img src={coverPhoto} alt={`${hall.name} cover`} />
                  ) : (
                    <>
                      <Camera size={24} aria-hidden="true" />
                      <span>Add photos</span>
                    </>
                  )}
                  <span className="mgr-hall-media-overlay">
                    <span className="mgr-hall-overlay-pill">
                      {hall.setting.replace("-", " ")}
                    </span>
                    <span className="mgr-hall-overlay-pill mgr-tabular">
                      <Camera size={12} aria-hidden="true" />
                      {hallPhotos.length}
                    </span>
                  </span>
                </button>

                <div className="mgr-hall-body">
                  <div>
                    <div className="mgr-hall-head">
                      <h4>{hall.name}</h4>
                      <span className="mgr-hall-guests mgr-tabular">
                        <Users size={13} aria-hidden="true" />
                        {hall.capacity.toLocaleString()}
                      </span>
                    </div>
                    {hall.notes && (
                      <p className="mgr-hall-desc" style={{ marginTop: "6px" }}>
                        {hall.notes}
                      </p>
                    )}
                  </div>

                  <div className="mgr-hall-rates">
                    <div className="mgr-hall-rate-cell">
                      <span>Full Day</span>
                      <strong className="mgr-tabular">
                        {hall.pricePerDayEtb ? formatEtbAmount(hall.pricePerDayEtb) : "—"}
                      </strong>
                    </div>
                    <div className="mgr-hall-rate-cell">
                      <span>Morning</span>
                      <strong className="mgr-tabular">
                        {hall.morningPriceEtb ? formatEtbAmount(hall.morningPriceEtb) : "—"}
                      </strong>
                    </div>
                    <div className="mgr-hall-rate-cell">
                      <span>Evening</span>
                      <strong className="mgr-tabular">
                        {hall.eveningPriceEtb ? formatEtbAmount(hall.eveningPriceEtb) : "—"}
                      </strong>
                    </div>
                  </div>

                  {isConfirmingDelete ? (
                    <div className="mgr-inline-confirm" style={{ marginTop: "auto" }}>
                      <span style={{ flex: 1 }}>Delete hall?</span>
                      <button
                        type="button"
                        className="btn btn-secondary mgr-btn-danger"
                        style={{ padding: "4px 10px", fontSize: "12px" }}
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDeleteHall(hall.id, hall.name);
                        }}
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: "4px 10px", fontSize: "12px" }}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="mgr-hall-footer">
                      {monthAvailabilityLoading ? (
                        <span style={{ fontSize: "12px", color: "var(--muted)" }}>Updating…</span>
                      ) : summary.totalDays > 0 ? (
                        <button
                          type="button"
                          className="mgr-avail-btn mgr-tabular"
                          onClick={() => onOpenHallSchedule?.(hall)}
                        >
                          <Calendar size={12} aria-hidden="true" />
                          {summary.openDays}/{summary.totalDays} days open
                        </button>
                      ) : (
                        <span style={{ fontSize: "12px", color: "var(--muted)" }}>—</span>
                      )}

                      <div className="mgr-row-actions">
                        {canEdit ? (
                          <>
                            {onUpdateHall && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: "5px 12px", fontSize: "12px" }}
                                onClick={() => startEdit(hall)}
                              >
                                <Edit3 size={13} aria-hidden="true" />
                                Edit
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary mgr-btn-danger"
                              style={{ padding: "5px 9px", fontSize: "12px" }}
                              onClick={() => setConfirmDeleteId(hall.id)}
                              aria-label={`Delete ${hall.name}`}
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          </>
                        ) : (
                          onOpenHallSchedule && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: "5px 12px", fontSize: "12px" }}
                              onClick={() => onOpenHallSchedule(hall)}
                            >
                              <Calendar size={13} aria-hidden="true" />
                              Calendar
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
