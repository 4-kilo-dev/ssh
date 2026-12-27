"use client";

import React from "react";
import { ShieldCheck, UserPlus } from "lucide-react";
import { AdminResetLinkButton } from "./AdminResetLinkButton";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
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
    <div className="adm-bento">
      <div className="adm-header adm-reveal" style={{ "--stagger": 0 } as React.CSSProperties}>
        <div>
          <p className="adm-eyebrow">Team &amp; Access</p>
          <h1 className="adm-title">Operations Staff</h1>
          <p className="adm-subtitle">
            Provision Operations Concierge accounts who can onboard venues and handle concierge bookings without access to platform audit logs or vendor verification.
          </p>
        </div>
      </div>

      {/* Provisioning Form */}
      <section className="adm-panel adm-reveal" style={{ "--stagger": 1 } as React.CSSProperties}>
        <div>
          <h2 className="adm-panel-title">
            <ShieldCheck size={16} style={{ color: "var(--adm-accent)" }} />
            <span>Add Operations Concierge</span>
          </h2>
          <p className="adm-panel-sub">Creates an ops_admin account and generates a secure password setup link.</p>
        </div>

        {opsInviteResult?.inviteUrl && (
          <div className="adm-banner-success">
            <strong style={{ fontSize: "13px" }}>
              Password setup link ready for {opsInviteResult.name} (
              <span className="adm-mono">{opsInviteResult.phone}</span>)
            </strong>
            <input
              type="text"
              readOnly
              className="adm-field adm-mono"
              value={opsInviteResult.inviteUrl}
              onFocus={(e) => e.currentTarget.select()}
              style={{ fontSize: "12.5px" }}
            />
          </div>
        )}

        <form onSubmit={onProvision} style={{ display: "grid", gap: "14px" }}>
          <div className="adm-form-row-3">
            <div>
              <label htmlFor="ops-name" className="adm-label">
                Full name
              </label>
              <input
                id="ops-name"
                type="text"
                className="adm-field"
                placeholder="e.g. Selam Onboarding Lead"
                value={opsName}
                onChange={(e) => setOpsName(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="ops-phone" className="adm-label">
                Mobile phone *
              </label>
              <input
                id="ops-phone"
                type="tel"
                className="adm-field adm-mono"
                placeholder="0911223344"
                value={opsPhone}
                onChange={(e) => setOpsPhone(e.target.value)}
                required
              />
            </div>
            <div>
              <label htmlFor="ops-tg" className="adm-label">
                Telegram chat ID (optional)
              </label>
              <input
                id="ops-tg"
                type="text"
                className="adm-field adm-mono"
                placeholder="Optional for alerts"
                value={opsTelegramId}
                onChange={(e) => setOpsTelegramId(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="submit"
              className="adm-action-btn is-primary"
              disabled={opsSubmitting || !opsPhone.trim()}
              style={{ padding: "9px 16px" }}
            >
              <UserPlus size={14} />
              <span>{opsSubmitting ? "Adding…" : "Add Operations Staff"}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Staff Directory Table (Recipe F) */}
      <section className="adm-panel adm-reveal" style={{ "--stagger": 2 } as React.CSSProperties}>
        <div className="adm-panel-head">
          <div>
            <h2 className="adm-panel-title">Platform Staff Directory ({opsStaff.length})</h2>
            <p className="adm-panel-sub">Active administrators and operations concierge team members.</p>
          </div>
        </div>

        {opsStaffLoading && opsStaff.length === 0 ? (
          <LoadingSkeleton label="Loading staff directory…" rows={3} compact />
        ) : opsStaff.length === 0 ? (
          <div className="adm-empty-box">No staff accounts found.</div>
        ) : (
          <div className="adm-table-scroll">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Staff Member</th>
                  <th>Role</th>
                  <th>Contact</th>
                  <th>Status</th>
                  <th className="is-num">Actions</th>
                </tr>
              </thead>
              <tbody>
                {opsStaff.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <strong style={{ color: "var(--adm-text)", fontWeight: 600 }}>
                        {member.name}
                      </strong>
                    </td>
                    <td>
                      <span
                        className={`adm-pill ${
                          member.role === "super_admin" ? "adm-pill-accent" : "adm-pill-info"
                        }`}
                      >
                        {member.role === "super_admin" ? "Super Admin" : "Operations Admin"}
                      </span>
                    </td>
                    <td>
                      <span className="adm-mono" style={{ fontSize: "12px", color: "var(--adm-text)" }}>
                        {member.phone}
                      </span>
                      {member.telegramId && (
                        <div className="adm-mono" style={{ fontSize: "11px", color: "var(--adm-muted)" }}>
                          Telegram {member.telegramId}
                        </div>
                      )}
                    </td>
                    <td>
                      <span
                        className={`adm-pill ${
                          member.isActive ? "adm-pill-success" : "adm-pill-danger"
                        }`}
                      >
                        {member.isActive ? "Active" : "Deactivated"}
                      </span>
                    </td>
                    <td className="is-num">
                      {member.role === "ops_admin" ? (
                        <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                          <AdminResetLinkButton accountId={member.id} accountLabel={member.name} />
                          <button
                            type="button"
                            onClick={() => onToggleActive(member.id, member.isActive)}
                            className={`adm-action-btn ${member.isActive ? "is-danger" : ""}`}
                            style={{ fontSize: "11.5px", padding: "5px 10px" }}
                          >
                            {member.isActive ? "Deactivate" : "Reactivate"}
                          </button>
                        </div>
                      ) : (
                        <span style={{ fontSize: "11.5px", color: "var(--adm-muted)" }}>Owner</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
