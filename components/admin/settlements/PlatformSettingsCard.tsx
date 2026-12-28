"use client";

import "@/app/styles/admin-bento.css";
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
    <form onSubmit={onSave} className="adm-panel">
      <div className="adm-panel-head">
        <div>
          <h3 className="adm-panel-title">
            <Landmark size={16} className="adm-set-icon-accent" aria-hidden="true" />
            Global Prepaid Credit Policy, Price Floors, Holds &amp; Addis Gathering Accounts
          </h3>
          <p className="adm-panel-sub">
            Unified Direct-to-Provider transfers + Prepaid Commission Credit Wallet. Defaults apply unless overridden by Category Config or Partner Override.
          </p>
        </div>
        {!isSuperAdmin && (
          <span className="adm-pill adm-pill-neutral">Read-Only (Super Admin Only)</span>
        )}
      </div>

      <div className="adm-set-form-grid">
        <div>
          <label className="label adm-set-label">Default Commission Type</label>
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
          <label className="label adm-set-label">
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
          <label className="label adm-set-label">Starter Venue Credit (ETB)</label>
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
          <label className="label adm-set-label">Starter Vendor Credit (ETB)</label>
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
          <label className="label adm-set-label">Low Credit Alert Threshold (ETB)</label>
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
          <label className="label adm-set-label">Relisting Floor (ETB, &gt; 2,000)</label>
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
          <label className="label adm-set-label">Min Credit Top-Up (ETB)</label>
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
          <label className="label adm-set-label">Venue Min Price Floor (%)</label>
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
          <label className="label adm-set-label">Vendor Min Price Floor (%)</label>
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
          <label className="label adm-set-label">Checkout Hold (Minutes)</label>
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
          <label className="label adm-set-label">Verification SLA (Hours)</label>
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
          <label className="label adm-set-label">Onboarding Free Grace (Days)</label>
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
          <label className="label adm-set-label">Annual Venue Fee (ETB)</label>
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
          <label className="label adm-set-label">Annual Vendor Fee (ETB)</label>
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
          <label className="label adm-set-label">
            Boost Price (ETB / {settings.premiumBoostDurationDays}d)
          </label>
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
          <label className="label adm-set-label">Addis Gathering CBE Account Number</label>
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
          <label className="label adm-set-label">Addis Gathering CBE Account Holder</label>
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
          <label className="label adm-set-label">Addis Gathering Telebirr Merchant</label>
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
          <label className="label adm-set-label">Addis Gathering Telebirr Phone</label>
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
        <div className="adm-set-actions is-end">
          <button type="submit" className="btn btn-primary adm-set-btn-sm" disabled={savingSettings}>
            {savingSettings ? "Saving…" : "Save Global Revenue & Credit Policy"}
          </button>
        </div>
      )}
    </form>
  );
}
