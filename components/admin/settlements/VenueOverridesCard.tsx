"use client";

import React, { useState } from "react";
import { BadgeCheck, Building2, Layers, Sparkles, Store, Trash2 } from "lucide-react";
import type {
  CategoryMonetizationConfigRecord,
  VendorSummaryItem,
  VenueItem,
  VenueReceivingAccountRecord,
} from "./types";

interface VenueOverridesCardProps {
  venues: VenueItem[];
  selectedVenue: VenueItem | null;
  selectedVenueId: string;
  setSelectedVenueId: (id: string) => void;
  venueOverrideCommType: string;
  setVenueOverrideCommType: (v: string) => void;
  venueOverrideCommVal: string;
  setVenueOverrideCommVal: (v: string) => void;
  venueOverrideFloorPct: string;
  setVenueOverrideFloorPct: (v: string) => void;
  venueReceivingAccounts: VenueReceivingAccountRecord[];
  vendorsList: VendorSummaryItem[];
  selectedVendorId: string;
  setSelectedVendorId: (id: string) => void;
  vendorOverrideCommType: string;
  setVendorOverrideCommType: (v: string) => void;
  vendorOverrideCommVal: string;
  setVendorOverrideCommVal: (v: string) => void;
  vendorOverrideFloorPct: string;
  setVendorOverrideFloorPct: (v: string) => void;
  categoryConfigs: CategoryMonetizationConfigRecord[];
  isSuperAdmin: boolean;
  busyId: string | null;
  onSaveVenueOverride: () => void;
  onSaveVendorOverride: () => void;
  onSaveCategoryConfig: (payload: {
    partnerType: "venue" | "vendor";
    category: string;
    commissionType: "percentage" | "fixed";
    commissionValue: number;
    minPriceFloorPct: number;
  }) => void;
  onDeleteCategoryConfig: (id: string) => void;
  onToggleVerifyOrBoost: (venueId: string, kind: "verify" | "boost", nextVal: boolean) => void;
}

