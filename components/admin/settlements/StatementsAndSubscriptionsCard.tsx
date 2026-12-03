"use client";

import React from "react";
import { ShieldCheck } from "lucide-react";
import type { SubscriptionRecord, VenueItem } from "./types";

interface StatementsAndSubscriptionsCardProps {
  subscriptions: SubscriptionRecord[];
  selectedVenue: VenueItem | null;
  isSuperAdmin: boolean;
  busyId: string | null;
  onSubscriptionStatusChange: (
    partnerType: "venue" | "vendor",
    partnerId: string,
    status: "onboarding_grace" | "active" | "past_due" | "suspended"
  ) => void;
}

export function StatementsAndSubscriptionsCard({
  subscriptions,
  selectedVenue,
  isSuperAdmin,
  busyId,
  onSubscriptionStatusChange,
}: StatementsAndSubscriptionsCardProps) {
  return (
    <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px", display: "grid", gap: "12px" }}>
      <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
        <ShieldCheck size={16} style={{ color: "var(--teal)" }} />
        Partner Annual Subscriptions &amp; Hard-Lock Controls ({subscriptions.length})
      </h3>

      {selectedVenue && (
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center", padding: "8px 10px", background: "var(--paper)", borderRadius: "8px", border: "1px solid var(--line)" }}>
          <span style={{ fontSize: "12px", color: "var(--muted)" }}>
            Quick Set for <strong>{selectedVenue.name}</strong>:
          </span>
          {(
            [
              "onboarding_grace",
              "past_due",
              ...(isSuperAdmin ? (["active", "suspended"] as const) : []),
            ] as const
          ).map((st) => (
            <button
              key={st}
              type="button"
              className="btn btn-secondary"
              disabled={busyId === `sub-${selectedVenue.id}`}
              onClick={() => onSubscriptionStatusChange("venue", selectedVenue.id, st)}
              style={{ fontSize: "11px", padding: "4px 8px" }}
            >
              {st.replace(/_/g, " ")}
            </button>
          ))}
        </div>
      )}

      {subscriptions.length === 0 ? (
        <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>No subscriptions initialized yet.</p>
      ) : (
        <div style={{ display: "grid", gap: "8px" }}>
          {subscriptions.map((sub) => (
            <div
              key={sub.id}
              style={{
                padding: "10px 12px",
                borderRadius: "8px",
                border: `1px solid ${sub.isLocked ? "#fecaca" : "var(--line)"}`,
                background: sub.isLocked ? "#fef2f2" : "#fafbf9",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                fontSize: "12px",
              }}
            >
              <div>
                <strong>{sub.partnerName}</strong> ({sub.partnerType}) · Status:{" "}
                <strong style={{ color: sub.isLocked ? "#b91c1c" : "var(--teal-dark)" }}>
                  {(sub.effectiveStatus || sub.status).replace(/_/g, " ")}
                </strong>
                {sub.isLocked ? " [LOCKED]" : ""} · Fee: ETB {Number(sub.annualFeeEtb).toLocaleString()} · Ends:{" "}
                {new Date(sub.currentPeriodEnd).toLocaleDateString()}
              </div>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {(
                  [
                    "onboarding_grace",
                    "past_due",
                    ...(isSuperAdmin ? (["active", "suspended"] as const) : []),
                  ] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className="btn btn-secondary"
                    disabled={busyId === `sub-${sub.partnerId}`}
                    onClick={() => onSubscriptionStatusChange(sub.partnerType, sub.partnerId, st)}
                    style={{ fontSize: "10px", padding: "3px 7px" }}
                  >
                    {st.replace(/_/g, " ")}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
