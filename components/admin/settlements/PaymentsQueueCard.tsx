"use client";

import React from "react";
import { CheckCircle2, CreditCard, XCircle } from "lucide-react";
import type { PaymentRecord } from "./types";

interface PaymentsQueueCardProps {
  payments: PaymentRecord[];
  isSuperAdmin: boolean;
  busyId: string | null;
  onSimulateSplit: (paymentId: string) => void;
  onVerifyPayment: (paymentId: string, action: "approve" | "reject") => void;
}

export function PaymentsQueueCard({
  payments,
  isSuperAdmin,
  busyId,
  onSimulateSplit,
  onVerifyPayment,
}: PaymentsQueueCardProps) {
  const pendingCount = payments.filter((p) => p.status === "pending_verification").length;

  return (
    <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
      <h3 style={{ margin: "0 0 10px", fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
        <CreditCard size={16} style={{ color: "var(--teal)" }} />
        Inbound Payments &amp; Verification Queue ({pendingCount} pending · {payments.length} total)
      </h3>
      {payments.length === 0 ? (
        <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>No payment submissions yet.</p>
      ) : (
        <div style={{ display: "grid", gap: "10px" }}>
          {payments.slice(0, 20).map((p) => (
            <div
              key={p.id}
              style={{
                padding: "12px",
                borderRadius: "8px",
                border: "1px solid var(--line)",
                background: p.status === "pending_verification" ? "#fffbeb" : "#fafbf9",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "10px",
              }}
            >
              <div style={{ fontSize: "12px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <strong>ETB {Number(p.amountEtb).toLocaleString()}</strong>
                  <span className="pill" style={{ fontSize: "10px" }}>{p.purpose}</span>
                  <span className="pill" style={{ fontSize: "10px" }}>{p.settlementMode}</span>
                  <span className="pill" style={{ fontSize: "10px" }}>{p.status}</span>
                </div>
                <div style={{ color: "var(--muted)", marginTop: "4px" }}>
                  {p.venueName || "Platform"} · Payer: {p.payerName || "User"} ({p.payerPhone || "—"}) · Ref:{" "}
                  <code>{p.referenceCode}</code> · Fee: ETB {Number(p.platformFeeEtb).toLocaleString()}
                </div>
              </div>

              {p.status === "pending_verification" && (
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  {p.collector === "gateway" ? (
                    isSuperAdmin && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busyId === p.id}
                        onClick={() => onSimulateSplit(p.id)}
                        style={{ fontSize: "11px", padding: "5px 10px" }}
                      >
                        Simulate Signed Split Webhook
                      </button>
                    )
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busyId === p.id}
                        onClick={() => onVerifyPayment(p.id, "approve")}
                        style={{ fontSize: "11px", padding: "5px 10px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                      >
                        <CheckCircle2 size={13} /> Verify &amp; Settle
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyId === p.id}
                        onClick={() => onVerifyPayment(p.id, "reject")}
                        style={{ fontSize: "11px", padding: "5px 10px", color: "#b91c1c" }}
                      >
                        <XCircle size={13} /> Reject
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
