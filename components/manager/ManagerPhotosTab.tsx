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
}: ManagerPhotosTabProps) {
  return (
    <div style={{ display: "grid", gap: "22px" }}>
      <div className="card" style={{ padding: "24px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "18px", display: "flex", alignItems: "center", gap: "8px" }}>
            <ImageIcon size={20} style={{ color: "var(--teal)" }} />
            Venue Photos ({(venue.photos || []).length})
          </h3>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            Upload showcase photos for your venue. Photos are stored securely on S3 object storage.
          </p>
        </div>
      </div>

      {!venue.photos || venue.photos.length === 0 ? (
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
          <ImageIcon size={28} style={{ color: "var(--muted)", margin: "0 auto 8px" }} />
          <p style={{ margin: 0, fontWeight: 600 }}>No venue photos uploaded yet</p>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            Choose an image file below to upload your first venue photo.
          </p>
        </div>
      ) : (
        <div className="manager-photos-grid" style={{ marginBottom: "24px" }}>
          {venue.photos.map((photoUrl, idx) => (
            <div
              key={`${photoUrl}-${idx}`}
              style={{
                position: "relative",
                borderRadius: "10px",
                overflow: "hidden",
                border: idx === 0 ? "2px solid var(--teal)" : "1px solid var(--line)",
                background: "var(--paper)",
                aspectRatio: "4 / 3",
                boxShadow: "0 2px 6px rgba(0,0,0,0.06)",
              }}
            >
              <img
                src={photoUrl}
                alt={`${venue.name} photo ${idx + 1}`}
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
              {idx === 0 && (
                <span
                  style={{
                    position: "absolute",
                    top: "8px",
                    left: "8px",
                    background: "rgba(13, 148, 136, 0.9)",
                    color: "#fff",
                    fontSize: "11px",
                    fontWeight: 700,
                    padding: "2px 6px",
                    borderRadius: "4px",
                    backdropFilter: "blur(4px)",
                  }}
                >
                  Cover Photo
                </span>
              )}
              <button
                type="button"
                title="Delete photo"
                onClick={() => onDeletePhoto(photoUrl)}
                disabled={photoDeleting === photoUrl}
                style={{
                  position: "absolute",
                  top: "8px",
                  right: "8px",
                  background: "rgba(0, 0, 0, 0.65)",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  padding: "6px",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      <form
        onSubmit={onUploadPhoto}
        style={{
          padding: "16px",
          background: "var(--paper)",
          borderRadius: "10px",
          border: "1px solid var(--line)",
          display: "grid",
          gap: "16px",
        }}
      >
        <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 700 }}>Upload New Image</h4>

        <div>
          <label
            htmlFor="venue-photo-file"
            style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "6px" }}
          >
            Choose Image File (all image types supported)
          </label>
          <input
            id="venue-photo-file"
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={onFileChange}
            className="field"
            style={{ padding: "8px 12px", cursor: "pointer", background: "var(--bg)" }}
          />
          {photoPreview && (
            <div
              style={{
                marginTop: "12px",
                display: "flex",
                alignItems: "center",
                gap: "12px",
                padding: "10px",
                background: "var(--bg)",
                borderRadius: "8px",
                border: "1px solid var(--line)",
              }}
            >
              <img
                src={photoPreview}
                alt="Selected image"
                style={{ width: "64px", height: "48px", objectFit: "cover", borderRadius: "6px" }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: "13px", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {photoFile?.name}
                </div>
                <div style={{ fontSize: "12px", color: "var(--muted)" }}>
                  {photoFile ? `${(photoFile.size / 1024).toFixed(1)} KB` : ""} • {photoFile?.type || "image"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPhotoFile(null);
                  setPhotoPreview(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                style={{
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  color: "var(--muted)",
                  padding: "4px",
                }}
                title="Remove selection"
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
            <Upload size={14} />
            {photoUploading ? "Uploading to S3..." : "Upload Image to Venue"}
          </button>
        </div>
      </form>
      </div>

      {/* Per-Hall Photos & Monthly Availability */}
      <div className="card" style={{ padding: "24px" }}>
        <div style={{ marginBottom: "18px" }}>
          <h3 style={{ margin: 0, fontSize: "18px", display: "flex", alignItems: "center", gap: "8px" }}>
            <DoorOpen size={20} style={{ color: "var(--teal)" }} />
            Hall Photos &amp; Availability ({halls.length})
          </h3>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            Each hall is its own bookable space with dedicated showcase photos and live availability.
          </p>
        </div>

        {halls.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              padding: "28px 16px",
              background: "var(--paper)",
              borderRadius: "10px",
              border: "1px dashed var(--line)",
            }}
          >
            <DoorOpen size={26} style={{ color: "var(--muted)", margin: "0 auto 8px" }} />
            <p style={{ margin: 0, fontWeight: 600 }}>No halls added yet</p>
            <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
              Add your halls in the Halls &amp; Spaces tab first to upload per-hall photos.
            </p>
          </div>
        ) : (
          <div style={{ display: "grid", gap: "18px" }}>
            {halls.map((hall) => {
              const summary = summarizeHallMonthAvailability(hall.id, monthAvailability);
              return (
                <div
                  key={hall.id}
                  style={{
                    padding: "18px",
                    background: "var(--paper)",
                    borderRadius: "10px",
                    border: "1px solid var(--line)",
                  }}
                >
                  <HallPhotoManager
                    hall={hall}
                    uploading={hallPhotoUploadingId === hall.id}
                    deletingUrl={hallPhotoDeletingUrl}
                    onUpload={onUploadHallPhoto}
                    onDelete={onDeleteHallPhoto}
                    availabilityBadge={
                      summary.totalDays > 0 ? (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "5px",
                            fontSize: "12px",
                            fontWeight: 600,
                            color: summary.openDays > 0 ? "var(--teal-dark)" : "#c53030",
                            background: summary.openDays > 0 ? "#e8f5ee" : "#fff5f5",
                            border: `1px solid ${summary.openDays > 0 ? "#bfe3cd" : "#f0c2c2"}`,
                            borderRadius: "6px",
                            padding: "2px 8px",
                          }}
                        >
                          <Calendar size={12} aria-hidden="true" />
                          {summary.openDays > 0
                            ? `${summary.openDays} / ${summary.totalDays} days open this month`
                            : "No days left open this month"}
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
                        Manage Schedule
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
