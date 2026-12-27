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
    if (editingId === pkg.id) {
      setEditingId(null);
      return;
    }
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
    <div className="mgr-list-stack">
      <div className="mgr-list-toolbar">
        <p className="mgr-list-summary">
          {packages.length} package{packages.length === 1 ? "" : "s"} · Used on your venue listing
          and for quick inquiry quotes.
        </p>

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
        <form onSubmit={onCreatePackage} className="card mgr-space-form">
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
        <div className="card mgr-empty-card">
          <Sparkles size={28} className="mgr-empty-icon" aria-hidden="true" />
          <p style={{ margin: 0, fontWeight: 600, color: "var(--ink)" }}>No custom packages yet</p>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            Customers will default to hall daily and slot rates.
          </p>
        </div>
      ) : (
        <div className="mgr-list-card">
          <div className="mgr-list-scroll">
            <table className="mgr-list-table">
              <thead>
                <tr>
                  <th>Package</th>
                  <th>Scope &amp; Guests</th>
                  <th className="is-right">Price</th>
                  <th>Status</th>
                  <th className="is-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {packages.map((pkg) => {
                  const scopedHall = pkg.hallId ? halls.find((h) => h.id === pkg.hallId) : null;
                  const isEditing = editingId === pkg.id;
                  const isConfirmingDelete = confirmDeleteId === pkg.id;

                  return (
                    <React.Fragment key={pkg.id}>
                      <tr className={`mgr-list-row ${pkg.isActive ? "" : "is-paused"}`}>
                        <td>
                          <div style={{ minWidth: "200px" }}>
                            <strong style={{ fontSize: "14px", color: "var(--ink)" }}>
                              {pkg.name}
                            </strong>
                            {pkg.description && (
                              <div className="mgr-space-note">{pkg.description}</div>
                            )}
                          </div>
                        </td>

                        <td>
                          <div style={{ whiteSpace: "nowrap" }}>
                            <div style={{ fontWeight: 500 }}>
                              {scopedHall ? scopedHall.name : "Any hall"}
                            </div>
                            <div className="mgr-rate-sub mgr-tabular">
                              {pkg.minGuests || pkg.maxGuests
                                ? `${pkg.minGuests ?? 1}–${pkg.maxGuests ?? "Any"} guests`
                                : "Any guest count"}
                            </div>
                          </div>
                        </td>

                        <td className="is-right mgr-tabular">
                          <div className="mgr-rate-main">{formatEtbAmount(pkg.priceEtb)}</div>
                          <div className="mgr-rate-sub">
                            {pkg.pricingModel === "per_guest" ? "Per guest" : "Flat price"}
                          </div>
                        </td>

                        <td>
                          <span className={`mgr-pill ${pkg.isActive ? "is-published" : "is-draft"}`}>
                            {pkg.isActive ? "Active" : "Paused"}
                          </span>
                        </td>

                        <td className="is-right">
                          {canEdit && (
                            <div className="mgr-row-actions">
                              {onUpdatePackage && (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-secondary"
                                    style={{ padding: "5px 10px", fontSize: "12px" }}
                                    onClick={() =>
                                      onUpdatePackage(pkg.id, { isActive: !pkg.isActive })
                                    }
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
                                    style={{ padding: "5px 11px", fontSize: "12px" }}
                                    onClick={() => startEdit(pkg)}
                                  >
                                    <Edit3 size={13} aria-hidden="true" />
                                    {isEditing ? "Close" : "Edit"}
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                className="btn btn-secondary mgr-btn-danger"
                                style={{ padding: "5px 9px", fontSize: "12px" }}
                                onClick={() => {
                                  setEditingId(null);
                                  setConfirmDeleteId(isConfirmingDelete ? null : pkg.id);
                                }}
                                aria-label={`Delete ${pkg.name}`}
                              >
                                <Trash2 size={13} aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>

                      {isEditing && (
                        <tr>
                          <td colSpan={5} className="mgr-expand-cell">
                            <form
                              onSubmit={(e) => handleSaveEdit(e, pkg.id)}
                              style={{ display: "grid", gap: "12px" }}
                            >
                              <strong style={{ fontSize: "13.5px", color: "var(--ink)" }}>
                                Edit {pkg.name}
                              </strong>
                              <div className="form-grid-3col">
                                <div>
                                  <label className="label" style={{ fontSize: "11px" }}>
                                    Package Name
                                  </label>
                                  <input
                                    className="field"
                                    required
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                  />
                                </div>
                                <div>
                                  <label className="label" style={{ fontSize: "11px" }}>
                                    Pricing Model
                                  </label>
                                  <select
                                    className="field"
                                    value={editModel}
                                    onChange={(e) =>
                                      setEditModel(e.target.value as "flat" | "per_guest")
                                    }
                                  >
                                    <option value="flat">Flat Price</option>
                                    <option value="per_guest">Per Guest</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="label" style={{ fontSize: "11px" }}>
                                    Price (ETB)
                                  </label>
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
                                  <label className="label" style={{ fontSize: "11px" }}>
                                    Hall Scope
                                  </label>
                                  <select
                                    className="field"
                                    value={editHallId}
                                    onChange={(e) => setEditHallId(e.target.value)}
                                  >
                                    <option value="">Any Hall</option>
                                    {halls.map((h) => (
                                      <option key={h.id} value={h.id}>
                                        {h.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="label" style={{ fontSize: "11px" }}>
                                    Min Guests
                                  </label>
                                  <input
                                    className="field"
                                    type="number"
                                    min={1}
                                    value={editMinGuests}
                                    onChange={(e) => setEditMinGuests(e.target.value)}
                                    placeholder="Optional"
                                  />
                                </div>
                                <div>
                                  <label className="label" style={{ fontSize: "11px" }}>
                                    Max Guests
                                  </label>
                                  <input
                                    className="field"
                                    type="number"
                                    min={1}
                                    value={editMaxGuests}
                                    onChange={(e) => setEditMaxGuests(e.target.value)}
                                    placeholder="Optional"
                                  />
                                </div>
                                <div className="form-grid-full">
                                  <label className="label" style={{ fontSize: "11px" }}>
                                    Included Details
                                  </label>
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
                                  style={{ padding: "6px 12px", fontSize: "12px" }}
                                  onClick={() => setEditingId(null)}
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  className="btn btn-primary"
                                  disabled={saving || !editName.trim() || !editPrice}
                                  style={{ padding: "6px 14px", fontSize: "12px" }}
                                >
                                  <Save size={13} aria-hidden="true" />
                                  {saving ? "Saving…" : "Save Changes"}
                                </button>
                              </div>
                            </form>
                          </td>
                        </tr>
                      )}

                      {isConfirmingDelete && (
                        <tr>
                          <td colSpan={5} className="mgr-expand-cell">
                            <div className="mgr-inline-confirm">
                              <span style={{ flex: 1 }}>
                                Delete <strong>{pkg.name}</strong> permanently?
                              </span>
                              <button
                                type="button"
                                className="btn btn-secondary mgr-btn-danger"
                                style={{ padding: "5px 12px", fontSize: "12px" }}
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
                                style={{ padding: "5px 12px", fontSize: "12px" }}
                                onClick={() => setConfirmDeleteId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
