"use client";

import React from "react";
import { ShieldCheck } from "lucide-react";
import type { StatementRecord, SubscriptionRecord, VenueItem } from "./types";

interface StatementsAndSubscriptionsCardProps {
  statements: StatementRecord[];
  subscriptions: SubscriptionRecord[];
  selectedVenue: VenueItem | null;
  isSuperAdmin: boolean;
  busyId: string | null;
  onWaiveStatement: (statementId: string) => void;
  onSubscriptionStatusChange: (
    partnerType: "venue" | "vendor",
    partnerId: string,
    status: "onboarding_grace" | "active" | "past_due" | "suspended"
  ) => void;
}

export function StatementsAndSubscriptionsCard({
  statements,
  subscriptions,
  selectedVenue,
  isSuperAdmin,
  busyId,
  onWaiveStatement,
  onSubscriptionStatusChange,
}: StatementsAndSubscriptionsCardProps) {
  return (
    <div className="kpi-grid-2">
      <div className="card" style={{ padding: "16px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
        <h3 style={{ margin: "0 0 10px", fontSize: "15px", fontWeight: 600 }}>
          Direct-to-Venue &amp; Vendor Fee Statements ({statements.length})
        </h3>
        {statements.length === 0 ? (
          <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>No fee statements issued yet.</p>
        ) : (
          <div style={{ display: "grid", gap: "8px" }}>
            {statements.map((st) => (
              <div
                key={st.id}
                style={{
                  padding: "10px",
                  border: "1px solid var(--line)",
                  borderRadius: "8px",
                  fontSize: "12px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <div>
                  <strong>{st.partnerName}</strong> ({st.partnerType}) ·{" "}
                  <strong>ETB {Number(st.totalAmountEtb).toLocaleString()}</strong>
                  <div style={{ color: "var(--muted)" }}>
                    Status: {st.status} · Paid: ETB {Number(st.paidAmountEtb).toLocaleString()}
                  </div>
                </div>
                {isSuperAdmin && st.status !== "paid" && st.status !== "waived" && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => onWaiveStatement(st.id)}
                    style={{ fontSize: "11px", padding: "4px 8px" }}
                  >
                    Waive
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card" style={{ padding: "16px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
        <h3 style={{ margin: "0 0 10px", fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
          <ShieldCheck size={16} style={{ color: "var(--teal)" }} />
          Partner Annual Subscriptions ({subscriptions.length})
        </h3>
        {selectedVenue && (
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "10px" }}>
            <span style={{ fontSize: "11px", color: "var(--muted)", alignSelf: "center" }}>
              Quick Set ({selectedVenue.name}):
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
                  style={{ fontSize: "10px", padding: "3px 7px" }}
                >
                  {st}
                </button>
              )
            )}
          </div>
        )}
        {subscriptions.length === 0 ? (
          <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>
            No explicit subscription records yet (partners start visible until suspended).
          </p>
        ) : (
          <div style={{ display: "grid", gap: "8px" }}>
            {subscriptions.map((sub) => (
              <div
                key={sub.id}
                style={{
                  padding: "10px",
                  border: "1px solid var(--line)",
                  borderRadius: "8px",
                  fontSize: "12px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <div>
                  <strong>{sub.partnerName}</strong> ({sub.partnerType}) ·{" "}
                  <span className="pill" style={{ fontSize: "10px" }}>{sub.status}</span>
                  <div style={{ color: "var(--muted)" }}>
                    ETB {Number(sub.annualFeeEtb).toLocaleString()} · Ends{" "}
                    {new Date(sub.currentPeriodEnd).toLocaleDateString()}
                  </div>
                </div>
                {isSuperAdmin && sub.status !== "suspended" && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => onSubscriptionStatusChange(sub.partnerType, sub.partnerId, "suspended")}
                    style={{ fontSize: "11px", padding: "4px 8px", color: "#b91c1c" }}
                  >
                    Suspend
                  </button>
                )}
                {isSuperAdmin && sub.status === "suspended" && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onSubscriptionStatusChange(sub.partnerType, sub.partnerId, "active")}
                    style={{ fontSize: "11px", padding: "4px 8px" }}
                  >
                    Restore Active
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
