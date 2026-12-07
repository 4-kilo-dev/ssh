"use client";

import React, { useEffect, useRef, useState } from "react";
import { Image as ImageIcon, Trash2, Upload, X } from "lucide-react";
import type { Hall, MonthAvailabilityDay } from "./types";

export interface HallAvailabilitySummary {
  totalDays: number;
  openDays: number;
  selectedDayFree: { morning: boolean; evening: boolean; fullDay: boolean } | null;
}

export function summarizeHallMonthAvailability(
  hallId: string,
  days: MonthAvailabilityDay[],
  selectedDate?: string
): HallAvailabilitySummary {
  let totalDays = 0;
  let openDays = 0;
  let selectedDayFree: { morning: boolean; evening: boolean; fullDay: boolean } | null = null;

  for (const day of days) {
    const entry = day.halls.find((h) => h.hallId === hallId);
    if (!entry) continue;
    totalDays += 1;
    if (entry.free.morning || entry.free.evening || entry.free.fullDay) {
      openDays += 1;
    }
    if (selectedDate && day.date === selectedDate) {
      selectedDayFree = entry.free;
    }
  }

  return { totalDays, openDays, selectedDayFree };
}

interface HallPhotoManagerProps {
  hall: Hall;
  uploading: boolean;
  deletingUrl: string | null;
  onUpload: (hallId: string, file: File) => Promise<boolean>;
  onDelete: (hallId: string, photoUrl: string) => void;
  availabilityBadge?: React.ReactNode;
  headerActions?: React.ReactNode;
}

export function HallPhotoManager({
  hall,
  uploading,
  deletingUrl,
  onUpload,
  onDelete,
  availabilityBadge,
  headerActions,
}: HallPhotoManagerProps) {
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (photoPreview && photoPreview.startsWith("blob:")) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  useEffect(() => {
    setPhotoFile(null);
    setPhotoPreview((prev) => {
      if (prev && prev.startsWith("blob:")) URL.revokeObjectURL(prev);
      return null;
    });
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [hall.id]);

  const photos = Array.isArray(hall.photos) ? hall.photos : [];
  const inputId = `hall-photo-file-${hall.id}`;

  const clearSelection = () => {
    setPhotoFile(null);
    if (photoPreview && photoPreview.startsWith("blob:")) {
      URL.revokeObjectURL(photoPreview);
    }
    setPhotoPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (photoPreview && photoPreview.startsWith("blob:")) {
      URL.revokeObjectURL(photoPreview);
    }
    if (file) {
      setPhotoFile(file);
      setPhotoPreview(URL.createObjectURL(file));
    } else {
      setPhotoFile(null);
      setPhotoPreview(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoFile) return;
    const ok = await onUpload(hall.id, photoFile);
    if (ok) {
      clearSelection();
    }
  };

  return (
    <div style={{ display: "grid", gap: "14px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <h4 style={{ margin: 0, fontSize: "15px", display: "flex", alignItems: "center", gap: "7px" }}>
              <ImageIcon size={16} style={{ color: "var(--teal)" }} />
              {hall.name} Photos ({photos.length})
            </h4>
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
              {hall.capacity} guests • {hall.setting}
            </span>
          </div>
          {availabilityBadge && <div style={{ marginTop: "6px" }}>{availabilityBadge}</div>}
        </div>
        {headerActions && <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>{headerActions}</div>}
      </div>

      {photos.length === 0 ? (
        <div
          style={{
            textAlign: "center",
            padding: "22px 14px",
            background: "var(--surface)",
            borderRadius: "8px",
            border: "1px dashed var(--line)",
          }}
        >
          <ImageIcon size={22} style={{ color: "var(--muted)", margin: "0 auto 6px" }} />
          <p style={{ margin: 0, fontSize: "13px", fontWeight: 600 }}>No photos uploaded for {hall.name} yet</p>
          <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--muted)" }}>
            Upload showcase photos so customers can preview this hall alongside its availability.
          </p>
        </div>
      ) : (
        <div className="manager-photos-grid">
          {photos.map((photoUrl, idx) => (
            <div
              key={`${photoUrl}-${idx}`}
              style={{
                position: "relative",
                borderRadius: "10px",
                overflow: "hidden",
                border: idx === 0 ? "2px solid var(--teal)" : "1px solid var(--line)",
                background: "var(--surface)",
                aspectRatio: "4 / 3",
                boxShadow: "0 2px 6px rgba(0,0,0,0.06)",
              }}
            >
              <img
                src={photoUrl}
                alt={`${hall.name} photo ${idx + 1}`}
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
                  }}
                >
                  Hall Cover
                </span>
              )}
              <button
                type="button"
                title={`Delete ${hall.name} photo ${idx + 1}`}
                aria-label={`Delete ${hall.name} photo ${idx + 1}`}
                onClick={() => onDelete(hall.id, photoUrl)}
                disabled={deletingUrl === photoUrl}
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
        onSubmit={handleSubmit}
        style={{
          padding: "14px",
          background: "var(--surface)",
          borderRadius: "8px",
          border: "1px solid var(--line)",
          display: "grid",
          gap: "12px",
        }}
      >
        <div>
          <label
            htmlFor={inputId}
            style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "6px" }}
          >
            Choose Image File for {hall.name}
          </label>
          <input
            id={inputId}
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="field"
            style={{ padding: "8px 12px", cursor: "pointer", background: "var(--bg)" }}
          />
          {photoPreview && (
            <div
              style={{
                marginTop: "10px",
                display: "flex",
                alignItems: "center",
                gap: "10px",
                padding: "8px 10px",
                background: "var(--bg)",
                borderRadius: "8px",
                border: "1px solid var(--line)",
              }}
            >
              <img
                src={photoPreview}
                alt={`Selected preview for ${hall.name}`}
                style={{ width: "56px", height: "42px", objectFit: "cover", borderRadius: "6px" }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: "12px",
                    fontWeight: 600,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {photoFile?.name}
                </div>
                <div style={{ fontSize: "11px", color: "var(--muted)" }}>
                  {photoFile ? `${(photoFile.size / 1024).toFixed(1)} KB` : ""} •{" "}
                  {photoFile?.type || "image"}
                </div>
              </div>
              <button
                type="button"
                onClick={clearSelection}
                style={{
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  color: "var(--muted)",
                  padding: "4px",
                }}
                title="Remove selection"
                aria-label="Remove selection"
              >
                <X size={15} />
              </button>
            </div>
          )}
        </div>

        <div>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={uploading || !photoFile}
            style={{ fontSize: "12px", padding: "8px 14px" }}
          >
            <Upload size={13} aria-hidden="true" />
            {uploading ? `Uploading to ${hall.name}...` : `Upload Image to ${hall.name}`}
          </button>
        </div>
      </form>
    </div>
  );
}
