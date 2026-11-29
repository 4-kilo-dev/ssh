"use client";

import React from "react";
import { Landmark } from "lucide-react";
import type { SettlementSettingsRecord } from "./types";

interface PlatformSettingsCardProps {
  settings: SettlementSettingsRecord;
  setSettings: React.Dispatch<React.SetStateAction<SettlementSettingsRecord | null>>;
  isSuperAdmin: boolean;
  savingSettings: boolean;
  onSave: (e: React.FormEvent) => void;
}

export function PlatformSettingsCard({
  settings,
  setSettings,
  isSuperAdmin,
  savingSettings,
  onSave,
}: PlatformSettingsCardProps) {
  return (
    <form
      onSubmit={onSave}
      className="card"
      style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
            <Landmark size={16} style={{ color: "var(--teal)" }} />
            Platform Settlement Mode, Commission &amp; Collection Accounts
          </h3>
          <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--muted)" }}>
            Default settlement applies to every venue without an explicit per-venue override.
          </p>
        </div>
        {!isSuperAdmin && (
          <span className="pill" style={{ fontSize: "11px", background: "#f1f5f9", color: "#475569" }}>
            Read-Only (Super Admin Only)
          </span>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "12px" }}>
        <div>
          <label className="label">Default Settlement Mode</label>
          <select
            className="field"
            disabled={!isSuperAdmin}
            value={settings.defaultSettlementMode}
            onChange={(e) => setSettings({ ...settings, defaultSettlementMode: e.target.value })}
          >
            <option value="platform_collected">1. Yabota Collects &amp; Routes (Escrow)</option>
            <option value="direct_to_venue">2. Direct to Venue + Statements</option>
            <option value="gateway_split">3. Automated Gateway Split</option>
          </select>
        </div>
        <div>
          <label className="label">Commission Type</label>
          <select
            className="field"
            disabled={!isSuperAdmin}
            value={settings.defaultCommissionType}
            onChange={(e) => setSettings({ ...settings, defaultCommissionType: e.target.value })}
          >
            <option value="percentage">Percentage (%)</option>
            <option value="fixed">Fixed Flat Fee (ETB)</option>
          </select>
        </div>
        <div>
          <label className="label">
            Commission Value ({settings.defaultCommissionType === "percentage" ? "%" : "ETB"})
          </label>
          <input
            type="number"
            min={0}
            className="field"
            disabled={!isSuperAdmin}
            value={settings.defaultCommissionValue}
            onChange={(e) =>
              setSettings({ ...settings, defaultCommissionValue: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <label className="label">Commission Basis</label>
          <select
            className="field"
            disabled={!isSuperAdmin}
            value={settings.defaultCommissionBasis}
            onChange={(e) => setSettings({ ...settings, defaultCommissionBasis: e.target.value })}
          >
            <option value="payment">Per Deposit / Payment</option>
            <option value="subtotal">Full Booking Subtotal</option>
          </select>
        </div>
        <div>
          <label className="label">Annual Venue Fee (ETB)</label>
          <input
            type="number"
            min={0}
            className="field"
            disabled={!isSuperAdmin}
            value={settings.annualVenueSubscriptionEtb}
            onChange={(e) =>
              setSettings({ ...settings, annualVenueSubscriptionEtb: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <label className="label">Annual Vendor Fee (ETB)</label>
          <input
            type="number"
            min={0}
            className="field"
            disabled={!isSuperAdmin}
            value={settings.annualVendorSubscriptionEtb}
            onChange={(e) =>
              setSettings({ ...settings, annualVendorSubscriptionEtb: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <label className="label">Boost Price (ETB / {settings.premiumBoostDurationDays}d)</label>
          <input
            type="number"
            min={0}
            className="field"
            disabled={!isSuperAdmin}
            value={settings.premiumBoostPriceEtb}
            onChange={(e) =>
              setSettings({ ...settings, premiumBoostPriceEtb: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <label className="label">Yabota CBE Account Number</label>
          <input
            className="field"
            disabled={!isSuperAdmin}
            value={settings.platformCbeAccountNumber}
            onChange={(e) =>
              setSettings({ ...settings, platformCbeAccountNumber: e.target.value })
            }
          />
        </div>
        <div>
          <label className="label">Yabota CBE Account Holder</label>
          <input
            className="field"
            disabled={!isSuperAdmin}
            value={settings.platformCbeAccountHolder}
            onChange={(e) =>
              setSettings({ ...settings, platformCbeAccountHolder: e.target.value })
            }
          />
        </div>
        <div>
          <label className="label">Yabota Telebirr Merchant</label>
          <input
            className="field"
            disabled={!isSuperAdmin}
            value={settings.platformTelebirrMerchantCode}
            onChange={(e) =>
              setSettings({ ...settings, platformTelebirrMerchantCode: e.target.value })
            }
          />
        </div>
        <div>
          <label className="label">Yabota Telebirr Phone</label>
          <input
            className="field"
            disabled={!isSuperAdmin}
            value={settings.platformTelebirrPhone}
            onChange={(e) =>
              setSettings({ ...settings, platformTelebirrPhone: e.target.value })
            }
          />
        </div>
      </div>

      {isSuperAdmin && (
        <div style={{ marginTop: "12px", display: "flex", justifyContent: "flex-end" }}>
          <button type="submit" className="btn btn-primary" disabled={savingSettings} style={{ fontSize: "12px" }}>
            {savingSettings ? "Saving..." : "Save Global Settlement Policy"}
          </button>
        </div>
      )}
    </form>
  );
}
