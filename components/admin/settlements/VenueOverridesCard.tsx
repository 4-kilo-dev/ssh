"use client";

import React from "react";
import { BadgeCheck, Building2, DollarSign, Sparkles } from "lucide-react";
import type { VenueItem, VenuePayoutAccountRecord } from "./types";

interface VenueOverridesCardProps {
  venues: VenueItem[];
  selectedVenue: VenueItem | null;
  selectedVenueId: string;
  setSelectedVenueId: (id: string) => void;
  venueOverrideMode: string;
  setVenueOverrideMode: (v: string) => void;
  venueOverrideCommType: string;
  setVenueOverrideCommType: (v: string) => void;
  venueOverrideCommVal: string;
  setVenueOverrideCommVal: (v: string) => void;
  venuePayoutAccounts: VenuePayoutAccountRecord[];
  subaccountInputs: Record<string, { gatewayProvider: string; gatewaySubaccountId: string }>;
  setSubaccountInputs: React.Dispatch<
    React.SetStateAction<Record<string, { gatewayProvider: string; gatewaySubaccountId: string }>>
  >;
  isSuperAdmin: boolean;
  busyId: string | null;
  onSaveOverride: () => void;
  onGenerateStatement: () => void;
  onToggleVerifyOrBoost: (venueId: string, kind: "verify" | "boost", nextVal: boolean) => void;
  onVerifyPayoutAccount: (acctId: string, verified: boolean) => void;
}

export function VenueOverridesCard({
  venues,
  selectedVenue,
  selectedVenueId,
  setSelectedVenueId,
  venueOverrideMode,
  setVenueOverrideMode,
  venueOverrideCommType,
  setVenueOverrideCommType,
  venueOverrideCommVal,
  setVenueOverrideCommVal,
  venuePayoutAccounts,
  subaccountInputs,
  setSubaccountInputs,
  isSuperAdmin,
  busyId,
  onSaveOverride,
  onGenerateStatement,
  onToggleVerifyOrBoost,
  onVerifyPayoutAccount,
}: VenueOverridesCardProps) {
  return (
    <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
      <h3 style={{ margin: "0 0 12px", fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
        <Building2 size={16} style={{ color: "var(--teal)" }} />
        Per-Venue Settlement Override, Payout Verification &amp; Badges
      </h3>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "10px", marginBottom: "12px" }}>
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
          <label className="label">Settlement Override</label>
          <select className="field" value={venueOverrideMode} onChange={(e) => setVenueOverrideMode(e.target.value)}>
            <option value="">Inherit Global Default</option>
            <option value="platform_collected">Yabota Collects &amp; Routes</option>
            <option value="direct_to_venue">Direct to Venue + Invoice</option>
            <option value="gateway_split">Automated Gateway Split</option>
          </select>
        </div>
        <div>
          <label className="label">Commission Override Type</label>
          <select className="field" value={venueOverrideCommType} onChange={(e) => setVenueOverrideCommType(e.target.value)}>
            <option value="">Inherit Platform Default</option>
            <option value="percentage">Percentage (%)</option>
            <option value="fixed">Fixed (ETB)</option>
          </select>
        </div>
        <div>
          <label className="label">Commission Override Value</label>
          <input
            type="number"
            min={0}
            className="field"
            placeholder="Inherit"
            value={venueOverrideCommVal}
            onChange={(e) => setVenueOverrideCommVal(e.target.value)}
          />
        </div>
      </div>

      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "14px" }}>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!selectedVenueId || busyId === `venue-${selectedVenueId}`}
          onClick={onSaveOverride}
          style={{ fontSize: "12px" }}
        >
          Save Venue Settlement Override
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={!selectedVenueId || busyId === `stmt-gen-${selectedVenueId}`}
          onClick={onGenerateStatement}
          style={{ fontSize: "12px" }}
        >
          <DollarSign size={13} /> Generate Direct Commission Statement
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
              {selectedVenue.verified ? "Remove Verified Badge" : "Grant Verified Badge"}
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
              {selectedVenue.boostStatus === "boosted" ? "Remove Boost" : "Grant 30d Boost"}
            </button>
          </>
        )}
      </div>

      {selectedVenue && (
        <div style={{ paddingTop: "10px", borderTop: "1px dashed var(--line)" }}>
          <strong style={{ fontSize: "13px" }}>
            Payout Accounts for {selectedVenue.name} ({venuePayoutAccounts.length})
          </strong>
          {venuePayoutAccounts.length === 0 ? (
            <p style={{ fontSize: "12px", color: "var(--muted)", margin: "6px 0 0" }}>
              Venue has not added any CBE or Telebirr payout accounts yet.
            </p>
          ) : (
            <div style={{ display: "grid", gap: "8px", marginTop: "8px" }}>
              {venuePayoutAccounts.map((acct) => (
                <div
                  key={acct.id}
                  style={{
                    padding: "10px",
                    borderRadius: "8px",
                    border: "1px solid var(--line)",
                    background: "#fafbf9",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "8px",
                    fontSize: "12px",
                  }}
                >
                  <div>
                    <strong>{acct.provider.toUpperCase()}</strong> · <code>{acct.accountNumber}</code> ({acct.accountHolderName})
                    <span className="pill" style={{ marginLeft: "6px", fontSize: "10px" }}>
                      {acct.verified ? "Verified" : "Unverified"}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                    <select
                      className="field"
                      value={subaccountInputs[acct.id]?.gatewayProvider || "chapa"}
                      onChange={(e) =>
                        setSubaccountInputs({
                          ...subaccountInputs,
                          [acct.id]: {
                            ...(subaccountInputs[acct.id] || { gatewaySubaccountId: "" }),
                            gatewayProvider: e.target.value,
                          },
                        })
                      }
                      style={{ width: "120px", fontSize: "11px", padding: "4px 6px" }}
                    >
                      <option value="chapa">Chapa</option>
                      <option value="arifpay">ArifPay</option>
                      <option value="santimpay">SantimPay</option>
                    </select>
                    <input
                      className="field"
                      placeholder="Split Subaccount ID"
                      value={subaccountInputs[acct.id]?.gatewaySubaccountId || ""}
                      onChange={(e) =>
                        setSubaccountInputs({
                          ...subaccountInputs,
                          [acct.id]: {
                            ...(subaccountInputs[acct.id] || { gatewayProvider: "chapa" }),
                            gatewaySubaccountId: e.target.value,
                          },
                        })
                      }
                      style={{ width: "155px", fontSize: "11px", padding: "4px 6px" }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busyId === acct.id}
                      onClick={() => onVerifyPayoutAccount(acct.id, true)}
                      style={{ fontSize: "11px", padding: "4px 8px" }}
                    >
                      Verify &amp; Save Subaccount
                    </button>
                    {acct.verified && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyId === acct.id}
                        onClick={() => onVerifyPayoutAccount(acct.id, false)}
                        style={{ fontSize: "11px", padding: "4px 8px" }}
                      >
                        Unverify
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
