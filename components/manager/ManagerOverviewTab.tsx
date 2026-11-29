"use client";

import React from "react";
import { Layers, Trash2 } from "lucide-react";
import type { Account, Venue } from "./types";

interface ManagerOverviewTabProps {
  venue: Venue;
  account: Account;
  isConciergeOperator: boolean;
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
  onToggleListingStatus: (nextStatus: "draft" | "published" | "archived") => void;
  onDeleteVenue: () => void;
}

export function ManagerOverviewTab({
  venue,
  account,
  isConciergeOperator,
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
  onToggleListingStatus,
  onDeleteVenue,
}: ManagerOverviewTabProps) {
  return (
    <div className="manager-overview-grid">
      {/* Left Column: Venue Card & Ownership Boundary */}
      <div className="card" style={{ padding: "24px" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: "16px",
            flexWrap: "wrap",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px", flexWrap: "wrap" }}>
              <span
                style={{
                  display: "inline-block",
                  padding: "2px 8px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  background: "var(--teal-soft)",
                  color: "var(--teal)",
                }}
              >
                {venue.type}
              </span>
              <span style={{ fontSize: "13px", color: "var(--muted)" }}>• {venue.area}</span>
              <span
                style={{
                  display: "inline-block",
                  padding: "2px 8px",
                  borderRadius: "6px",
                  fontSize: "11px",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  background: venue.listingStatus === "published" ? "#dcfce7" : "#fef3c7",
                  color: venue.listingStatus === "published" ? "#166534" : "#92400e",
                }}
              >
                {venue.listingStatus || "published"}
              </span>
            </div>
            <h2 style={{ margin: "4px 0", fontSize: "22px" }}>{venue.name}</h2>
            <p style={{ margin: "6px 0 0", color: "var(--muted)", fontSize: "14px" }}>
              {venue.description || "No description provided."}
            </p>
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {!isConciergeOperator &&
              (venue.listingStatus !== "published" ? (
                <button
                  type="button"
                  onClick={() => onToggleListingStatus("published")}
                  className="btn btn-primary"
                  style={{ fontSize: "13px" }}
                >
                  Publish Listing
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onToggleListingStatus("draft")}
                  className="btn btn-secondary"
                  style={{ fontSize: "13px" }}
                >
                  Move to Draft
                </button>
              ))}

            {account.role === "ops_admin" ? (
              venue.listingStatus !== "archived" && (
                <button
                  type="button"
                  onClick={() => onToggleListingStatus("archived")}
                  className="btn btn-secondary"
                  style={{ fontSize: "13px" }}
                >
                  Archive Listing
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={onDeleteVenue}
                className="btn btn-secondary"
                style={{ color: "#a32a2a", borderColor: "#f0c2c2", fontSize: "13px" }}
              >
                <Trash2 size={14} aria-hidden="true" />
                Delete Venue
              </button>
            )}
          </div>
        </div>

        {/* Contact & Policies summary */}
        {(venue.contactPhone || venue.contactEmail || venue.policies) && (
          <div
            style={{
              marginTop: "16px",
              padding: "12px 14px",
              background: "#fafbf9",
              borderRadius: "8px",
              border: "1px solid var(--line)",
              display: "grid",
              gap: "6px",
              fontSize: "13px",
            }}
          >
            {(venue.contactPhone || venue.contactEmail) && (
              <div>
                <strong>Contact:</strong> {venue.contactPhone || "—"}{" "}
                {venue.contactEmail ? `• ${venue.contactEmail}` : ""}
              </div>
            )}
            {venue.policies && (
              <div style={{ color: "var(--muted)" }}>
                <strong>Policies:</strong> {venue.policies}
              </div>
            )}
          </div>
        )}

        {/* Ownership Proof Pill */}
        <div
          style={{
            marginTop: "18px",
            padding: "10px 14px",
            background: "var(--paper)",
            borderRadius: "8px",
            border: "1px solid var(--line)",
            fontSize: "12px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "8px",
          }}
        >
          <div>
            <strong>Ownership Boundary Anchor:</strong> Venue ID:{" "}
            <span style={{ fontFamily: "monospace" }}>{venue.id.slice(0, 8)}...</span> | Owning Manager:{" "}
            <span style={{ fontFamily: "monospace" }}>
              {venue.managerId ? `${venue.managerId.slice(0, 8)}...` : "Unassigned (Concierge Managed)"}
            </span>
          </div>
          <span style={{ color: "var(--teal)", fontWeight: 700 }}>
            {isConciergeOperator ? "✓ Concierge Access Active" : "✓ Verified Owner"}
          </span>
        </div>
      </div>

      {/* Right Column: Management Mode & Deposit Policy */}
      <form onSubmit={onSaveSettings} className="card" style={{ padding: "24px" }}>
        <div style={{ marginBottom: "16px" }}>
          <h3 style={{ margin: 0, fontSize: "18px", display: "flex", alignItems: "center", gap: "8px" }}>
            <Layers size={20} style={{ color: "var(--teal)" }} />
            Management Mode &amp; Deposit Policy
          </h3>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            Choose whether Yabota enters and manages your venue listing &amp; inquiries, and set your ETB pricing fallback and customer deposit rules.
          </p>
        </div>

        <div className="form-grid-2col">
          <div className="form-grid-full">
            <label className="label" htmlFor="mgmt-mode-select">
              Workspace Management Mode
            </label>
            <select
              id="mgmt-mode-select"
              className="field"
              value={editManagementMode}
              onChange={(e) => setEditManagementMode(e.target.value as any)}
            >
              <option value="concierge_managed">Concierge (Yabota manages info &amp; inquiries)</option>
              <option value="co_managed">Co-Managed (Shared setup)</option>
              <option value="self_managed">Self-Managed (Venue only)</option>
            </select>
          </div>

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
            >
              <option value="percentage">Percentage (%)</option>
              <option value="fixed">Fixed Amount (ETB)</option>
            </select>
          </div>

          <div className="form-grid-full">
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
            />
          </div>
        </div>

        <div style={{ marginTop: "16px", display: "flex", justifyContent: "flex-end" }}>
          <button type="submit" className="btn btn-primary" disabled={savingSettings} style={{ fontSize: "13px" }}>
            {savingSettings ? "Saving..." : "Save Mode & Deposit Settings"}
          </button>
        </div>
      </form>
    </div>
  );
}
