"use client";

import "@/app/styles/admin-bento.css";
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
    <div className="adm-panel">
      <h3 className="adm-panel-title">
        <PhoneCall size={16} className="adm-set-icon-accent" aria-hidden="true" />
        Worker Credit Call Queue &amp; Manual Adjustments ({queue.length} low/delisted partners)
      </h3>

      {queue.length === 0 ? (
        <p className="adm-set-empty">
          All active venues and vendors are above the low-credit threshold.
        </p>
      ) : (
        <div className="adm-set-list">
          {queue.map((item) => {
            const key = `${item.partnerType}:${item.partnerId}`;
            const isDelisted = !item.isCreditListed || item.balanceEtb <= 0;
            return (
              <div
                key={key}
                className={`credit-call-queue-entry adm-set-row ${
                  isDelisted ? "is-delisted is-danger" : "is-low-credit is-warning"
                }`}
              >
                <div className="adm-set-row is-flex-top">
                  <div>
                    <div className="adm-set-actions">
                      <strong className="adm-set-title-lg">{item.partnerName}</strong>
                      <span className="adm-pill adm-pill-neutral adm-set-cap">
                        {item.partnerType}
                      </span>
                      <span
                        className={`adm-pill ${isDelisted ? "adm-pill-danger" : "adm-pill-warning"}`}
                      >
                        {isDelisted ? "Delisted" : "Low Credit"}
                      </span>
                    </div>
                    <div className="adm-set-meta">
                      Phone: <strong>{item.contactPhone || "Not on file"}</strong>
                      {item.contactEmail ? ` · ${item.contactEmail}` : ""} · Relisting Floor: ETB{" "}
                      {item.relistingFloorEtb.toLocaleString()}
                      {item.minRequiredTopupEtb > 0
                        ? ` · Suggested Top-Up: ETB ${item.minRequiredTopupEtb.toLocaleString()}`
                        : ""}
                    </div>
                    {item.lastWorkerCallAt && (
                      <div className="adm-set-meta-sm">
                        Last Call: {new Date(item.lastWorkerCallAt).toLocaleString()} —{" "}
                        {item.workerCallNotes}
                      </div>
                    )}
                  </div>
                  <div
                    className={`adm-set-balance adm-mono ${
                      item.balanceEtb <= 0 ? "is-danger" : "is-warning"
                    }`}
                  >
                    ETB {item.balanceEtb.toLocaleString()}
                  </div>
                </div>

                <div className="adm-set-inline-input">
                  <input
                    className="field adm-set-field-sm adm-set-inline-grow"
                    placeholder="Worker call outcome (e.g. Promised ETB 5,000 top-up via Telebirr today)…"
                    value={callNotes[key] || ""}
                    onChange={(e) => setCallNotes({ ...callNotes, [key]: e.target.value })}
                  />
                  <label className="adm-set-check-label">
                    <input
                      type="checkbox"
                      checked={sendReminders[key] ?? true}
                      onChange={(e) =>
                        setSendReminders({ ...sendReminders, [key]: e.target.checked })
                      }
                    />
                    Notify Partner
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary adm-set-btn-sm"
                    disabled={busyId === `call-${item.partnerId}` || !(callNotes[key] || "").trim()}
                    onClick={() =>
                      onLogCall(
                        item.partnerType,
                        item.partnerId,
                        (callNotes[key] || "").trim(),
                        sendReminders[key] ?? true
                      )
                    }
                  >
                    <Send size={12} aria-hidden="true" /> Log Call
                  </button>
                </div>

                <div className="adm-set-divider">
                  <div className="adm-set-inline-input">
                    <select
                      className="field adm-set-field-sm adm-set-inline-md"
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
                      className="field adm-set-field-sm adm-set-inline-sm"
                      placeholder="Amount ETB (+/-)"
                      value={adjAmount[key] || ""}
                      onChange={(e) => setAdjAmount({ ...adjAmount, [key]: e.target.value })}
                    />
                    <input
                      className="field adm-set-field-sm adm-set-inline-grow"
                      placeholder="Reason / booking ref for audit…"
                      value={adjNote[key] || ""}
                      onChange={(e) => setAdjNote({ ...adjNote, [key]: e.target.value })}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary adm-set-btn-sm"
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
                    >
                      <PlusCircle size={12} aria-hidden="true" /> Apply Credit Adj
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
