"use client";

import React from "react";
import { Filter, RotateCcw } from "lucide-react";
import type { AuditLogItem } from "./types";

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
          <h2 style={{ fontSize: "16px", fontWeight: 600, margin: 0 }}>Activity log</h2>
          <p style={{ color: "var(--muted)", fontSize: "12px", margin: "2px 0 0" }}>
            Recent reservations, venue updates, and account actions across the platform.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={auditLoading}
          className="btn btn-secondary"
          style={{ fontSize: "11px", padding: "5px 10px", display: "inline-flex", alignItems: "center", gap: "5px" }}
        >
          <RotateCcw size={13} className={auditLoading ? "animate-spin" : ""} />
          <span>Refresh log</span>
        </button>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          padding: "8px 12px",
          borderRadius: "8px",
          background: "#fafbf9",
          border: "1px solid var(--line)",
          marginBottom: "14px",
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "11px", fontWeight: 600, color: "var(--ink)" }}>
          <Filter size={13} /> Filter:
        </div>
        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
          {[
            { id: "all", label: "All" },
            { id: "booking", label: "Bookings" },
            { id: "slot_block", label: "Calendar holds" },
            { id: "support_ticket", label: "Support tickets" },
            { id: "account", label: "Accounts" },
          ].map((target) => (
            <button
              key={target.id}
              type="button"
              onClick={() => onSelectTargetFilter(target.id)}
              className={auditTargetFilter === target.id ? "btn btn-primary" : "btn btn-secondary"}
              style={{ fontSize: "11px", padding: "3px 8px" }}
            >
              {target.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ overflowX: "auto", borderRadius: "8px", border: "1px solid var(--line)" }}>
        {auditLoading ? (
          <div style={{ padding: "3rem", textAlign: "center", color: "var(--muted)", fontSize: "13px" }}>
            Loading activity...
          </div>
        ) : auditLogs.length === 0 ? (
          <div style={{ padding: "3rem", textAlign: "center", color: "var(--muted)", fontSize: "13px" }}>
            No activity found matching filter.
          </div>
        ) : (
          <table className="admin-audit-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px", textAlign: "left" }}>
            <thead>
              <tr style={{ background: "#f8faf9", borderBottom: "1px solid var(--line)", color: "var(--muted)" }}>
                <th style={{ padding: "8px 12px", fontWeight: 600, textTransform: "uppercase", fontSize: "10px", letterSpacing: "0.05em" }}>Timestamp</th>
                <th style={{ padding: "8px 12px", fontWeight: 600, textTransform: "uppercase", fontSize: "10px", letterSpacing: "0.05em" }}>Action</th>
                <th style={{ padding: "8px 12px", fontWeight: 600, textTransform: "uppercase", fontSize: "10px", letterSpacing: "0.05em" }}>Item</th>
                <th style={{ padding: "8px 12px", fontWeight: 600, textTransform: "uppercase", fontSize: "10px", letterSpacing: "0.05em" }}>User</th>
                <th style={{ padding: "8px 12px", fontWeight: 600, textTransform: "uppercase", fontSize: "10px", letterSpacing: "0.05em" }}>Details</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => {
                const actionColor = log.action.includes("created")
                  ? "#059669"
                  : log.action.includes("confirmed")
                  ? "#2563eb"
                  : log.action.includes("cancelled") || log.action.includes("released")
                  ? "#dc2626"
                  : "#d97706";

                return (
                  <tr key={log.id} style={{ borderBottom: "1px solid #eef2ee" }}>
                    <td className="admin-audit-timestamp" style={{ padding: "8px 12px", whiteSpace: "nowrap", color: "var(--muted)" }}>
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td style={{ padding: "8px 12px", whiteSpace: "nowrap" }}>
                      <span
                        className="pill"
                        style={{
                          fontSize: "11px",
                          fontWeight: 500,
                          background: "rgba(0,0,0,0.04)",
                          color: actionColor,
                        }}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td style={{ padding: "8px 12px", whiteSpace: "nowrap" }}>
                      <span style={{ fontWeight: 500 }}>{log.targetType}</span>
                      <code style={{ fontSize: "11px", color: "var(--muted)", marginLeft: "4px" }}>
                        #{log.targetId.slice(0, 8)}
                      </code>
                    </td>
                    <td style={{ padding: "8px 12px", whiteSpace: "nowrap", color: "var(--muted)" }}>
                      {log.actorId ? <code>{log.actorId.slice(0, 8)}...</code> : <span style={{ color: "var(--muted)" }}>System</span>}
                    </td>
                    <td className="admin-audit-details" style={{ padding: "8px 12px", maxWidth: 420, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "11px", color: "#475569" }}>
                      {JSON.stringify(log.metadata)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
