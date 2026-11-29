"use client";

import React from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";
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
  onDeletePackage: (packageId: string, name: string) => void;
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
  onDeletePackage,
}: ManagerPackagesTabProps) {
  return (
    <div className="card" style={{ padding: "24px" }}>
      <div style={{ marginBottom: "18px" }}>
        <h3 style={{ margin: 0, fontSize: "18px", display: "flex", alignItems: "center", gap: "8px" }}>
          <Sparkles size={20} style={{ color: "var(--teal)" }} />
          Packages &amp; Event Bundles ({packages.length})
        </h3>
        <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
          Create flat-rate or per-guest packages shown on your public venue page and booking checkout.
        </p>
      </div>

      {packages.length === 0 ? (
        <div
          style={{
            textAlign: "center",
            padding: "24px 16px",
            background: "var(--paper)",
            borderRadius: "10px",
            border: "1px dashed var(--line)",
            marginBottom: "20px",
            color: "var(--muted)",
            fontSize: "13px",
          }}
        >
          No custom packages created yet. Customers will default to hall daily/slot rates.
        </div>
      ) : (
        <div className="manager-cards-grid" style={{ marginBottom: "24px" }}>
          {packages.map((pkg) => {
            const scopedHall = pkg.hallId ? halls.find((h) => h.id === pkg.hallId) : null;
            return (
              <div
                key={pkg.id}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  padding: "16px",
                  background: "var(--paper)",
                  borderRadius: "10px",
                  border: "1px solid var(--line)",
                  gap: "12px",
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                    <strong style={{ fontSize: "15px" }}>{pkg.name}</strong>
                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: "4px",
                        background: "var(--teal-soft)",
                        color: "var(--teal-dark)",
                      }}
                    >
                      ETB {pkg.priceEtb.toLocaleString()} {pkg.pricingModel === "per_guest" ? "/ guest" : "flat"}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "6px", fontSize: "12px", color: "var(--muted)" }}>
                    {scopedHall && <span>Hall: {scopedHall.name}</span>}
                    {(pkg.minGuests || pkg.maxGuests) && (
                      <span>Guests: {pkg.minGuests ?? 1}–{pkg.maxGuests ?? "Any"}</span>
                    )}
                  </div>
                  {pkg.description && (
                    <div style={{ fontSize: "12px", color: "var(--muted)", marginTop: "6px" }}>
                      {pkg.description}
                    </div>
                  )}
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    onClick={() => onDeletePackage(pkg.id, pkg.name)}
                    className="btn btn-secondary"
                    style={{ color: "#a32a2a", borderColor: "#f0c2c2", padding: "5px 10px", fontSize: "12px" }}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <form
        onSubmit={onCreatePackage}
        style={{
          padding: "20px",
          background: "var(--paper)",
          borderRadius: "10px",
          border: "1px solid var(--line)",
          display: "grid",
          gap: "14px",
        }}
      >
        <h4 style={{ margin: 0, fontSize: "15px", fontWeight: 700 }}>Add Venue Package</h4>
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
              <option value="per_guest">Per Guest (ETB x Guests)</option>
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
            <label className="label" htmlFor="pkg-hall">Optional Hall Scope</label>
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
            <label className="label" htmlFor="pkg-desc">Included Details</label>
            <input
              id="pkg-desc"
              className="field"
              value={pkgDescription}
              onChange={(e) => setPkgDescription(e.target.value)}
              placeholder="Hall hire, sound, floral stage, buffet..."
            />
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={pkgCreating || !pkgName.trim() || !pkgPriceEtb}
            style={{ fontSize: "13px" }}
          >
            <Plus size={14} aria-hidden="true" />
            {pkgCreating ? "Adding Package..." : "Add Package"}
          </button>
        </div>
      </form>
    </div>
  );
}
