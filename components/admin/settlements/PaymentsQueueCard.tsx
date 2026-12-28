"use client";

import "@/app/styles/admin-bento.css";
import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, CreditCard, XCircle } from "lucide-react";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";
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
    <div className="adm-set-stack">
      <div className={`adm-panel ${escalations.length > 0 ? "adm-set-panel-danger" : ""}`}>
        <h3 className="adm-panel-title">
          <AlertTriangle size={16} aria-hidden="true" />
          24h Escalations &amp; Disputed Customer Transfers ({escalations.length})
        </h3>
        {escalations.length === 0 ? (
          <p className="adm-set-empty">
            No overdue (&gt;24h) or disputed customer transfers awaiting Ops override.
          </p>
        ) : (
          <div className="adm-set-list">
            {escalations.map((p) => (
              <div key={p.id} className="adm-set-row is-danger">
                <div className="adm-set-row is-flex is-danger">
                  <div>
                    <strong className="adm-mono">ETB {Number(p.amountEtb).toLocaleString()}</strong> (
                    {String(p.provider || p.settlementMode).toUpperCase()}) ·{" "}
                    {p.venueName || "Provider"} · Payer: {p.payerName || "Customer"} (
                    {p.payerPhone || "—"}) · Ref: <code>{p.referenceCode}</code>
                    {p.agreedTotalEtb
                      ? ` · Agreed Total: ETB ${Number(p.agreedTotalEtb).toLocaleString()}`
                      : ""}
                    {p.receiptImageUrl && (
                      <>
                        {" · "}
                        <ReceiptPreviewLink url={p.receiptImageUrl} label="Receipt" />
                      </>
                    )}
                  </div>
                  <div className="adm-set-actions">
                    {p.customerDisputedAt && (
                      <span className="adm-pill adm-pill-danger">CUSTOMER DISPUTED</span>
                    )}
                    {p.verificationDueAt && new Date(p.verificationDueAt).getTime() < nowMs && (
                      <span className="adm-pill adm-pill-warning">&gt;24H OVERDUE</span>
                    )}
                  </div>
                </div>
                {p.customerDisputeReason && (
                  <div className="adm-set-dispute-note">
                    Customer Dispute Reason: <em>{p.customerDisputeReason}</em>
                  </div>
                )}
                <div className="adm-set-inline-input">
                  <input
                    className="field adm-set-field-sm adm-set-inline-grow"
                    value={overrideReasons[p.id] || ""}
                    onChange={(e) =>
                      setOverrideReasons({ ...overrideReasons, [p.id]: e.target.value })
                    }
                    placeholder="Mandatory Ops override reason (sent to both provider and customer)…"
                  />
                  <button
                    type="button"
                    className="btn btn-primary adm-set-btn-sm"
                    disabled={busyId === p.id || !(overrideReasons[p.id] || "").trim()}
                    onClick={() =>
                      onVerifyPayment(p.id, "approve", (overrideReasons[p.id] || "").trim())
                    }
                  >
                    <CheckCircle2 size={13} aria-hidden="true" /> Override &amp; Confirm Paid
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary adm-set-btn-sm adm-set-btn-danger"
                    disabled={busyId === p.id || !(overrideReasons[p.id] || "").trim()}
                    onClick={() =>
                      onVerifyPayment(p.id, "reject", (overrideReasons[p.id] || "").trim())
                    }
                  >
                    <XCircle size={13} aria-hidden="true" /> Override Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="adm-panel">
        <h3 className="adm-panel-title">
          <CreditCard size={16} className="adm-set-icon-accent" aria-hidden="true" />
          Partner Top-Ups, Subscriptions &amp; Payment Ledger ({b2bPending.length} B2B pending ·{" "}
          {pendingCount} total pending)
        </h3>
        {payments.length === 0 ? (
          <p className="adm-set-empty">No payment submissions yet.</p>
        ) : (
          <div className="adm-set-list">
            {payments.slice(0, 25).map((p) => {
              const isCustomerTransfer = CUSTOMER_TRANSFER_PURPOSES.has(p.purpose);
              const needsOverride = isCustomerTransfer && p.status === "pending_verification";
              return (
                <div
                  key={p.id}
                  className={`adm-set-row is-flex ${p.status === "pending_verification" ? "is-warning" : ""}`}
                >
                  <div>
                    <div className="adm-set-actions">
                      <strong className="adm-mono">
                        ETB {Number(p.amountEtb).toLocaleString()}
                      </strong>
                      <span className="adm-pill adm-pill-neutral adm-set-cap">
                        {String(p.purpose).replace(/_/g, " ")}
                      </span>
                      <span className="adm-pill adm-pill-neutral">
                        {String(p.provider || p.settlementMode).toUpperCase()}
                      </span>
                      <span
                        className={`adm-pill ${
                          p.status === "succeeded"
                            ? "adm-pill-success"
                            : p.status === "rejected"
                              ? "adm-pill-danger"
                              : "adm-pill-warning"
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>
                    <div className="adm-set-meta">
                      {p.venueName || "Partner"} · Payer: {p.payerName || "User"} (
                      {p.payerPhone || "—"}) · Ref: <code>{p.referenceCode}</code> · Cut: ETB{" "}
                      {Number(p.platformFeeEtb || 0).toLocaleString()}
                      {p.receiptImageUrl && (
                        <>
                          {" · "}
                          <ReceiptPreviewLink url={p.receiptImageUrl} label="Receipt" />
                        </>
                      )}
                    </div>
                  </div>

                  {p.status === "pending_verification" && !needsOverride && (
                    <div className="adm-set-actions">
                      <button
                        type="button"
                        className="btn btn-primary adm-set-btn-sm"
                        disabled={busyId === p.id}
                        onClick={() => onVerifyPayment(p.id, "approve")}
                      >
                        <CheckCircle2 size={13} aria-hidden="true" /> Verify &amp; Credit
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary adm-set-btn-sm adm-set-btn-danger"
                        disabled={busyId === p.id}
                        onClick={() => onVerifyPayment(p.id, "reject")}
                      >
                        <XCircle size={13} aria-hidden="true" /> Reject
                      </button>
                    </div>
                  )}
                  {needsOverride && (
                    <div className="adm-set-inline-input">
                      <input
                        className="field adm-set-inline-override"
                        value={overrideReasons[p.id] || ""}
                        onChange={(e) =>
                          setOverrideReasons({ ...overrideReasons, [p.id]: e.target.value })
                        }
                        placeholder="Ops override reason…"
                      />
                      <button
                        type="button"
                        className="btn btn-secondary adm-set-btn-sm"
                        disabled={busyId === p.id || !(overrideReasons[p.id] || "").trim()}
                        onClick={() =>
                          onVerifyPayment(p.id, "approve", (overrideReasons[p.id] || "").trim())
                        }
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
