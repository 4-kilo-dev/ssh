"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import { CheckCircle2, Ticket } from "lucide-react";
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
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const handle = window.setTimeout(() => {
      startTransition(() => {
        setDebouncedQuery(searchInput.trim().toLowerCase());
      });
    }, 150);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  const visibleTickets = useMemo(() => {
    if (!debouncedQuery) return tickets;
    return tickets.filter(
      (t) =>
        t.subject.toLowerCase().includes(debouncedQuery) ||
        t.category.toLowerCase().includes(debouncedQuery) ||
        t.message.toLowerCase().includes(debouncedQuery)
    );
  }, [tickets, debouncedQuery]);

  return (
    <div className="adm-bento">
      <div className="adm-header adm-reveal" style={{ "--stagger": 0 } as React.CSSProperties}>
        <div>
          <p className="adm-eyebrow">Mediation Queue</p>
          <h1 className="adm-title">Support Tickets</h1>
          <p className="adm-subtitle">
            Review customer and partner inquiries, update resolution status, and keep internal notes.
          </p>
        </div>
      </div>

      <section className="adm-panel adm-reveal" style={{ "--stagger": 1 } as React.CSSProperties}>
        <div className="adm-panel-head">
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <h2 className="adm-panel-title">
              <Ticket size={16} style={{ color: "var(--adm-accent)" }} />
              <span>Tickets ({visibleTickets.length})</span>
            </h2>

            <div className="adm-toggle-group" role="tablist" aria-label="Filter tickets by status">
              {[
                { id: "all", label: "All", count: null as number | null },
                { id: "open", label: "Open", count: openTicketsCount },
                { id: "in_progress", label: "In Progress", count: inProgressTicketsCount },
                { id: "resolved", label: "Resolved", count: null as number | null },
              ].map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  role="tab"
                  aria-selected={ticketStatusFilter === filter.id}
                  onClick={() => onSelectFilter(filter.id)}
                  className={`adm-toggle-btn ${ticketStatusFilter === filter.id ? "is-active" : ""}`}
                >
                  {filter.label}
                  {filter.count !== null && (
                    <>
                      {" "}
                      <span className="adm-mono" style={{ opacity: 0.72 }}>
                        {filter.count}
                      </span>
                    </>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="adm-table-toolbar">
            {tickets.length > 0 && (
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Filter by subject, category, or message…"
                aria-label="Filter support tickets"
                className="adm-table-search"
              />
            )}
          </div>
        </div>

        {ticketsLoading && tickets.length === 0 ? (
          <div className="adm-empty-box">Loading support tickets...</div>
        ) : ticketsError ? (
          <p role="alert" className="adm-alert-text">
            Unable to load support tickets. Refresh data to try again.
          </p>
        ) : visibleTickets.length === 0 ? (
          <div className="adm-empty-box">
            <CheckCircle2
              size={30}
              style={{ color: "var(--adm-accent)", margin: "0 auto 8px" }}
            />
            <div style={{ fontWeight: 600, fontSize: "14px", color: "var(--adm-text)" }}>
              No tickets matching this filter
            </div>
            <div style={{ marginTop: "4px", fontSize: "12px" }}>
              Try another status filter or clear your search query.
            </div>
          </div>
        ) : (
          <div
            className="adm-entity-grid"
            style={{ opacity: isPending ? 0.72 : 1, transition: "opacity 160ms ease" }}
          >
            {visibleTickets.map((t) => {
              const statusClass =
                t.status === "open"
                  ? "adm-pill-warning"
                  : t.status === "in_progress"
                  ? "adm-pill-info"
                  : "adm-pill-success";

              return (
                <article key={t.id} className="adm-ticket-card">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      flexWrap: "wrap",
                      gap: "8px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span className={`adm-pill ${statusClass}`} style={{ textTransform: "capitalize" }}>
                        {t.status.replace("_", " ")}
                      </span>
                      <span style={{ fontSize: "11.5px", color: "var(--adm-muted)" }}>
                        {t.category.replace(/_/g, " ")} ·{" "}
                        <span className="adm-mono">#{t.id.slice(0, 8)}</span>
                      </span>
                    </div>
                    <span
                      className="adm-mono"
                      style={{ fontSize: "11px", color: "var(--adm-muted)", whiteSpace: "nowrap" }}
                    >
                      {new Date(t.createdAt).toLocaleString()}
                    </span>
                  </div>

                  <div>
                    <h3 style={{ fontSize: "14.5px", fontWeight: 600, margin: "0 0 4px", color: "var(--adm-text)" }}>
                      {t.subject}
                    </h3>
                    <p
                      style={{
                        fontSize: "12.5px",
                        color: "var(--adm-muted)",
                        margin: 0,
                        whiteSpace: "pre-wrap",
                        lineHeight: 1.5,
                      }}
                    >
                      {t.message}
                    </p>
                  </div>

                  {t.resolvedAt && (
                    <div style={{ fontSize: "11.5px", color: "var(--adm-success)", fontWeight: 600 }}>
                      Resolved on <span className="adm-mono">{new Date(t.resolvedAt).toLocaleString()}</span>
                    </div>
                  )}

                  <div
                    style={{
                      marginTop: "auto",
                      paddingTop: "10px",
                      borderTop: "1px solid var(--adm-row-divider)",
                      display: "flex",
                      gap: "8px",
                      alignItems: "center",
                      flexWrap: "wrap",
                    }}
                  >
                    <input
                      type="text"
                      placeholder="Add internal note…"
                      value={editingNotes[t.id] !== undefined ? editingNotes[t.id] : t.adminNotes || ""}
                      onChange={(e) => setEditingNotes({ ...editingNotes, [t.id]: e.target.value })}
                      className="adm-field"
                      style={{ flex: 1, minWidth: "180px", padding: "7px 10px", fontSize: "12px" }}
                    />

                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      {t.status !== "in_progress" && (
                        <button
                          type="button"
                          onClick={() => onUpdateTicket(t.id, "in_progress")}
                          disabled={updatingTicketId === t.id}
                          className="adm-action-btn"
                          style={{ fontSize: "11.5px", padding: "6px 11px" }}
                        >
                          In Progress
                        </button>
                      )}
                      {t.status !== "resolved" && (
                        <button
                          type="button"
                          onClick={() => onUpdateTicket(t.id, "resolved")}
                          disabled={updatingTicketId === t.id}
                          className="adm-action-btn is-primary"
                          style={{ fontSize: "11.5px", padding: "6px 12px" }}
                        >
                          Resolve
                        </button>
                      )}
                      {t.status === "resolved" && (
                        <button
                          type="button"
                          onClick={() => onUpdateTicket(t.id, "open")}
                          disabled={updatingTicketId === t.id}
                          className="adm-action-btn"
                          style={{ fontSize: "11.5px", padding: "6px 11px" }}
                        >
                          Reopen
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