export function VenueOverridesCard({
  venues,
  selectedVenue,
  selectedVenueId,
  setSelectedVenueId,
  venueOverrideCommType,
  setVenueOverrideCommType,
  venueOverrideCommVal,
  setVenueOverrideCommVal,
  venueOverrideFloorPct,
  setVenueOverrideFloorPct,
  venueReceivingAccounts,
  vendorsList,
  selectedVendorId,
  setSelectedVendorId,
  vendorOverrideCommType,
  setVendorOverrideCommType,
  vendorOverrideCommVal,
  setVendorOverrideCommVal,
  vendorOverrideFloorPct,
  setVendorOverrideFloorPct,
  categoryConfigs,
  isSuperAdmin,
  busyId,
  onSaveVenueOverride,
  onSaveVendorOverride,
  onSaveCategoryConfig,
  onDeleteCategoryConfig,
  onToggleVerifyOrBoost,
}: VenueOverridesCardProps) {
  const [catPartnerType, setCatPartnerType] = useState<"venue" | "vendor">("vendor");
  const [catName, setCatName] = useState("Photography");
  const [catCommType, setCatCommType] = useState<"percentage" | "fixed">("percentage");
  const [catCommVal, setCatCommVal] = useState("5");
  const [catFloorPct, setCatFloorPct] = useState("70");

  return (
    <div style={{ display: "grid", gap: "16px" }}>
      {/* Tier 2: Category Monetization Configs */}
      <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px", display: "grid", gap: "12px" }}>
        <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
          <Layers size={16} style={{ color: "var(--teal)" }} />
          Category Commission &amp; Price Floor Rules (Tier 2 Config) ({categoryConfigs.length})
        </h3>
        {categoryConfigs.length > 0 && (
          <div style={{ display: "grid", gap: "6px" }}>
            {categoryConfigs.map((cfg) => (
              <div
                key={cfg.id}
                style={{
                  padding: "8px 10px",
                  borderRadius: "6px",
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "12px",
                }}
              >
                <span>
                  <strong style={{ textTransform: "capitalize" }}>{cfg.partnerType}</strong> ·{" "}
                  <strong>{cfg.category}</strong> — Cut:{" "}
                  {cfg.commissionValue}
                  {cfg.commissionType === "percentage" ? "%" : " ETB"} · Min Floor: {cfg.minPriceFloorPct}%
                </span>
                {isSuperAdmin && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => onDeleteCategoryConfig(cfg.id)}
                    style={{ fontSize: "11px", padding: "3px 8px", color: "#b91c1c" }}
                  >
                    <Trash2 size={12} /> Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {isSuperAdmin && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "8px", alignItems: "end" }}>
            <div>
              <label className="label" style={{ fontSize: "11px" }}>Partner Type</label>
              <select className="field" value={catPartnerType} onChange={(e) => setCatPartnerType(e.target.value as any)}>
                <option value="vendor">Vendor Category</option>
                <option value="venue">Venue Type</option>
              </select>
            </div>
            <div>
              <label className="label" style={{ fontSize: "11px" }}>Category / Type *</label>
              <input className="field" value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="e.g. Photography, Hotel" />
            </div>
            <div>
              <label className="label" style={{ fontSize: "11px" }}>Commission Type</label>
              <select className="field" value={catCommType} onChange={(e) => setCatCommType(e.target.value as any)}>
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed (ETB)</option>
              </select>
            </div>
            <div>
              <label className="label" style={{ fontSize: "11px" }}>Value</label>
              <input type="number" min={0} className="field" value={catCommVal} onChange={(e) => setCatCommVal(e.target.value)} />
            </div>
            <div>
              <label className="label" style={{ fontSize: "11px" }}>Min Price Floor (%)</label>
              <input type="number" min={1} max={100} className="field" value={catFloorPct} onChange={(e) => setCatFloorPct(e.target.value)} />
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busyId === "cat-cfg" || !catName.trim()}
              onClick={() =>
                onSaveCategoryConfig({
                  partnerType: catPartnerType,
                  category: catName.trim(),
                  commissionType: catCommType,
                  commissionValue: Number(catCommVal || 0),
                  minPriceFloorPct: Number(catFloorPct || 70),
                })
              }
              style={{ fontSize: "12px" }}
            >
              Save Category Rule
            </button>
          </div>
        )}
      </div>

      {/* Tier 1: Per-Venue & Per-Vendor Overrides */}
      <div className="kpi-grid-2">
        <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px", display: "grid", gap: "12px" }}>
          <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
            <Building2 size={16} style={{ color: "var(--teal)" }} />
            Per-Venue Override &amp; Badges (Tier 1)
          </h3>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "10px" }}>
            <div>
              <label className="label">Select Venue</label>
              <select className="field" value={selectedVenueId} onChange={(e) => setSelectedVenueId(e.target.value)}>
                {venues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.area})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Cut Type</label>
              <select className="field" value={venueOverrideCommType} onChange={(e) => setVenueOverrideCommType(e.target.value)}>
                <option value="">Inherit Category / Global</option>
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed (ETB)</option>
              </select>
            </div>
            <div>
              <label className="label">Cut Value</label>
              <input
                type="number"
                min={0}
                className="field"
                placeholder="Inherit"
                value={venueOverrideCommVal}
                onChange={(e) => setVenueOverrideCommVal(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Min Price Floor (%)</label>
              <input
                type="number"
                min={1}
                max={100}
                className="field"
                placeholder="Inherit (80%)"
                value={venueOverrideFloorPct}
                onChange={(e) => setVenueOverrideFloorPct(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!selectedVenueId || busyId === `venue-${selectedVenueId}`}
              onClick={onSaveVenueOverride}
              style={{ fontSize: "12px" }}
            >
              Save Venue Override
            </button>
            {isSuperAdmin && selectedVenue && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busyId === `verify-${selectedVenue.id}`}
                  onClick={() => onToggleVerifyOrBoost(selectedVenue.id, "verify", !selectedVenue.verified)}
                  style={{ fontSize: "12px" }}
                >
                  <BadgeCheck size={13} />{" "}
                  {selectedVenue.verified ? "Remove Verified" : "Verify Venue"}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busyId === `boost-${selectedVenue.id}`}
                  onClick={() =>
                    onToggleVerifyOrBoost(selectedVenue.id, "boost", selectedVenue.boostStatus !== "boosted")
                  }
                  style={{ fontSize: "12px" }}
                >
                  <Sparkles size={13} />{" "}
                  {selectedVenue.boostStatus === "boosted" ? "Unboost" : "Boost 30d"}
                </button>
              </>
            )}
          </div>

          {selectedVenue && (
            <div style={{ paddingTop: "8px", borderTop: "1px dashed var(--line)", fontSize: "12px" }}>
              <strong>
                Receiving Accounts for {selectedVenue.name} ({venueReceivingAccounts.length})
              </strong>
              {venueReceivingAccounts.length === 0 ? (
                <p style={{ margin: "4px 0 0", color: "var(--muted)" }}>
                  No receiving accounts configured by this venue yet.
                </p>
              ) : (
                <div style={{ display: "grid", gap: "4px", marginTop: "6px" }}>
                  {venueReceivingAccounts.map((a) => (
                    <div key={a.id} style={{ padding: "6px 8px", borderRadius: "6px", background: "var(--paper)", border: "1px solid var(--line)" }}>
                      <strong>{a.bankName || a.provider.toUpperCase()}</strong> · <code>{a.accountNumber}</code> ({a.accountHolderName})
                      {a.isPrimary ? " · Primary" : ""}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px", display: "grid", gap: "12px", alignContent: "start" }}>
          <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
            <Store size={16} style={{ color: "var(--teal)" }} />
            Per-Vendor Commission &amp; Price Floor Override (Tier 1)
          </h3>
          {vendorsList.length === 0 ? (
            <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>No vendors available yet.</p>
          ) : (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "10px" }}>
                <div>
                  <label className="label">Select Vendor</label>
                  <select className="field" value={selectedVendorId} onChange={(e) => setSelectedVendorId(e.target.value)}>
                    {vendorsList.map((vd) => (
                      <option key={vd.id} value={vd.id}>
                        {vd.name} ({vd.category})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Cut Type</label>
                  <select className="field" value={vendorOverrideCommType} onChange={(e) => setVendorOverrideCommType(e.target.value)}>
                    <option value="">Inherit Category / Global</option>
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed (ETB)</option>
                  </select>
                </div>
                <div>
                  <label className="label">Cut Value</label>
                  <input
                    type="number"
                    min={0}
                    className="field"
                    placeholder="Inherit"
                    value={vendorOverrideCommVal}
                    onChange={(e) => setVendorOverrideCommVal(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label">Min Price Floor (%)</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    className="field"
                    placeholder="Inherit (70%)"
                    value={vendorOverrideFloorPct}
                    onChange={(e) => setVendorOverrideFloorPct(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!selectedVendorId || busyId === `vendor-${selectedVendorId}`}
                  onClick={onSaveVendorOverride}
                  style={{ fontSize: "12px" }}
                >
                  Save Vendor Override
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
