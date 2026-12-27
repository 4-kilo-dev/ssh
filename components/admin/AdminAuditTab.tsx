"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import { Activity, RotateCcw } from "lucide-react";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import type { AuditLogItem } from "./types";

const AUDIT_PAGE_SIZE = 50;

interface AdminAuditTabProps {
  auditLogs: AuditLogItem[];
  auditLoading: boolean;
  auditTargetFilter: string;
  onSelectTargetFilter: (targetId: string) => void;
  onRefresh: () => void;
}

export function AdminAuditTab({
  auditLogs,
  auditLoading,
  auditTargetFilter,
  onSelectTargetFilter,
  onRefresh,
}: AdminAuditTabProps) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const handle = window.setTimeout(() => {
      startTransition(() => {
        setDebouncedQuery(searchInput.trim().toLowerCase());
        setPage(1);
      });
    }, 150);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  const filteredLogs = useMemo(() => {
    if (!debouncedQuery) return auditLogs;
    return auditLogs.filter(
      (log) =>
        log.action.toLowerCase().includes(debouncedQuery) ||
        log.targetType.toLowerCase().includes(debouncedQuery) ||
        log.targetId.toLowerCase().includes(debouncedQuery) ||
        JSON.stringify(log.metadata ?? {}).toLowerCase().includes(debouncedQuery)
    );
  }, [auditLogs, debouncedQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / AUDIT_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * AUDIT_PAGE_SIZE;
  const visibleLogs = filteredLogs.slice(pageStart, pageStart + AUDIT_PAGE_SIZE);

  return (
    <div className="adm-bento">
      <div className="adm-header adm-reveal" style={{ "--stagger": 0 } as React.CSSProperties}>
        <div>
          <p className="adm-eyebrow">Platform Audit Trail</p>
          <h1 className="adm-title">Activity Log</h1>
          <p className="adm-subtitle">
            Recent reservations, venue updates, payments, and account actions across the platform.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={auditLoading}
          className="adm-action-btn"
        >
          <RotateCcw size={13} className={auditLoading ? "animate-spin" : ""} />
          <span>Refresh Log</span>
        </button>
      </div>

      <section className="adm-panel adm-reveal" style={{ "--stagger": 1 } as React.CSSProperties}>
        <div className="adm-panel-head">
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <h2 className="adm-panel-title">
              <Activity size={16} style={{ color: "var(--adm-accent)" }} />
              <span>Recorded Events ({filteredLogs.length})</span>
            </h2>

            <div className="adm-toggle-group" role="tablist" aria-label="Filter activity by item type" style={{ flexWrap: "wrap" }}>
              {[
                { id: "all", label: "All" },
                { id: "booking", label: "Bookings" },
                { id: "slot_block", label: "Calendar Holds" },
                { id: "support_ticket", label: "Support Tickets" },
                { id: "account", label: "Accounts" },
              ].map((target) => (
                <button
                  key={target.id}
                  type="button"
                  role="tab"
                  aria-selected={auditTargetFilter === target.id}
                  onClick={() => {
                    onSelectTargetFilter(target.id);
                    setPage(1);
                  }}
                  className={`adm-toggle-btn ${auditTargetFilter === target.id ? "is-active" : ""}`}
                >
                  {target.label}
                </button>
              ))}
            </div>
          </div>

          <div className="adm-table-toolbar">
            {auditLogs.length > 0 && (
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Filter by action, item, or details…"
                aria-label="Filter activity log"
                className="adm-table-search"
              />
            )}
          </div>
        </div>

        {auditLoading && auditLogs.length === 0 ? (
          <LoadingSkeleton label="Loading activity…" rows={5} compact />
        ) : filteredLogs.length === 0 ? (
          <div className="adm-empty-box">No activity found matching your filters.</div>
        ) : (
          <>
            <div
              className="adm-table-scroll"
              style={{ opacity: isPending ? 0.72 : 1, transition: "opacity 160ms ease" }}
            >
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Action</th>
                    <th>Item</th>
                    <th>Actor</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLogs.map((log) => {
                    const actionTone =
                      log.action.includes("created") || log.action.includes("approved")
                        ? "adm-pill-success"
                        : log.action.includes("confirmed") || log.action.includes("updated")
                        ? "adm-pill-info"
                        : log.action.includes("cancelled") ||
                          log.action.includes("released") ||
                          log.action.includes("removed") ||
                          log.action.includes("rejected")
                        ? "adm-pill-danger"
                        : "adm-pill-warning";

                    return (
                      <tr key={log.id}>
                        <td className="adm-mono" style={{ whiteSpace: "nowrap", fontSize: "11.5px", color: "var(--adm-muted)" }}>
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <span className={`adm-pill adm-mono ${actionTone}`}>{log.action}</span>
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <span style={{ fontWeight: 600, color: "var(--adm-text)" }}>
                            {log.targetType.replace(/_/g, " ")}
                          </span>
                          <span className="adm-mono" style={{ fontSize: "11px", color: "var(--adm-muted)", marginLeft: "6px" }}>
                            #{log.targetId.slice(0, 8)}
                          </span>
                        </td>
                        <td className="adm-mono" style={{ whiteSpace: "nowrap", fontSize: "11.5px", color: "var(--adm-muted)" }}>
                          {log.actorId ? `${log.actorId.slice(0, 8)}…` : "System"}
                        </td>
                        <td
                          className="adm-mono"
                          style={{
                            maxWidth: "380px",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            fontSize: "11px",
                            color: "var(--adm-muted)",
                          }}
                        >
                          {JSON.stringify(log.metadata)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filteredLogs.length > AUDIT_PAGE_SIZE && (
              <div className="adm-pagination" aria-label="Activity log pagination">
                <span className="adm-mono">
                  Showing {pageStart + 1}–{Math.min(pageStart + AUDIT_PAGE_SIZE, filteredLogs.length)} of{" "}
                  {filteredLogs.length} events
                </span>
                <div style={{ display: "inline-flex", gap: "8px", alignItems: "center" }}>
                  <button
                    type="button"
                    className="adm-action-btn"
                    style={{ fontSize: "11.5px", padding: "5px 12px" }}
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <span className="adm-mono">
                    Page {safePage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    className="adm-action-btn"
                    style={{ fontSize: "11.5px", padding: "5px 12px" }}
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
