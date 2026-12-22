"use client";

import React from "react";
import { CheckCircle2 } from "lucide-react";
import type { SupportTicketItem } from "./types";

interface AdminTicketsTabProps {
  tickets: SupportTicketItem[];
  ticketsLoading: boolean;
  ticketsError: boolean;
  ticketStatusFilter: string;
  openTicketsCount: number;
  inProgressTicketsCount: number;
  editingNotes: Record<string, string>;
  setEditingNotes: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  updatingTicketId: string | null;
  onSelectFilter: (filterId: string) => void;
  onUpdateTicket: (ticketId: string, status: "open" | "in_progress" | "resolved") => void;
}

export function AdminTicketsTab({
  tickets,
  ticketsLoading,
  ticketsError,
  ticketStatusFilter,
  openTicketsCount,
  inProgressTicketsCount,
  editingNotes,
  setEditingNotes,
  updatingTicketId,
  onSelectFilter,
  onUpdateTicket,
}: AdminTicketsTabProps) {
  return (
    <div className="card" style={{ padding: "20px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
          marginBottom: "16px",
          paddingBottom: "14px",
          borderBottom: "1px solid var(--line)",
        }}
      >
        <div>
          <h2 style={{ fontSize: "16px", fontWeight: 600, margin: 0 }}>Support tickets</h2>
          <p style={{ color: "var(--muted)", fontSize: "12px", margin: "2px 0 0" }}>
            Review customer inquiries, update resolution status, and add notes.
          </p>
        </div>

        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
          {[
            { id: "all", label: "All" },
            { id: "open", label: `Open (${openTicketsCount})` },
            { id: "in_progress", label: `In progress (${inProgressTicketsCount})` },
            { id: "resolved", label: "Resolved" },
          ].map((filter) => (
            <button
              key={filter.id}
              type="button"
              onClick={() => onSelectFilter(filter.id)}
              className={ticketStatusFilter === filter.id ? "btn btn-primary" : "btn btn-secondary"}
              style={{ fontSize: "11px", padding: "5px 10px" }}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>

      {ticketsLoading ? (
        <div style={{ padding: "3rem", textAlign: "center", color: "var(--muted)", fontSize: "13px" }}>
          Loading support tickets...
        </div>
      ) : ticketsError ? (
        <p role="alert">Unable to load support tickets. Refresh data to try again.</p>
      ) : tickets.length === 0 ? (
        <div
          style={{
            padding: "2.5rem 1.5rem",
            textAlign: "center",
            color: "var(--muted)",
            fontSize: "13px",
            background: "#fafbf9",
            borderRadius: "8px",
            border: "1px dashed var(--line)",
          }}
        >
          <CheckCircle2 size={32} style={{ color: "var(--teal)", margin: "0 auto 8px" }} />
          <div style={{ fontWeight: 600, fontSize: "14px" }}>No tickets matching this filter</div>
          <div style={{ marginTop: "4px" }}>Select another filter to view tickets.</div>
        </div>
      ) : (
        <div className="kpi-grid-2">
          {tickets.map((t) => (
            <div
              key={t.id}
              style={{
                padding: "14px",
                borderRadius: "8px",
                border: "1px solid var(--line)",
                background: "#fafbf9",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "8px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span
                    className="pill"
                    style={{
                      fontSize: "10px",
                      fontWeight: 600,
                      background:
                        t.status === "open"
                          ? "rgba(245, 158, 11, 0.12)"
                          : t.status === "in_progress"
                          ? "rgba(59, 130, 246, 0.12)"
                          : "rgba(16, 185, 129, 0.12)",
                      color:
                        t.status === "open"
                          ? "#b45309"
                          : t.status === "in_progress"
                          ? "#1d4ed8"
                          : "#065f46",
                    }}
                  >
                    {t.status.replace("_", " ")}
                  </span>
                  <span style={{ fontSize: "11px", color: "var(--muted)" }}>
                    Category: <strong style={{ color: "var(--ink)" }}>{t.category}</strong> • ID:{" "}
                    <code>#{t.id.slice(0, 8)}</code>
                  </span>
                </div>
                <span style={{ fontSize: "11px", color: "var(--muted)" }}>
                  {new Date(t.createdAt).toLocaleString()}
                </span>
              </div>

              <div>
                <h3 style={{ fontSize: "14px", fontWeight: 600, margin: "0 0 3px", color: "var(--ink)" }}>
                  {t.subject}
                </h3>
                <p style={{ fontSize: "12px", color: "#334155", margin: 0, whiteSpace: "pre-wrap", lineHeight: 1.45 }}>
                  {t.message}
                </p>
              </div>

              {t.resolvedAt && (
                <div style={{ fontSize: "11px", color: "#059669", fontWeight: 500 }}>
                  ✓ Resolved on {new Date(t.resolvedAt).toLocaleString()}
                </div>
              )}

              <div
                style={{
                  marginTop: "auto",
                  paddingTop: "10px",
                  borderTop: "1px dashed var(--line)",
                  display: "flex",
                  gap: "8px",
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <input
                  type="text"
                  placeholder="Add internal note..."
                  value={editingNotes[t.id] !== undefined ? editingNotes[t.id] : t.adminNotes || ""}
                  onChange={(e) => setEditingNotes({ ...editingNotes, [t.id]: e.target.value })}
                  className="field"
                  style={{ flex: 1, minWidth: 180, padding: "6px 10px", fontSize: "12px" }}
                />

                <div style={{ display: "flex", gap: "6px" }}>
                  {t.status !== "in_progress" && (
                    <button
                      type="button"
                      onClick={() => onUpdateTicket(t.id, "in_progress")}
                      disabled={updatingTicketId === t.id}
                      className="btn btn-secondary"
                      style={{ fontSize: "11px", padding: "5px 10px" }}
                    >
                      In progress
                    </button>
                  )}
                  {t.status !== "resolved" && (
                    <button
                      type="button"
                      onClick={() => onUpdateTicket(t.id, "resolved")}
                      disabled={updatingTicketId === t.id}
                      className="btn btn-primary"
                      style={{ fontSize: "11px", padding: "5px 12px", background: "#059669" }}
                    >
                      Resolve
                    </button>
                  )}
                  {t.status === "resolved" && (
                    <button
                      type="button"
                      onClick={() => onUpdateTicket(t.id, "open")}
                      disabled={updatingTicketId === t.id}
                      className="btn btn-secondary"
                      style={{ fontSize: "11px", padding: "5px 10px" }}
                    >
                      Reopen
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
