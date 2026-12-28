"use client";

import "@/app/styles/admin-bento.css";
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
    <div className="adm-set-stack">
      <div className="adm-panel">
        <h3 className="adm-panel-title">
          <Layers size={16} className="adm-set-icon-accent" aria-hidden="true" />
          Category Commission &amp; Price Floor Rules (Tier 2 Config) ({categoryConfigs.length})
        </h3>
        {categoryConfigs.length > 0 && (
          <div className="adm-set-list is-tight">
            {categoryConfigs.map((cfg) => (
              <div key={cfg.id} className="adm-set-row is-compact is-flex">
                <span>
                  <strong className="adm-set-cap">{cfg.partnerType}</strong> ·{" "}
                  <strong>{cfg.category}</strong> — Cut:{" "}
                  <span className="adm-mono">
                    {cfg.commissionValue}
                    {cfg.commissionType === "percentage" ? "%" : " ETB"}
                  </span>{" "}
                  · Min Floor: <span className="adm-mono">{cfg.minPriceFloorPct}%</span>
                </span>
                {isSuperAdmin && (
                  <button
                    type="button"
                    className="btn btn-secondary adm-set-btn-xs adm-set-btn-danger"
                    onClick={() => onDeleteCategoryConfig(cfg.id)}
                  >
                    <Trash2 size={12} aria-hidden="true" /> Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {isSuperAdmin && (
          <div className="adm-set-form-grid is-compact">
            <div>
              <label className="label adm-set-label">Partner Type</label>
              <select
                className="field"
                value={catPartnerType}
                onChange={(e) => setCatPartnerType(e.target.value as any)}
              >
                <option value="vendor">Vendor Category</option>
                <option value="venue">Venue Type</option>
              </select>
            </div>
            <div>
              <label className="label adm-set-label">Category / Type *</label>
              <input
                className="field"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="e.g. Photography, Hotel"
              />
            </div>
            <div>
              <label className="label adm-set-label">Commission Type</label>
              <select
                className="field"
                value={catCommType}
                onChange={(e) => setCatCommType(e.target.value as any)}
              >
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed (ETB)</option>
              </select>
            </div>
            <div>
              <label className="label adm-set-label">Value</label>
              <input
                type="number"
                min={0}
                className="field"
                value={catCommVal}
                onChange={(e) => setCatCommVal(e.target.value)}
              />
            </div>
            <div>
              <label className="label adm-set-label">Min Price Floor (%)</label>
              <input
                type="number"
                min={1}
                max={100}
                className="field"
                value={catFloorPct}
                onChange={(e) => setCatFloorPct(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-primary adm-set-btn-sm"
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
            >
              Save Category Rule
            </button>
          </div>
        )}
      </div>

      <div className="adm-set-grid-2">
        <div className="adm-panel">
          <h3 className="adm-panel-title">
            <Building2 size={16} className="adm-set-icon-accent" aria-hidden="true" />
            Per-Venue Override &amp; Badges (Tier 1)
          </h3>

          <div className="adm-set-form-grid is-compact">
            <div>
              <label className="label adm-set-label">Select Venue</label>
              <select
                className="field"
                value={selectedVenueId}
                onChange={(e) => setSelectedVenueId(e.target.value)}
              >
                {venues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.area})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label adm-set-label">Cut Type</label>
              <select
                className="field"
                value={venueOverrideCommType}
                onChange={(e) => setVenueOverrideCommType(e.target.value)}
              >
                <option value="">Inherit Category / Global</option>
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed (ETB)</option>
              </select>
            </div>
            <div>
              <label className="label adm-set-label">Cut Value</label>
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
              <label className="label adm-set-label">Min Price Floor (%)</label>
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

          <div className="adm-set-actions">
            <button
              type="button"
              className="btn btn-primary adm-set-btn-sm"
              disabled={!selectedVenueId || busyId === `venue-${selectedVenueId}`}
              onClick={onSaveVenueOverride}
            >
              Save Venue Override
            </button>
            {isSuperAdmin && selectedVenue && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary adm-set-btn-sm"
                  disabled={busyId === `verify-${selectedVenue.id}`}
                  onClick={() =>
                    onToggleVerifyOrBoost(selectedVenue.id, "verify", !selectedVenue.verified)
                  }
                >
                  <BadgeCheck size={13} aria-hidden="true" />{" "}
                  {selectedVenue.verified ? "Remove Verified" : "Verify Venue"}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary adm-set-btn-sm"
                  disabled={busyId === `boost-${selectedVenue.id}`}
                  onClick={() =>
                    onToggleVerifyOrBoost(
                      selectedVenue.id,
                      "boost",
                      selectedVenue.boostStatus !== "boosted"
                    )
                  }
                >
                  <Sparkles size={13} aria-hidden="true" />{" "}
                  {selectedVenue.boostStatus === "boosted" ? "Unboost" : "Boost 30d"}
                </button>
              </>
            )}
          </div>

          {selectedVenue && (
            <div className="adm-set-divider">
              <strong>
                Receiving Accounts for {selectedVenue.name} ({venueReceivingAccounts.length})
              </strong>
              {venueReceivingAccounts.length === 0 ? (
                <p className="adm-set-empty">
                  No receiving accounts configured by this venue yet.
                </p>
              ) : (
                <div className="adm-set-list is-tight">
                  {venueReceivingAccounts.map((a) => (
                    <div key={a.id} className="adm-set-row is-compact">
                      <span>
                        <strong>{a.bankName || a.provider.toUpperCase()}</strong> ·{" "}
                        <code>{a.accountNumber}</code> ({a.accountHolderName})
                        {a.isPrimary ? " · Primary" : ""}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="adm-panel">
          <h3 className="adm-panel-title">
            <Store size={16} className="adm-set-icon-accent" aria-hidden="true" />
            Per-Vendor Commission &amp; Price Floor Override (Tier 1)
          </h3>
          {vendorsList.length === 0 ? (
            <p className="adm-set-empty">No vendors available yet.</p>
          ) : (
            <>
              <div className="adm-set-form-grid is-compact">
                <div>
                  <label className="label adm-set-label">Select Vendor</label>
                  <select
                    className="field"
                    value={selectedVendorId}
                    onChange={(e) => setSelectedVendorId(e.target.value)}
                  >
                    {vendorsList.map((vd) => (
                      <option key={vd.id} value={vd.id}>
                        {vd.name} ({vd.category})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label adm-set-label">Cut Type</label>
                  <select
                    className="field"
                    value={vendorOverrideCommType}
                    onChange={(e) => setVendorOverrideCommType(e.target.value)}
                  >
                    <option value="">Inherit Category / Global</option>
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed (ETB)</option>
                  </select>
                </div>
                <div>
                  <label className="label adm-set-label">Cut Value</label>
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
                  <label className="label adm-set-label">Min Price Floor (%)</label>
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
              <div className="adm-set-actions">
                <button
                  type="button"
                  className="btn btn-primary adm-set-btn-sm"
                  disabled={!selectedVendorId || busyId === `vendor-${selectedVendorId}`}
                  onClick={onSaveVendorOverride}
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
