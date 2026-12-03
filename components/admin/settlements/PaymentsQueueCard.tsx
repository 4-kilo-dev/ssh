"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, CreditCard, ExternalLink, XCircle } from "lucide-react";
import type { PaymentRecord } from "./types";

interface PaymentsQueueCardProps {
  payments: PaymentRecord[];
  busyId: string | null;
  onVerifyPayment: (
    paymentId: string,
    action: "approve" | "reject",
    overrideReason?: string
  ) => void;
}

const CUSTOMER_TRANSFER_PURPOSES = new Set([
  "booking_deposit",
  "booking_balance",
  "booking_full",
  "vendor_deal_payment",
]);

export function PaymentsQueueCard({
  payments,
  busyId,
  onVerifyPayment,
}: PaymentsQueueCardProps) {
  const [overrideReasons, setOverrideReasons] = useState<Record<string, string>>({});

  const nowMs = Date.now();
  const isEscalated = (p: PaymentRecord) =>
    p.status === "pending_verification" &&
    (Boolean(p.customerDisputedAt) ||
      Boolean(p.escalatedToOpsAt) ||
      (p.verificationDueAt ? new Date(p.verificationDueAt).getTime() < nowMs : false));

  const escalations = payments.filter(isEscalated);
  const b2bPending = payments.filter(
    (p) => p.status === "pending_verification" && !CUSTOMER_TRANSFER_PURPOSES.has(p.purpose)
  );
  const pendingCount = payments.filter((p) => p.status === "pending_verification").length;

  return (
    <div style={{ display: "grid", gap: "16px" }}>
      {/* 24h SLA Overdue & Customer-Disputed Escalations */}
      <div className="card" style={{ padding: "18px", background: "#fff", border: `1px solid ${escalations.length > 0 ? "#fca5a5" : "var(--line)"}`, borderRadius: "10px" }}>
        <h3 style={{ margin: "0 0 10px", fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px", color: escalations.length > 0 ? "#991b1b" : "inherit" }}>
          <AlertTriangle size={16} />
          24h Escalations &amp; Disputed Customer Transfers ({escalations.length})
        </h3>
        {escalations.length === 0 ? (
          <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>
            No overdue (&gt;24h) or disputed customer transfers awaiting Ops override.
          </p>
        ) : (
          <div style={{ display: "grid", gap: "10px" }}>
            {escalations.map((p) => (
              <div
                key={p.id}
                style={{
                  padding: "12px",
                  borderRadius: "8px",
                  border: "1px solid #fecaca",
                  background: "#fef2f2",
                  display: "grid",
                  gap: "8px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", fontSize: "12px" }}>
                  <div>
                    <strong>ETB {Number(p.amountEtb).toLocaleString()}</strong> ({String(p.provider || p.settlementMode).toUpperCase()}) ·{" "}
                    {p.venueName || "Provider"} · Payer: {p.payerName || "Customer"} ({p.payerPhone || "—"}) · Ref:{" "}
                    <code>{p.referenceCode}</code>
                    {p.agreedTotalEtb ? ` · Agreed Total: ETB ${Number(p.agreedTotalEtb).toLocaleString()}` : ""}
                    {p.receiptImageUrl && (
                      <>
                        {" · "}
                        <a href={p.receiptImageUrl} target="_blank" rel="noreferrer" style={{ color: "var(--teal-dark)", fontWeight: 600 }}>
                          Receipt <ExternalLink size={11} style={{ display: "inline" }} />
                        </a>
                      </>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: "6px" }}>
                    {p.customerDisputedAt && (
                      <span className="pill" style={{ background: "#fee2e2", color: "#991b1b", fontSize: "10px", fontWeight: 700 }}>
                        CUSTOMER DISPUTED
                      </span>
                    )}
                    {p.verificationDueAt && new Date(p.verificationDueAt).getTime() < nowMs && (
                      <span className="pill" style={{ background: "#fef3c7", color: "#92400e", fontSize: "10px", fontWeight: 700 }}>
                        &gt;24H OVERDUE
                      </span>
                    )}
                  </div>
                </div>
                {p.customerDisputeReason && (
                  <div style={{ fontSize: "12px", color: "#7f1d1d" }}>
                    Customer Dispute Reason: <em>{p.customerDisputeReason}</em>
                  </div>
                )}
                <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                  <input
                    className="field"
                    style={{ flex: 1, minWidth: "240px", fontSize: "12px" }}
                    value={overrideReasons[p.id] || ""}
                    onChange={(e) => setOverrideReasons({ ...overrideReasons, [p.id]: e.target.value })}
                    placeholder="Mandatory Ops override reason (sent to both provider and customer)..."
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busyId === p.id || !(overrideReasons[p.id] || "").trim()}
                    onClick={() => onVerifyPayment(p.id, "approve", (overrideReasons[p.id] || "").trim())}
                    style={{ fontSize: "11px", padding: "5px 10px" }}
                  >
                    <CheckCircle2 size={13} /> Override &amp; Confirm Paid
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busyId === p.id || !(overrideReasons[p.id] || "").trim()}
                    onClick={() => onVerifyPayment(p.id, "reject", (overrideReasons[p.id] || "").trim())}
                    style={{ fontSize: "11px", padding: "5px 10px", color: "#b91c1c" }}
                  >
                    <XCircle size={13} /> Override Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Partner B2B & Inbound Payments Queue */}
      <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
        <h3 style={{ margin: "0 0 10px", fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
          <CreditCard size={16} style={{ color: "var(--teal)" }} />
          Partner Top-Ups, Subscriptions &amp; Payment Ledger ({b2bPending.length} B2B pending · {pendingCount} total pending)
        </h3>
        {payments.length === 0 ? (
          <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>No payment submissions yet.</p>
        ) : (
          <div style={{ display: "grid", gap: "10px" }}>
            {payments.slice(0, 25).map((p) => {
              const isCustomerTransfer = CUSTOMER_TRANSFER_PURPOSES.has(p.purpose);
              const needsOverride = isCustomerTransfer && p.status === "pending_verification";
              return (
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
                      <span className="pill" style={{ fontSize: "10px" }}>{String(p.purpose).replace(/_/g, " ")}</span>
                      <span className="pill" style={{ fontSize: "10px" }}>{String(p.provider || p.settlementMode).toUpperCase()}</span>
                      <span className="pill" style={{ fontSize: "10px" }}>{p.status}</span>
                    </div>
                    <div style={{ color: "var(--muted)", marginTop: "4px" }}>
                      {p.venueName || "Partner"} · Payer: {p.payerName || "User"} ({p.payerPhone || "—"}) · Ref:{" "}
                      <code>{p.referenceCode}</code> · Cut: ETB {Number(p.platformFeeEtb || 0).toLocaleString()}
                      {p.receiptImageUrl && (
                        <>
                          {" · "}
                          <a href={p.receiptImageUrl} target="_blank" rel="noreferrer" style={{ color: "var(--teal-dark)" }}>
                            Receipt <ExternalLink size={10} style={{ display: "inline" }} />
                          </a>
                        </>
                      )}
                    </div>
                  </div>

                  {p.status === "pending_verification" && !needsOverride && (
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busyId === p.id}
                        onClick={() => onVerifyPayment(p.id, "approve")}
                        style={{ fontSize: "11px", padding: "5px 10px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                      >
                        <CheckCircle2 size={13} /> Verify &amp; Credit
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
                    </div>
                  )}
                  {needsOverride && (
                    <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                      <input
                        className="field"
                        style={{ width: "200px", fontSize: "11px", padding: "4px 8px" }}
                        value={overrideReasons[p.id] || ""}
                        onChange={(e) => setOverrideReasons({ ...overrideReasons, [p.id]: e.target.value })}
                        placeholder="Ops override reason..."
                      />
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyId === p.id || !(overrideReasons[p.id] || "").trim()}
                        onClick={() => onVerifyPayment(p.id, "approve", (overrideReasons[p.id] || "").trim())}
                        style={{ fontSize: "11px", padding: "4px 8px" }}
                      >
                        Ops Confirm
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
