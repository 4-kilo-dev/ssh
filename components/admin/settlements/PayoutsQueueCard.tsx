"use client";

import React from "react";
import { ArrowRightLeft } from "lucide-react";
import type { PayoutRecord } from "./types";

interface PayoutsQueueCardProps {
  payouts: PayoutRecord[];
  isSuperAdmin: boolean;
  busyId: string | null;
  payoutRefInputs: Record<string, string>;
  setPayoutRefInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onDisbursePayout: (payoutId: string, status: "processing" | "paid") => void;
}

export function PayoutsQueueCard({
  payouts,
  isSuperAdmin,
  busyId,
  payoutRefInputs,
  setPayoutRefInputs,
  onDisbursePayout,
}: PayoutsQueueCardProps) {
  const pendingCount = payouts.filter(
    (p) => p.status === "pending_payout" || p.status === "processing"
  ).length;

  return (
    <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
      <h3 style={{ margin: "0 0 10px", fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
        <ArrowRightLeft size={16} style={{ color: "var(--teal)" }} />
        Venue Payouts Queue ({pendingCount} waiting disbursement · {payouts.length} total)
      </h3>
      {payouts.length === 0 ? (
        <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>
          No venue payouts queued yet. Approving a platform-collected booking deposit automatically creates one here.
        </p>
      ) : (
        <div style={{ display: "grid", gap: "10px" }}>
          {payouts.map((po) => (
            <div
              key={po.id}
              style={{
                padding: "12px",
                borderRadius: "8px",
                border: "1px solid var(--line)",
                background: "#fafbf9",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "10px",
              }}
            >
              <div style={{ fontSize: "12px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <strong>{po.venueName}</strong>
                  <span className="pill" style={{ fontSize: "10px" }}>{po.status}</span>
                  <span>
                    Gross ETB {Number(po.grossCollectedEtb).toLocaleString()} − Comm ETB{" "}
                    {Number(po.commissionWithheldEtb).toLocaleString()} ={" "}
                    <strong>Net ETB {Number(po.netPayoutEtb).toLocaleString()}</strong>
                  </span>
                </div>
                <div style={{ color: "var(--muted)", marginTop: "4px" }}>
                  Destination:{" "}
                  {po.destinationAccount
                    ? `${po.destinationAccount.provider.toUpperCase()} ${po.destinationAccount.accountNumber} (${po.destinationAccount.accountHolderName})`
                    : "No payout account on file"}
                  {po.transferReference ? ` · Transfer Ref: ${po.transferReference}` : ""}
                </div>
              </div>

              {(po.status === "pending_payout" || po.status === "processing") && (
                <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                  {po.status === "pending_payout" && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busyId === po.id}
                      onClick={() => onDisbursePayout(po.id, "processing")}
                      style={{ fontSize: "11px", padding: "5px 9px" }}
                    >
                      Mark Processing
                    </button>
                  )}
                  {isSuperAdmin && (
                    <>
                      <input
                        className="field"
                        placeholder="Outbound CBE FT / Telebirr Ref"
                        value={payoutRefInputs[po.id] ?? ""}
                        onChange={(e) =>
                          setPayoutRefInputs({ ...payoutRefInputs, [po.id]: e.target.value })
                        }
                        style={{ width: "185px", fontSize: "11px", padding: "5px 8px" }}
                      />
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busyId === po.id}
                        onClick={() => onDisbursePayout(po.id, "paid")}
                        style={{ fontSize: "11px", padding: "5px 10px" }}
                      >
                        Mark Paid
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
