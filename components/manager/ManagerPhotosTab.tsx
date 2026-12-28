"use client";

import React from "react";
import { Calendar, DoorOpen, Image as ImageIcon, Trash2, Upload, X } from "lucide-react";
import { HallPhotoManager, summarizeHallMonthAvailability } from "./HallPhotoManager";
import type { Hall, MonthAvailabilityDay, Venue } from "./types";

interface ManagerPhotosTabProps {
  venue: Venue;
  halls: Hall[];
  monthAvailability: MonthAvailabilityDay[];
  photoFile: File | null;
  setPhotoFile: (file: File | null) => void;
  photoPreview: string | null;
  setPhotoPreview: (val: string | null) => void;
  photoUploading: boolean;
  photoDeleting: string | null;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUploadPhoto: (e: React.FormEvent) => void;
  onDeletePhoto: (photoUrl: string) => void;
  hallPhotoUploadingId: string | null;
  hallPhotoDeletingUrl: string | null;
  onUploadHallPhoto: (hallId: string, file: File) => Promise<boolean>;
  onDeleteHallPhoto: (hallId: string, photoUrl: string) => void;
  onOpenHallSchedule: (hall: Hall) => void;
  canEdit?: boolean;
}

export function ManagerPhotosTab({
  venue,
  halls,
  monthAvailability,
  photoFile,
  setPhotoFile,
  photoPreview,
  setPhotoPreview,
  photoUploading,
  photoDeleting,
  fileInputRef,
  onFileChange,
  onUploadPhoto,
  onDeletePhoto,
  hallPhotoUploadingId,
  hallPhotoDeletingUrl,
  onUploadHallPhoto,
  onDeleteHallPhoto,
  onOpenHallSchedule,
  canEdit = true,
}: ManagerPhotosTabProps) {
  return (
    <div style={{ display: "grid", gap: "18px" }}>
      <div className="card" style={{ padding: "22px", display: "grid", gap: "16px" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "18px", display: "flex", alignItems: "center", gap: "8px" }}>
            <ImageIcon size={20} style={{ color: "var(--teal)" }} aria-hidden="true" />
            Venue Photos ({(venue.photos || []).length})
          </h3>
          <p style={{ margin: "3px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            The first photo is used as your venue cover across search results. Photos save automatically.
          </p>
        </div>

        {!venue.photos || venue.photos.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              padding: "28px 16px",
              background: "var(--paper)",
              borderRadius: "10px",
              border: "1px dashed var(--line)",
              color: "var(--muted)",
            }}
          >
            <ImageIcon size={26} style={{ margin: "0 auto 8px", opacity: 0.6 }} />
            <p style={{ margin: 0, fontWeight: 600, color: "var(--ink)" }}>No venue photos uploaded yet</p>
            <p style={{ margin: "4px 0 0", fontSize: "13px" }}>
              Choose an image below to upload your first photo.
            </p>
          </div>
        ) : (
          <div className="manager-photos-grid">
            {venue.photos.map((photoUrl, idx) => (
              <div
                key={`${photoUrl}-${idx}`}
                className={`mgr-photo-tile ${idx === 0 ? "is-cover" : ""}`}
              >
                <img
                  src={photoUrl}
                  alt={`${venue.name} photo ${idx + 1}`}
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />
                {idx === 0 && <span className="mgr-photo-badge">Cover Photo</span>}
                {canEdit && (
                  <button
                    type="button"
                    title="Delete photo"
                    aria-label={`Delete venue photo ${idx + 1}`}
                    onClick={() => onDeletePhoto(photoUrl)}
                    disabled={photoDeleting === photoUrl}
                    className="mgr-photo-del"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {canEdit && (
          <form onSubmit={onUploadPhoto} className="mgr-space-form">
            <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "var(--ink)" }}>
              Upload New Venue Photo
            </h4>
            <div>
              <label
                htmlFor="venue-photo-file"
                style={{ display: "block", fontSize: "12.5px", fontWeight: 600, marginBottom: "6px" }}
              >
                Choose Image File
              </label>
              <input
                id="venue-photo-file"
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={onFileChange}
                className="field"
                style={{ padding: "8px 12px", cursor: "pointer" }}
              />
              {photoPreview && (
                <div
                  style={{
                    marginTop: "10px",
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    padding: "10px",
                    background: "var(--surface)",
                    borderRadius: "8px",
                    border: "1px solid var(--line)",
                  }}
                >
                  <img
                    src={photoPreview}
                    alt="Selected preview"
                    style={{ width: "64px", height: "48px", objectFit: "cover", borderRadius: "6px" }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: "13px", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {photoFile?.name}
                    </div>
                    <div style={{ fontSize: "12px", color: "var(--muted)" }}>
                      {photoFile ? `${(photoFile.size / 1024).toFixed(1)} KB` : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoFile(null);
                      setPhotoPreview(null);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--muted)", padding: "4px" }}
                    title="Remove selection"
                    aria-label="Remove selection"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
            </div>

            <div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={photoUploading || !photoFile}
                style={{ fontSize: "13px" }}
              >
                <Upload size={14} aria-hidden="true" />
                {photoUploading ? "Uploading…" : "Upload Venue Photo"}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Per-Hall Photos */}
      <div className="card" style={{ padding: "22px", display: "grid", gap: "16px" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "18px", display: "flex", alignItems: "center", gap: "8px" }}>
            <DoorOpen size={20} style={{ color: "var(--teal)" }} aria-hidden="true" />
            Hall Photos ({halls.length})
          </h3>
          <p style={{ margin: "3px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            Upload photos for each bookable hall so clients can compare spaces easily.
          </p>
        </div>

        {halls.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              padding: "24px 16px",
              background: "var(--paper)",
              borderRadius: "10px",
              border: "1px dashed var(--line)",
              color: "var(--muted)",
            }}
          >
            Add halls inside Halls &amp; Pricing first to upload per-hall photos.
          </div>
        ) : (
          <div style={{ display: "grid", gap: "16px" }}>
            {halls.map((hall) => {
              const summary = summarizeHallMonthAvailability(hall.id, monthAvailability);
              return (
                <div key={hall.id} className="mgr-space-card">
                  <HallPhotoManager
                    hall={hall}
                    uploading={hallPhotoUploadingId === hall.id}
                    deletingUrl={hallPhotoDeletingUrl}
                    onUpload={onUploadHallPhoto}
                    onDelete={onDeleteHallPhoto}
                    canEdit={canEdit}
                    availabilityBadge={
                      summary.totalDays > 0 ? (
                        <span
                          className={`mgr-pill mgr-tabular ${summary.openDays > 0 ? "is-published" : "is-draft"}`}
                        >
                          <Calendar size={11} aria-hidden="true" />
                          {summary.openDays > 0
                            ? `${summary.openDays}/${summary.totalDays} days open`
                            : "No open days this month"}
                        </span>
                      ) : null
                    }
                    headerActions={
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: "6px 10px", fontSize: "12px" }}
                        onClick={() => onOpenHallSchedule(hall)}
                      >
                        <Calendar size={13} aria-hidden="true" />
                        Open Calendar
                      </button>
                    }
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
