"use client";

import React from "react";
import { ShieldCheck } from "lucide-react";
import { AdminResetLinkButton } from "./AdminResetLinkButton";
import type { OpsStaffItem } from "./types";

interface AdminOpsStaffTabProps {
  opsStaff: OpsStaffItem[];
  opsStaffLoading: boolean;
  opsName: string;
  setOpsName: (v: string) => void;
  opsPhone: string;
  setOpsPhone: (v: string) => void;
  opsTelegramId: string;
  setOpsTelegramId: (v: string) => void;
  opsSubmitting: boolean;
  opsInviteResult: { name: string; phone: string; inviteUrl?: string } | null;
  onProvision: (e: React.FormEvent) => void;
  onToggleActive: (accountId: string, currentActive: boolean) => void;
}

export function AdminOpsStaffTab({
  opsStaff,
  opsStaffLoading,
  opsName,
  setOpsName,
  opsPhone,
  setOpsPhone,
  opsTelegramId,
  setOpsTelegramId,
  opsSubmitting,
  opsInviteResult,
  onProvision,
  onToggleActive,
}: AdminOpsStaffTabProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div className="card" style={{ padding: "20px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
        <div style={{ marginBottom: "16px", borderBottom: "1px solid var(--line)", paddingBottom: "12px" }}>
          <h2 style={{ fontSize: "16px", fontWeight: 600, margin: "0 0 4px", display: "flex", alignItems: "center", gap: "8px" }}>
            <ShieldCheck size={18} style={{ color: "var(--teal)" }} />
            Provision Operations Concierge Staff (ops_admin)
          </h2>
          <p style={{ margin: 0, color: "var(--muted)", fontSize: "13px" }}>
            Concierge staff can onboard venues, enter hall/pricing info, and manage bookings &amp; inquiries on behalf of concierge venues, without access to platform audit logs or vendor verification.
          </p>
        </div>

        {opsInviteResult?.inviteUrl && (
          <div style={{ padding: "12px 14px", background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: "8px", marginBottom: "14px" }}>
            <strong style={{ fontSize: "13px", color: "#065f46" }}>
              Password Setup Link for {opsInviteResult.name} ({opsInviteResult.phone}):
            </strong>
            <div style={{ display: "flex", gap: "8px", marginTop: "6px" }}>
              <input
                type="text"
                readOnly
                className="field"
                value={opsInviteResult.inviteUrl}
                style={{ flex: 1, background: "#fff", fontSize: "12px", fontFamily: "monospace" }}
              />
            </div>
          </div>
        )}

        <form onSubmit={onProvision} className="form-grid-3col" style={{ alignItems: "end" }}>
          <div>
            <label htmlFor="ops-name" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
              Full Name
            </label>
            <input
              id="ops-name"
              type="text"
              className="field"
              placeholder="e.g. Selam Onboarding Lead"
              value={opsName}
              onChange={(e) => setOpsName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="ops-phone" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
              Mobile Phone *
            </label>
            <input
              id="ops-phone"
              type="tel"
              className="field"
              placeholder="0911223344"
              value={opsPhone}
              onChange={(e) => setOpsPhone(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="ops-tg" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
              Telegram Chat ID (Optional)
            </label>
            <input
              id="ops-tg"
              type="text"
              className="field"
              placeholder="Optional for alerts"
              value={opsTelegramId}
              onChange={(e) => setOpsTelegramId(e.target.value)}
            />
          </div>
          <div className="form-grid-full" style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={opsSubmitting || !opsPhone.trim()}
              style={{ fontSize: "12px", padding: "9px 14px" }}
            >
              {opsSubmitting ? "Adding..." : "Add Ops Staff"}
            </button>
          </div>
        </form>
      </div>

      <div className="card" style={{ padding: "20px", background: "#fff", border: "1px solid var(--line)", borderRadius: "10px" }}>
        <h3 style={{ fontSize: "15px", fontWeight: 600, margin: "0 0 12px" }}>
          Platform Staff Directory ({opsStaff.length})
        </h3>
        {opsStaffLoading ? (
          <div style={{ padding: "1.5rem", textAlign: "center", color: "var(--muted)", fontSize: "13px" }}>
            Loading staff directory...
          </div>
        ) : (
          <div className="kpi-grid-2">
            {opsStaff.map((member) => (
              <div
                key={member.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "10px 14px",
                  background: "#fafbf9",
                  border: "1px solid var(--line)",
                  borderRadius: "8px",
                  gap: "10px",
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <strong style={{ fontSize: "13px" }}>{member.name}</strong>
                    <span
                      className="pill"
                      style={{
                        fontSize: "10px",
                        fontWeight: 700,
                        background: member.role === "super_admin" ? "rgba(13, 93, 86, 0.14)" : "#e0f2fe",
                        color: member.role === "super_admin" ? "var(--teal-dark)" : "#0369a1",
                      }}
                    >
                      {member.role}
                    </span>
                    {!member.isActive && (
                      <span className="pill" style={{ fontSize: "10px", background: "#fee2e2", color: "#991b1b" }}>
                        Deactivated
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "2px" }}>
                    {member.phone} {member.telegramId ? `· TG ${member.telegramId}` : ""}
                  </div>
                </div>
                {member.role === "ops_admin" && (
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                    <AdminResetLinkButton accountId={member.id} accountLabel={member.name} />
                    <button
                      type="button"
                      onClick={() => onToggleActive(member.id, member.isActive)}
                      className="btn btn-secondary"
                      style={{ fontSize: "11px", padding: "5px 10px" }}
                    >
                      {member.isActive ? "Deactivate" : "Reactivate"}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
