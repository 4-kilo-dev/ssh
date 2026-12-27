"use client";

import React, { useState } from "react";
import { Edit3, PauseCircle, PlayCircle, Plus, Save, Sparkles, Trash2, X } from "lucide-react";
import { formatEtbAmount } from "@/lib/format";
import type { Hall, PackageItem } from "./types";

interface ManagerPackagesTabProps {
  packages: PackageItem[];
  halls: Hall[];
  pkgName: string;
  setPkgName: (val: string) => void;
  pkgPricingModel: "flat" | "per_guest";
  setPkgPricingModel: (val: "flat" | "per_guest") => void;
  pkgPriceEtb: string;
  setPkgPriceEtb: (val: string) => void;
  pkgHallId: string;
  setPkgHallId: (val: string) => void;
  pkgMinGuests: string;
  setPkgMinGuests: (val: string) => void;
  pkgMaxGuests: string;
  setPkgMaxGuests: (val: string) => void;
  pkgDescription: string;
  setPkgDescription: (val: string) => void;
  pkgCreating: boolean;
  onCreatePackage: (e: React.FormEvent) => void;
  onUpdatePackage?: (
    packageId: string,
    payload: {
      name?: string;
      description?: string | null;
      pricingModel?: "flat" | "per_guest";
      priceEtb?: number;
      hallId?: string | null;
      minGuests?: number | null;
      maxGuests?: number | null;
      isActive?: boolean;
    }
  ) => Promise<boolean>;
  onDeletePackage: (packageId: string, name: string) => void;
  canEdit?: boolean;
}

