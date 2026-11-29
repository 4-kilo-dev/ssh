"use client";

import React from "react";
import { Image as ImageIcon, Trash2, Upload, X } from "lucide-react";
import type { Venue } from "./types";

interface ManagerPhotosTabProps {
  venue: Venue;
  photoFile: File | null;
  setPhotoFile: (file: File | null) => void;
  photoPreview: string | null;
  setPhotoPreview: (val: string | null) => void;
  photoUploading: boolean;
  photoDeleting: string | null;
  photoPreset: string;
  setPhotoPreset: (val: string) => void;
  isUsingPreset: boolean;
  setIsUsingPreset: (val: boolean) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUploadPhoto: (e: React.FormEvent) => void;
  onDeletePhoto: (photoUrl: string) => void;
}

export function ManagerPhotosTab({
  venue,
  photoFile,
  setPhotoFile,
  photoPreview,
  setPhotoPreview,
  photoUploading,
  photoDeleting,
  photoPreset,
  setPhotoPreset,
  isUsingPreset,
  setIsUsingPreset,
  fileInputRef,
  onFileChange,
  onUploadPhoto,
  onDeletePhoto,
}: ManagerPhotosTabProps) {
  return (
    <div className="card" style={{ padding: "24px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "18px", display: "flex", alignItems: "center", gap: "8px" }}>
            <ImageIcon size={20} style={{ color: "var(--teal)" }} />
            Venue Photos ({(venue.photos || []).length})
          </h3>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            Upload showcase photos for your venue. Photos are stored securely on your S3 MinIO storage.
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
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
          <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 700 }}>
            {isUsingPreset ? "Upload Preset Photo" : "Upload New Image"}
          </h4>
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              onClick={() => setIsUsingPreset(false)}
              className={`btn ${!isUsingPreset ? "btn-primary" : "btn-secondary"}`}
              style={{ fontSize: "12px", padding: "4px 10px" }}
            >
              File Picker
            </button>
            <button
              type="button"
              onClick={() => {
                setIsUsingPreset(true);
                setPhotoFile(null);
                setPhotoPreview(null);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
              className={`btn ${isUsingPreset ? "btn-primary" : "btn-secondary"}`}
              style={{ fontSize: "12px", padding: "4px 10px" }}
            >
              Preset Sample
            </button>
          </div>
        </div>

        {!isUsingPreset ? (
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
                  alt="Preview"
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
        ) : (
          <div>
            <label
              htmlFor="preset-select"
              style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "6px" }}
            >
              Select Local Preset Asset
            </label>
            <select
              id="preset-select"
              className="field"
              value={photoPreset}
              onChange={(e) => setPhotoPreset(e.target.value)}
            >
              <option value="bellevue">Bellevue Hotel (public/images/bellevue.jpg)</option>
              <option value="golf">Golf Club (public/images/Golf.jpg)</option>
              <option value="vibeshotel">Vibes Hotel (public/images/vibeshotel.jpg)</option>
              <option value="landing">Landing Hero (public/images/landing.jpg)</option>
              <option value="landingtwo">Landing Two (public/images/landingtwo.jpg)</option>
              <option value="stayeasy">Stay Easy (public/images/stayeasy.jpg)</option>
              <option value="kaleb">Kaleb (public/images/kaleb.jpg)</option>
              <option value="gold">Gold (public/images/gold.jpg)</option>
              <option value="get">GET (public/images/get.jpg)</option>
              <option value="deo">DEO (public/images/deo.jpg)</option>
              <option value="eli">ELI (public/images/eli.jpg)</option>
              <option value="mon">MON (public/images/mon.jpg)</option>
              <option value="ras">RAS (public/images/ras.jpg)</option>
              <option value="sap">SAP (public/images/sap.jpg)</option>
            </select>
            <p style={{ margin: "6px 0 0", fontSize: "12px", color: "var(--muted)" }}>
              Transfers the local test image into MinIO S3 object storage and attaches it to this venue.
            </p>
          </div>
        )}

        <div>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={photoUploading || (!isUsingPreset && !photoFile)}
            style={{ fontSize: "13px" }}
          >
            <Upload size={14} />
            {photoUploading
              ? "Uploading to S3..."
              : isUsingPreset
              ? "Upload Selected Preset"
              : "Upload Image to Venue"}
          </button>
        </div>
      </form>
    </div>
  );
}
