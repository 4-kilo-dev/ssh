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
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "8px" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
            <Landmark size={16} style={{ color: "var(--teal)" }} />
            Global Prepaid Credit Policy, Price Floors, Holds &amp; Yabota Accounts
          </h3>
          <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--muted)" }}>
            Unified Direct-to-Provider transfers + Prepaid Commission Credit Wallet. Defaults apply unless overridden by Category Config or Partner Override.
          </p>
        </div>
        {!isSuperAdmin && (
          <span className="pill" style={{ fontSize: "11px", background: "#f1f5f9", color: "#475569" }}>
            Read-Only (Super Admin Only)
          </span>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))", gap: "12px" }}>
        <div>
          <label className="label">Default Commission Type</label>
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
            Default Cut ({settings.defaultCommissionType === "percentage" ? "%" : "ETB"})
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
          <label className="label">Starter Venue Credit (ETB)</label>
          <input
            type="number"
            min={0}
            className="field"
            disabled={!isSuperAdmin}
            value={settings.initialVenueCreditEtb}
            onChange={(e) =>
              setSettings({ ...settings, initialVenueCreditEtb: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <label className="label">Starter Vendor Credit (ETB)</label>
          <input
            type="number"
            min={0}
            className="field"
            disabled={!isSuperAdmin}
            value={settings.initialVendorCreditEtb}
            onChange={(e) =>
              setSettings({ ...settings, initialVendorCreditEtb: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <label className="label">Low Credit Alert Threshold (ETB)</label>
          <input
            type="number"
            min={0}
            className="field"
            disabled={!isSuperAdmin}
            value={settings.lowCreditThresholdEtb}
            onChange={(e) =>
              setSettings({ ...settings, lowCreditThresholdEtb: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <label className="label">Relisting Floor (ETB, &gt; 2,000)</label>
          <input
            type="number"
            min={2001}
            className="field"
            disabled={!isSuperAdmin}
            value={settings.relistingFloorEtb}
            onChange={(e) =>
              setSettings({ ...settings, relistingFloorEtb: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <label className="label">Min Credit Top-Up (ETB)</label>
          <input
            type="number"
            min={1}
            className="field"
            disabled={!isSuperAdmin}
            value={settings.minCreditTopupEtb}
            onChange={(e) =>
              setSettings({ ...settings, minCreditTopupEtb: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <label className="label">Venue Min Price Floor (%)</label>
          <input
            type="number"
            min={1}
            max={100}
            className="field"
            disabled={!isSuperAdmin}
            value={settings.venueMinPriceFloorPct}
            onChange={(e) =>
              setSettings({ ...settings, venueMinPriceFloorPct: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <label className="label">Vendor Min Price Floor (%)</label>
          <input
            type="number"
            min={1}
            max={100}
            className="field"
            disabled={!isSuperAdmin}
            value={settings.vendorMinPriceFloorPct}
            onChange={(e) =>
              setSettings({ ...settings, vendorMinPriceFloorPct: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <label className="label">Checkout Hold (Minutes)</label>
          <input
            type="number"
            min={1}
            max={120}
            className="field"
            disabled={!isSuperAdmin}
            value={settings.checkoutHoldMinutes}
            onChange={(e) =>
              setSettings({ ...settings, checkoutHoldMinutes: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <label className="label">Verification SLA (Hours)</label>
          <input
            type="number"
            min={1}
            max={168}
            className="field"
            disabled={!isSuperAdmin}
            value={settings.paymentVerificationSlaHours}
            onChange={(e) =>
              setSettings({ ...settings, paymentVerificationSlaHours: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <label className="label">Onboarding Free Grace (Days)</label>
          <input
            type="number"
            min={0}
            max={730}
            className="field"
            disabled={!isSuperAdmin}
            value={settings.onboardingGraceDays}
            onChange={(e) =>
              setSettings({ ...settings, onboardingGraceDays: Number(e.target.value) })
            }
          />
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
            {savingSettings ? "Saving..." : "Save Global Revenue & Credit Policy"}
          </button>
        </div>
      )}
    </form>
  );
}