export function ManagerPackagesTab({
  packages,
  halls,
  pkgName,
  setPkgName,
  pkgPricingModel,
  setPkgPricingModel,
  pkgPriceEtb,
  setPkgPriceEtb,
  pkgHallId,
  setPkgHallId,
  pkgMinGuests,
  setPkgMinGuests,
  pkgMaxGuests,
  setPkgMaxGuests,
  pkgDescription,
  setPkgDescription,
  pkgCreating,
  onCreatePackage,
  onUpdatePackage,
  onDeletePackage,
  canEdit = true,
}: ManagerPackagesTabProps) {
  const [showAddForm, setShowAddForm] = useState(packages.length === 0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [editName, setEditName] = useState("");
  const [editModel, setEditModel] = useState<"flat" | "per_guest">("flat");
  const [editPrice, setEditPrice] = useState("");
  const [editHallId, setEditHallId] = useState("");
  const [editMinGuests, setEditMinGuests] = useState("");
  const [editMaxGuests, setEditMaxGuests] = useState("");
  const [editDescription, setEditDescription] = useState("");

  const startEdit = (pkg: PackageItem) => {
    setEditingId(pkg.id);
    setConfirmDeleteId(null);
    setEditName(pkg.name);
    setEditModel(pkg.pricingModel);
    setEditPrice(String(pkg.priceEtb));
    setEditHallId(pkg.hallId || "");
    setEditMinGuests(pkg.minGuests != null ? String(pkg.minGuests) : "");
    setEditMaxGuests(pkg.maxGuests != null ? String(pkg.maxGuests) : "");
    setEditDescription(pkg.description || "");
  };

  const handleSaveEdit = async (e: React.FormEvent, packageId: string) => {
    e.preventDefault();
    if (!onUpdatePackage) return;
    setSaving(true);
    const ok = await onUpdatePackage(packageId, {
      name: editName.trim(),
      pricingModel: editModel,
      priceEtb: Number(editPrice),
      hallId: editHallId || null,
      minGuests: editMinGuests ? Number(editMinGuests) : null,
      maxGuests: editMaxGuests ? Number(editMaxGuests) : null,
      description: editDescription.trim() || null,
    });
    setSaving(false);
    if (ok) setEditingId(null);
  };

  return (
    <div className="card" style={{ padding: "22px", display: "grid", gap: "18px" }}>
      <div className="mgr-section-head">
        <div>
          <h3 style={{ margin: 0, fontSize: "18px", display: "flex", alignItems: "center", gap: "8px" }}>
            <Sparkles size={20} style={{ color: "var(--teal)" }} aria-hidden="true" />
            Packages ({packages.length})
          </h3>
          <p style={{ margin: "3px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            Create flat-rate or per-guest bundles for checkout and quick inquiry quotes.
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
                <Plus size={14} aria-hidden="true" /> Add Package
              </>
            )}
          </button>
        )}
      </div>

      {canEdit && showAddForm && (
        <form onSubmit={onCreatePackage} className="mgr-space-form">
          <h4 style={{ margin: 0, fontSize: "14.5px", color: "var(--ink)" }}>Add Venue Package</h4>
          <div className="form-grid-3col">
            <div>
              <label className="label" htmlFor="pkg-name">Package Name *</label>
              <input
                id="pkg-name"
                className="field"
                value={pkgName}
                onChange={(e) => setPkgName(e.target.value)}
                placeholder="e.g. Full Wedding Gold Buffet"
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="pkg-model">Pricing Model</label>
              <select
                id="pkg-model"
                className="field"
                value={pkgPricingModel}
                onChange={(e) => setPkgPricingModel(e.target.value as "flat" | "per_guest")}
              >
                <option value="flat">Flat Package Price</option>
                <option value="per_guest">Per Guest</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="pkg-price">Price (ETB) *</label>
              <input
                id="pkg-price"
                type="number"
                min={0}
                className="field"
                value={pkgPriceEtb}
                onChange={(e) => setPkgPriceEtb(e.target.value)}
                placeholder="e.g. 250000"
                required
              />
            </div>
          </div>

          <div className="form-grid-3col">
            <div>
              <label className="label" htmlFor="pkg-hall">Hall Scope</label>
              <select
                id="pkg-hall"
                className="field"
                value={pkgHallId}
                onChange={(e) => setPkgHallId(e.target.value)}
              >
                <option value="">Any Hall</option>
                {halls.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="pkg-min">Min Guests</label>
              <input
                id="pkg-min"
                type="number"
                min={1}
                className="field"
                value={pkgMinGuests}
                onChange={(e) => setPkgMinGuests(e.target.value)}
                placeholder="Optional"
              />
            </div>
            <div>
              <label className="label" htmlFor="pkg-max">Max Guests</label>
              <input
                id="pkg-max"
                type="number"
                min={1}
                className="field"
                value={pkgMaxGuests}
                onChange={(e) => setPkgMaxGuests(e.target.value)}
                placeholder="Optional"
              />
            </div>
            <div className="form-grid-full">
              <label className="label" htmlFor="pkg-desc">What&apos;s included</label>
              <input
                id="pkg-desc"
                className="field"
                value={pkgDescription}
                onChange={(e) => setPkgDescription(e.target.value)}
                placeholder="Hall hire, sound, stage, buffet..."
              />
            </div>
          </div>

          <div className="mgr-space-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={pkgCreating || !pkgName.trim() || !pkgPriceEtb}
            >
              <Plus size={14} aria-hidden="true" />
              {pkgCreating ? "Adding…" : "Add Package"}
            </button>
          </div>
        </form>
      )}

      {packages.length === 0 ? (
        <div
          style={{
            textAlign: "center",
            padding: "28px 16px",
            background: "var(--paper)",
            borderRadius: "10px",
            border: "1px dashed var(--line)",
            color: "var(--muted)",
            fontSize: "13px",
          }}
        >
          No custom packages yet. Customers will default to hall daily/slot rates.
        </div>
      ) : (
        <div className="manager-cards-grid">
          {packages.map((pkg) => {
            const scopedHall = pkg.hallId ? halls.find((h) => h.id === pkg.hallId) : null;
            const isEditing = editingId === pkg.id;
            const isConfirmingDelete = confirmDeleteId === pkg.id;

            return (
              <div
                key={pkg.id}
                className={`mgr-space-card ${pkg.isActive ? "" : "is-paused"}`}
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => handleSaveEdit(e, pkg.id)}
                    style={{ display: "grid", gap: "10px" }}
                  >
                    <strong style={{ fontSize: "14px", color: "var(--ink)" }}>
                      Edit {pkg.name}
                    </strong>
                    <div className="form-grid-2col">
                      <div className="form-grid-full">
                        <label className="label" style={{ fontSize: "11px" }}>Package Name</label>
                        <input
                          className="field"
                          required
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="label" style={{ fontSize: "11px" }}>Model</label>
                        <select
                          className="field"
                          value={editModel}
                          onChange={(e) => setEditModel(e.target.value as "flat" | "per_guest")}
                        >
                          <option value="flat">Flat Price</option>
                          <option value="per_guest">Per Guest</option>
                        </select>
                      </div>
                      <div>
                        <label className="label" style={{ fontSize: "11px" }}>Price (ETB)</label>
                        <input
                          className="field"
                          type="number"
                          min={0}
                          required
                          value={editPrice}
                          onChange={(e) => setEditPrice(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="label" style={{ fontSize: "11px" }}>Hall Scope</label>
                        <select
                          className="field"
                          value={editHallId}
                          onChange={(e) => setEditHallId(e.target.value)}
                        >
                          <option value="">Any Hall</option>
                          {halls.map((h) => (
                            <option key={h.id} value={h.id}>{h.name}</option>
                          ))}
                        </select>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
                        <div>
                          <label className="label" style={{ fontSize: "11px" }}>Min</label>
                          <input
                            className="field"
                            type="number"
                            min={1}
                            value={editMinGuests}
                            onChange={(e) => setEditMinGuests(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="label" style={{ fontSize: "11px" }}>Max</label>
                          <input
                            className="field"
                            type="number"
                            min={1}
                            value={editMaxGuests}
                            onChange={(e) => setEditMaxGuests(e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="form-grid-full">
                        <label className="label" style={{ fontSize: "11px" }}>Included Details</label>
                        <input
                          className="field"
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="mgr-space-actions">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: "5px 10px", fontSize: "12px" }}
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={saving || !editName.trim() || !editPrice}
                        style={{ padding: "5px 12px", fontSize: "12px" }}
                      >
                        <Save size={13} aria-hidden="true" />
                        {saving ? "Saving…" : "Save"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "15px", color: "var(--ink)" }}>{pkg.name}</strong>
                        <span className="mgr-pill is-teal mgr-tabular">
                          {formatEtbAmount(pkg.priceEtb)}
                          {pkg.pricingModel === "per_guest" ? " / guest" : " flat"}
                        </span>
                      </div>
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "6px", fontSize: "12px", color: "var(--muted)", alignItems: "center" }}>
                        <span className={`mgr-pill ${pkg.isActive ? "is-published" : "is-draft"}`}>
                          {pkg.isActive ? "Active" : "Paused"}
                        </span>
                        {scopedHall && <span>Hall: {scopedHall.name}</span>}
                        {(pkg.minGuests || pkg.maxGuests) && (
                          <span className="mgr-tabular">
                            Guests: {pkg.minGuests ?? 1}–{pkg.maxGuests ?? "Any"}
                          </span>
                        )}
                      </div>
                      {pkg.description && (
                        <div style={{ fontSize: "12.5px", color: "var(--muted)", marginTop: "6px" }}>
                          {pkg.description}
                        </div>
                      )}
                    </div>

                    {isConfirmingDelete ? (
                      <div className="mgr-inline-confirm">
                        <span style={{ flex: 1 }}>Delete <strong>{pkg.name}</strong>?</span>
                        <button
                          type="button"
                          className="btn btn-secondary mgr-btn-danger"
                          style={{ padding: "4px 10px", fontSize: "11.5px" }}
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeletePackage(pkg.id, pkg.name);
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
                      canEdit && (
                        <div className="mgr-space-actions">
                          {onUpdatePackage && (
                            <>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: "5px 10px", fontSize: "12px" }}
                                onClick={() => onUpdatePackage(pkg.id, { isActive: !pkg.isActive })}
                              >
                                {pkg.isActive ? (
                                  <>
                                    <PauseCircle size={13} aria-hidden="true" /> Pause
                                  </>
                                ) : (
                                  <>
                                    <PlayCircle size={13} aria-hidden="true" /> Activate
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: "5px 10px", fontSize: "12px" }}
                                onClick={() => startEdit(pkg)}
                              >
                                <Edit3 size={13} aria-hidden="true" /> Edit
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            className="btn btn-secondary mgr-btn-danger"
                            style={{ padding: "5px 9px", fontSize: "12px" }}
                            onClick={() => setConfirmDeleteId(pkg.id)}
                            aria-label={`Delete ${pkg.name}`}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        </div>
                      )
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
