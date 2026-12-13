"use client";

import React, { useState } from "react";
import { PhoneCall, PlusCircle, Send } from "lucide-react";
import type { CreditCallQueueEntry } from "./types";

interface CreditCallQueueCardProps {
  queue: CreditCallQueueEntry[];
  busyId: string | null;
  onLogCall: (
    partnerType: "venue" | "vendor",
    partnerId: string,
    notes: string,
    sendReminder: boolean
  ) => void;
  onAdjustCredit: (payload: {
    partnerType: "venue" | "vendor";
    partnerId: string;
    entryType: "admin_reversal" | "admin_adjustment";
    amountEtb: number;
    note: string;
  }) => void;
}

export function CreditCallQueueCard({
  queue,
  busyId,
  onLogCall,
  onAdjustCredit,
}: CreditCallQueueCardProps) {
  const [callNotes, setCallNotes] = useState<Record<string, string>>({});
  const [sendReminders, setSendReminders] = useState<Record<string, boolean>>({});
  const [adjType, setAdjType] = useState<Record<string, "admin_reversal" | "admin_adjustment">>({});
  const [adjAmount, setAdjAmount] = useState<Record<string, string>>({});
  const [adjNote, setAdjNote] = useState<Record<string, string>>({});

  return (
    <div className="card" style={{ padding: "18px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px", display: "grid", gap: "12px" }}>
      <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
        <PhoneCall size={16} style={{ color: "var(--teal)" }} />
        Worker Credit Call Queue &amp; Manual Adjustments ({queue.length} low/delisted partners)
      </h3>

      {queue.length === 0 ? (
        <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>
          All active venues and vendors are above the low-credit threshold.
        </p>
      ) : (
        <div style={{ display: "grid", gap: "10px" }}>
          {queue.map((item) => {
            const key = `${item.partnerType}:${item.partnerId}`;
            return (
              <div
                key={key}
                className={`credit-call-queue-entry ${!item.isCreditListed || item.balanceEtb <= 0 ? "is-delisted" : "is-low-credit"}`}
                style={{
                  padding: "12px",
                  borderRadius: "8px",
                  border: `1px solid ${!item.isCreditListed || item.balanceEtb <= 0 ? "#fecaca" : "#fde68a"}`,
                  background: !item.isCreditListed || item.balanceEtb <= 0 ? "#fef2f2" : "#fffbeb",
                  display: "grid",
                  gap: "10px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "8px", fontSize: "12px" }}>
                  <div>
                    <strong style={{ fontSize: "13px" }}>{item.partnerName}</strong>{" "}
                    <span className="pill" style={{ fontSize: "10px" }}>{item.partnerType}</span>{" "}
                    <span
                      className="pill"
                      style={{
                        fontSize: "10px",
                        fontWeight: 700,
                        background: item.isCreditListed && item.balanceEtb > 0 ? "#fef3c7" : "#fee2e2",
                        color: item.isCreditListed && item.balanceEtb > 0 ? "#92400e" : "#991b1b",
                      }}
                    >
                      {item.isCreditListed && item.balanceEtb > 0 ? "Low Credit" : "Delisted"}
                    </span>
                    <div style={{ marginTop: "4px", color: "var(--muted)" }}>
                      Phone: <strong>{item.contactPhone || "Not on file"}</strong>
                      {item.contactEmail ? ` · ${item.contactEmail}` : ""} · Relisting Floor: ETB{" "}
                      {item.relistingFloorEtb.toLocaleString()}
                      {item.minRequiredTopupEtb > 0 ? ` · Suggested Top-Up: ETB ${item.minRequiredTopupEtb.toLocaleString()}` : ""}
                    </div>
                    {item.lastWorkerCallAt && (
                      <div style={{ marginTop: "2px", fontSize: "11px", color: "var(--muted)" }}>
                        Last Call: {new Date(item.lastWorkerCallAt).toLocaleString()} — {item.workerCallNotes}
                      </div>
                    )}
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: "18px", fontWeight: 800, color: item.balanceEtb <= 0 ? "#b91c1c" : "#b45309" }}>
                      ETB {item.balanceEtb.toLocaleString()}
                    </div>
                  </div>
                </div>

                {/* Log Worker Call + Notify */}
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                  <input
                    className="field"
                    style={{ flex: 1, minWidth: "200px", fontSize: "12px", padding: "5px 8px" }}
                    placeholder="Worker call outcome (e.g. Promised ETB 5,000 top-up via Telebirr today)..."
                    value={callNotes[key] || ""}
                    onChange={(e) => setCallNotes({ ...callNotes, [key]: e.target.value })}
                  />
                  <label style={{ fontSize: "11px", display: "flex", alignItems: "center", gap: "4px" }}>
                    <input
                      type="checkbox"
                      checked={sendReminders[key] ?? true}
                      onChange={(e) => setSendReminders({ ...sendReminders, [key]: e.target.checked })}
                    />
                    Notify Partner
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busyId === `call-${item.partnerId}` || !(callNotes[key] || "").trim()}
                    onClick={() =>
                      onLogCall(
                        item.partnerType,
                        item.partnerId,
                        (callNotes[key] || "").trim(),
                        sendReminders[key] ?? true
                      )
                    }
                    style={{ fontSize: "11px", padding: "5px 10px" }}
                  >
                    <Send size={12} /> Log Call
                  </button>
                </div>

                {/* Admin-Only Credit Reversal / Adjustment */}
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", paddingTop: "8px", borderTop: "1px dashed rgba(0,0,0,0.12)" }}>
                  <select
                    className="field"
                    style={{ width: "160px", fontSize: "11px", padding: "4px 6px" }}
                    value={adjType[key] || "admin_reversal"}
                    onChange={(e) =>
                      setAdjType({
                        ...adjType,
                        [key]: e.target.value as "admin_reversal" | "admin_adjustment",
                      })
                    }
                  >
                    <option value="admin_reversal">Admin Credit Reversal</option>
                    <option value="admin_adjustment">Admin Manual Adjustment</option>
                  </select>
                  <input
                    type="number"
                    className="field"
                    style={{ width: "130px", fontSize: "11px", padding: "4px 6px" }}
                    placeholder="Amount ETB (+/-)"
                    value={adjAmount[key] || ""}
                    onChange={(e) => setAdjAmount({ ...adjAmount, [key]: e.target.value })}
                  />
                  <input
                    className="field"
                    style={{ flex: 1, minWidth: "180px", fontSize: "11px", padding: "4px 6px" }}
                    placeholder="Reason / booking ref for audit..."
                    value={adjNote[key] || ""}
                    onChange={(e) => setAdjNote({ ...adjNote, [key]: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={
                      busyId === `adj-${item.partnerId}` ||
                      !adjAmount[key] ||
                      !(adjNote[key] || "").trim()
                    }
                    onClick={() => {
                      const amt = Number(adjAmount[key]);
                      if (!Number.isFinite(amt) || amt === 0) return;
                      onAdjustCredit({
                        partnerType: item.partnerType,
                        partnerId: item.partnerId,
                        entryType: adjType[key] || "admin_reversal",
                        amountEtb: Math.round(amt),
                        note: (adjNote[key] || "").trim(),
                      });
                    }}
                    style={{ fontSize: "11px", padding: "4px 9px" }}
                  >
                    <PlusCircle size={12} /> Apply Credit Adj
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
