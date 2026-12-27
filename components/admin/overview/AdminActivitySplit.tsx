"use client";

import React, { useMemo } from "react";
import { Activity, ArrowRight, CheckCircle2 } from "lucide-react";
import { activeSupportTickets, previewState } from "../preview-state";
import type { AuditLogItem, OverviewData, SupportTicketItem, TabKey } from "../types";

interface AdminActivitySplitProps {
  isSuperAdmin: boolean;
  overview: OverviewData | null;
  tickets: SupportTicketItem[];
  ticketsLoading: boolean;
  ticketsError: boolean;
  auditLogs: AuditLogItem[];
  auditLoading: boolean;
  auditError: boolean;
  updatingTicketId: string | null;
  switchTab: (tab: TabKey) => void;
  onPrefetchTab?: (tab: TabKey) => void;
  onUpdateTicket: (ticketId: string, newStatus: "open" | "in_progress" | "resolved") => void;
}

export const AdminActivitySplit = React.memo(function AdminActivitySplit({
  isSuperAdmin,
  overview,
  tickets,
  ticketsLoading,
  ticketsError,
  auditLogs,
  auditLoading,
  auditError,
  updatingTicketId,
  switchTab,
  onPrefetchTab,
  onUpdateTicket,
}: AdminActivitySplitProps) {
  const openTicketsCount = overview?.ticketsByStatus?.open ?? 0;
  const inProgressTicketsCount = overview?.ticketsByStatus?.in_progress ?? 0;
  const activeTickets = useMemo(() => activeSupportTickets(tickets), [tickets]);
  const queueState = previewState(ticketsLoading, ticketsError, activeTickets.length);
  const activityState = previewState(auditLoading, auditError, auditLogs.length);
  const queueMismatch = queueState === "empty" && openTicketsCount + inProgressTicketsCount > 0;

  return (
    <div className={`adm-bottom-grid ${isSuperAdmin ? "" : "is-single"}`}>
      <div className="adm-panel adm-reveal" style={{ "--stagger": 11 } as React.CSSProperties}>
        <div className="adm-panel-head">
          <div>
            <h2 className="adm-panel-title">Active Support Queue</h2>
            <p className="adm-panel-sub">
              Customer and venue manager inquiries requiring mediation
            </p>
          </div>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => switchTab("tickets")}
              onMouseEnter={() => onPrefetchTab?.("tickets")}
              onFocus={() => onPrefetchTab?.("tickets")}
              className="adm-link-btn"
            >
              <span>View all ({overview?.ticketsCount ?? 0})</span>
              <ArrowRight size={13} />
            </button>
          )}
        </div>

        {!isSuperAdmin ? (
          <div className="adm-empty-box" style={{ textAlign: "left" }}>
            Ticket counts: <strong className="adm-mono">{openTicketsCount}</strong> open ·{" "}
            <strong className="adm-mono">{inProgressTicketsCount}</strong> in progress. Full
            support ticket triage is managed by Super Admin.
          </div>
        ) : queueState === "loading" ? (
          <div className="adm-empty-box">Loading active tickets...</div>
        ) : queueState === "failed" || queueMismatch ? (
          <p role="alert" className="adm-alert-text">
            Unable to load the support queue. Refresh data to try again.
          </p>
        ) : queueState === "empty" ? (
          <div className="adm-empty-box">
            <CheckCircle2
              size={30}
              style={{ color: "var(--adm-accent)", margin: "0 auto 8px" }}
            />
            <div style={{ fontWeight: 600, color: "var(--adm-text)" }}>
              Support queue is all clear
            </div>
            <div style={{ fontSize: "12px", marginTop: "4px" }}>
              No open or unaddressed tickets at this time.
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {activeTickets.slice(0, 3).map((t) => {
              const statusClass =
                t.status === "open"
                  ? "adm-pill-warning"
                  : t.status === "in_progress"
                  ? "adm-pill-info"
                  : "adm-pill-success";
              return (
                <div key={t.id} className="adm-ticket-card">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: "8px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span className={`adm-pill ${statusClass}`} style={{ textTransform: "capitalize" }}>
                        {t.status.replace("_", " ")}
                      </span>
                      <span style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--adm-text)" }}>
                        {t.subject}
                      </span>
                    </div>
                    <span
                      className="adm-mono"
                      style={{ fontSize: "11px", color: "var(--adm-muted)", whiteSpace: "nowrap" }}
                    >
                      {new Date(t.createdAt).toLocaleDateString()}
                    </span>
                  </div>

                  <p
                    style={{
                      margin: 0,
                      fontSize: "12px",
                      color: "var(--adm-muted)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                    }}
                  >
                    {t.message}
                  </p>

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      paddingTop: "8px",
                      borderTop: "1px solid var(--adm-row-divider)",
                    }}
                  >
                    <span style={{ fontSize: "11.5px", color: "var(--adm-muted)" }}>
                      Category: <strong style={{ color: "var(--adm-text)" }}>{t.category}</strong>
                    </span>
                    <div style={{ display: "flex", gap: "6px" }}>
                      {t.status !== "resolved" && (
                        <button
                          type="button"
                          onClick={() => onUpdateTicket(t.id, "resolved")}
                          disabled={updatingTicketId === t.id}
                          className="adm-action-btn is-primary"
                          style={{ fontSize: "11px", padding: "4px 10px" }}
                        >
                          Resolve
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => switchTab("tickets")}
                        className="adm-action-btn"
                        style={{ fontSize: "11px", padding: "4px 10px" }}
                      >
                        Details
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {isSuperAdmin && (
        <div className="adm-panel adm-reveal" style={{ "--stagger": 12 } as React.CSSProperties}>
          <div className="adm-panel-head">
            <div>
              <h2 className="adm-panel-title">
                <Activity size={15} style={{ color: "var(--adm-accent)" }} />
                <span>Recent Activity</span>
              </h2>
              <p className="adm-panel-sub">Latest recorded platform actions and updates</p>
            </div>
            <button
              type="button"
              onClick={() => switchTab("audit")}
              onMouseEnter={() => onPrefetchTab?.("audit")}
              onFocus={() => onPrefetchTab?.("audit")}
              className="adm-link-btn"
            >
              <span>View all</span>
              <ArrowRight size={12} />
            </button>
          </div>

          {activityState === "loading" ? (
            <div className="adm-empty-box" style={{ padding: "1.2rem" }}>
              Loading activity...
            </div>
          ) : activityState === "failed" ? (
            <p role="alert" className="adm-alert-text">
              Unable to load recent activity. Refresh data to try again.
            </p>
          ) : activityState === "empty" ? (
            <div className="adm-empty-box" style={{ padding: "1.5rem" }}>
              No activity recorded yet.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {auditLogs.slice(0, 6).map((log) => (
                <div key={log.id} className="adm-activity-row">
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        color: "var(--adm-text)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {log.action}
                    </div>
                    <div className="adm-mono" style={{ fontSize: "11px", color: "var(--adm-muted)" }}>
                      {log.targetType} #{log.targetId.slice(0, 6)}
                    </div>
                  </div>
                  <span
                    className="adm-mono"
                    style={{ fontSize: "11px", color: "var(--adm-muted)", whiteSpace: "nowrap" }}
                  >
                    {new Date(log.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
