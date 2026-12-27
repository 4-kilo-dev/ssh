"use client";

import React, { useEffect, useState } from "react";
import { Building2, Save, Trash2 } from "lucide-react";
import type { Account, Venue } from "./types";

const AREAS = [
  "Bole",
  "Kazanchis",
  "Old Airport",
  "CMC",
  "Sar Bet",
  "Piassa",
  "Mexico",
  "Yeka",
];

const VENUE_TYPES = [
  "Hotel ballroom",
  "Wedding hall",
  "Garden venue",
  "Conference space",
];

interface ManagerOverviewTabProps {
  venue: Venue;
  account: Account;
  isConciergeOperator: boolean;
  isOwnerOrConcierge?: boolean;
  canEdit?: boolean;
  editManagementMode: "concierge_managed" | "co_managed" | "self_managed";
  setEditManagementMode: (val: "concierge_managed" | "co_managed" | "self_managed") => void;
  editStartingPrice: string;
  setEditStartingPrice: (val: string) => void;
  editDepositType: "percentage" | "fixed";
  setEditDepositType: (val: "percentage" | "fixed") => void;
  editDepositValue: string;
  setEditDepositValue: (val: string) => void;
  savingSettings: boolean;
  onSaveSettings: (e: React.FormEvent) => void;
  onUpdateVenueProfile?: (payload: {
    name: string;
    area: string;
    type: string;
    description: string;
    contactPhone: string;
    contactEmail: string;
    policies: string;
    amenities: string[];
    startingPriceEtb: number;
    depositType: "percentage" | "fixed";
    depositValue: number;
    managementMode?: "concierge_managed" | "co_managed" | "self_managed";
  }) => Promise<boolean>;
  onToggleListingStatus: (nextStatus: "draft" | "published" | "archived") => void;
  onDeleteVenue: () => void;
}

export function ManagerOverviewTab({
  venue,
  account,
  isConciergeOperator,
  isOwnerOrConcierge = true,
  canEdit = true,
  editManagementMode,
  setEditManagementMode,
  editStartingPrice,
  setEditStartingPrice,
  editDepositType,
  setEditDepositType,
  editDepositValue,
  setEditDepositValue,
  savingSettings,
  onSaveSettings,
  onUpdateVenueProfile,
  onToggleListingStatus,
  onDeleteVenue,
}: ManagerOverviewTabProps) {
  const [name, setName] = useState(venue.name);
  const [area, setArea] = useState(venue.area);
  const [type, setType] = useState(venue.type);
  const [description, setDescription] = useState(venue.description || "");
  const [contactPhone, setContactPhone] = useState(venue.contactPhone || "");
  const [contactEmail, setContactEmail] = useState(venue.contactEmail || "");
  const [policies, setPolicies] = useState(venue.policies || "");
  const [amenitiesText, setAmenitiesText] = useState(
    Array.isArray(venue.amenities) ? venue.amenities.join(", ") : ""
  );
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setName(venue.name);
    setArea(venue.area);
    setType(venue.type);
    setDescription(venue.description || "");
    setContactPhone(venue.contactPhone || "");
    setContactEmail(venue.contactEmail || "");
    setPolicies(venue.policies || "");
    setAmenitiesText(Array.isArray(venue.amenities) ? venue.amenities.join(", ") : "");
    setConfirmDelete(false);
  }, [venue.id, venue.name, venue.area, venue.type, venue.description, venue.contactPhone, venue.contactEmail, venue.policies, venue.amenities]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateVenueProfile) {
      onSaveSettings(e);
      return;
    }
    const amenities = amenitiesText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    await onUpdateVenueProfile({
      name,
      area,
      type,
      description,
      contactPhone,
      contactEmail,
      policies,
      amenities,
      startingPriceEtb: Number(editStartingPrice) || 0,
      depositType: editDepositType,
      depositValue: Number(editDepositValue) || 0,
      managementMode: isOwnerOrConcierge ? editManagementMode : undefined,
    });
  };

  return (
    <div style={{ display: "grid", gap: "18px" }}>
      {/* Listing Header & Status */}
      <div className="card" style={{ padding: "20px 22px", display: "grid", gap: "14px" }}>
        <div className="mgr-section-head">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span className="mgr-pill is-teal">{venue.type}</span>
              <span style={{ fontSize: "13px", color: "var(--muted)" }}>· {venue.area}</span>
              <span
                className={`mgr-pill ${venue.listingStatus === "published" ? "is-published" : "is-draft"}`}
              >
                {venue.listingStatus || "published"}
              </span>
            </div>
            <h2 style={{ margin: "6px 0 2px", fontSize: "20px", color: "var(--ink)" }}>
              {venue.name}
            </h2>
            <p style={{ margin: 0, color: "var(--muted)", fontSize: "13px" }}>
              Keep your venue details, contact info, and deposit policy accurate for customers.
            </p>
          </div>

          {isOwnerOrConcierge && (
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {!isConciergeOperator &&
                (venue.listingStatus !== "published" ? (
                  <button
                    type="button"
                    onClick={() => onToggleListingStatus("published")}
                    className="btn btn-primary"
                    style={{ fontSize: "12.5px" }}
                  >
                    Publish Listing
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onToggleListingStatus("draft")}
                    className="btn btn-secondary"
                    style={{ fontSize: "12.5px" }}
                  >
                    Move to Draft
                  </button>
                ))}

              {account.role === "ops_admin"
                ? venue.listingStatus !== "archived" && (
                    <button
                      type="button"
                      onClick={() => onToggleListingStatus("archived")}
                      className="btn btn-secondary"
                      style={{ fontSize: "12.5px" }}
                    >
                      Archive Listing
                    </button>
                  )
                : !confirmDelete && (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="btn btn-secondary mgr-btn-danger"
                      style={{ fontSize: "12.5px" }}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      Delete Venue
                    </button>
                  )}
            </div>
          )}
        </div>

        {confirmDelete && (
          <div className="mgr-inline-confirm">
            <span style={{ flex: 1 }}>
              Delete <strong>{venue.name}</strong> and all of its halls permanently?
            </span>
            <button
              type="button"
              className="btn btn-secondary mgr-btn-danger"
              style={{ fontSize: "12px", padding: "6px 12px" }}
              onClick={onDeleteVenue}
            >
              Confirm Delete
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ fontSize: "12px", padding: "6px 12px" }}
              onClick={() => setConfirmDelete(false)}
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      {/* Editable Profile & Deposit Form */}
      <form onSubmit={handleSubmit} className="card" style={{ padding: "22px", display: "grid", gap: "18px" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "17px", display: "flex", alignItems: "center", gap: "8px" }}>
            <Building2 size={18} style={{ color: "var(--teal)" }} aria-hidden="true" />
            Venue Profile &amp; Pricing Rules
          </h3>
          <p style={{ margin: "3px 0 0", fontSize: "12.5px", color: "var(--muted)" }}>
            {canEdit
              ? "Changes show up immediately on your public Addis Gathering listing."
              : "You have read-only access to venue profile details."}
          </p>
        </div>

        <div className="form-grid-2col">
          <div className="form-grid-full">
            <label className="label" htmlFor="prof-name">Venue Name</label>
            <input
              id="prof-name"
              className="field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!canEdit}
              required
            />
          </div>

          <div>
            <label className="label" htmlFor="prof-area">Area / Subcity</label>
            <select
              id="prof-area"
              className="field"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              disabled={!canEdit}
            >
              {!AREAS.includes(area) && <option value={area}>{area}</option>}
              {AREAS.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="label" htmlFor="prof-type">Venue Type</label>
            <select
              id="prof-type"
              className="field"
              value={type}
              onChange={(e) => setType(e.target.value)}
              disabled={!canEdit}
            >
              {!VENUE_TYPES.includes(type) && <option value={type}>{type}</option>}
              {VENUE_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          <div className="form-grid-full">
            <label className="label" htmlFor="prof-desc">Description</label>
            <textarea
              id="prof-desc"
              className="field"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={!canEdit}
              placeholder="Describe the atmosphere, parking, location landmarks, and what makes your venue special..."
            />
          </div>

          <div>
            <label className="label" htmlFor="prof-phone">Contact Phone</label>
            <input
              id="prof-phone"
              type="tel"
              className="field"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              disabled={!canEdit}
              placeholder="+251 911 ..."
            />
          </div>

          <div>
            <label className="label" htmlFor="prof-email">Contact Email</label>
            <input
              id="prof-email"
              type="email"
              className="field"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              disabled={!canEdit}
              placeholder="events@yourvenue.com"
            />
          </div>

          <div className="form-grid-full">
            <label className="label" htmlFor="prof-amenities">
              Amenities <span style={{ fontWeight: 400, color: "var(--muted)" }}>(comma-separated)</span>
            </label>
            <input
              id="prof-amenities"
              className="field"
              value={amenitiesText}
              onChange={(e) => setAmenitiesText(e.target.value)}
              disabled={!canEdit}
              placeholder="Parking, Wi-Fi, Stage, Backup Generator, Catering Kitchen"
            />
          </div>

          <div className="form-grid-full">
            <label className="label" htmlFor="prof-policies">Venue Policies</label>
            <textarea
              id="prof-policies"
              className="field"
              rows={2}
              value={policies}
              onChange={(e) => setPolicies(e.target.value)}
              disabled={!canEdit}
              placeholder="Music curfew, outside catering rules, cancellation policy..."
            />
          </div>
        </div>

        <div style={{ borderTop: "1px solid var(--adm-row-divider, var(--line))", paddingTop: "16px", display: "grid", gap: "12px" }}>
          <h4 style={{ margin: 0, fontSize: "14.5px", color: "var(--ink)" }}>
            Starting Price &amp; Deposit Policy
          </h4>
          <div className="form-grid-3col">
            <div>
              <label className="label" htmlFor="starting-price-input">
                Starting Price (ETB)
              </label>
              <input
                id="starting-price-input"
                type="number"
                min={0}
                className="field"
                value={editStartingPrice}
                onChange={(e) => setEditStartingPrice(e.target.value)}
                disabled={!canEdit}
              />
            </div>

            <div>
              <label className="label" htmlFor="deposit-type-select">
                Deposit Type
              </label>
              <select
                id="deposit-type-select"
                className="field"
                value={editDepositType}
                onChange={(e) => setEditDepositType(e.target.value as "percentage" | "fixed")}
                disabled={!canEdit}
              >
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed Amount (ETB)</option>
              </select>
            </div>

            <div>
              <label className="label" htmlFor="deposit-value-input">
                Deposit Value ({editDepositType === "percentage" ? "%" : "ETB"})
              </label>
              <input
                id="deposit-value-input"
                type="number"
                min={0}
                max={editDepositType === "percentage" ? 100 : undefined}
                className="field"
                value={editDepositValue}
                onChange={(e) => setEditDepositValue(e.target.value)}
                disabled={!canEdit}
              />
            </div>

            {isOwnerOrConcierge && (
              <div className="form-grid-full">
                <label className="label" htmlFor="mgmt-mode-select">
                  Management Mode
                </label>
                <select
                  id="mgmt-mode-select"
                  className="field"
                  value={editManagementMode}
                  onChange={(e) => setEditManagementMode(e.target.value as any)}
                >
                  <option value="concierge_managed">
                    Concierge (Addis Gathering manages info &amp; inquiries)
                  </option>
                  <option value="co_managed">Co-Managed (Shared setup)</option>
                  <option value="self_managed">Self-Managed (Venue team only)</option>
                </select>
              </div>
            )}
          </div>
        </div>

        {canEdit && (
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="submit" className="btn btn-primary" disabled={savingSettings || !name.trim()}>
              <Save size={14} aria-hidden="true" />
              {savingSettings ? "Saving…" : "Save Venue Profile"}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
