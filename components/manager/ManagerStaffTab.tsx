"use client";

import React from "react";
import { ArrowLeftRight, Check, Copy, Link2, UserPlus, Users, UserX, X } from "lucide-react";
import type { StaffMember, Venue } from "./types";

interface ManagerStaffTabProps {
  venue: Venue;
  staffList: StaffMember[];
  showTransferModal: boolean;
  setShowTransferModal: (val: boolean) => void;
  transferPhone: string;
  setTransferPhone: (val: string) => void;
  transferring: boolean;
  onTransferOwnership: (e: React.FormEvent) => void;
  staffInviteModal: { staffName: string; inviteUrl: string } | null;
  setStaffInviteModal: (val: { staffName: string; inviteUrl: string } | null) => void;
  copiedStaffInvite: boolean;
  setCopiedStaffInvite: (val: boolean) => void;
  onGetStaffInvite: (staffAccountId: string, staffName: string) => void;
  onToggleStaffStatus: (staffAccountId: string, currentActive: boolean) => void;
  onRemoveStaff: (staffAccountId: string, staffName: string) => void;
  newStaffName: string;
  setNewStaffName: (val: string) => void;
  newStaffPhone: string;
  setNewStaffPhone: (val: string) => void;
  newStaffRole: "owner" | "manager" | "receptionist";
  setNewStaffRole: (val: "owner" | "manager" | "receptionist") => void;
  newStaffTitle: string;
  setNewStaffTitle: (val: string) => void;
  staffSubmitting: boolean;
  onAddStaff: (e: React.FormEvent) => void;
}

export function ManagerStaffTab({
  venue,
  staffList,
  showTransferModal,
  setShowTransferModal,
  transferPhone,
  setTransferPhone,
  transferring,
  onTransferOwnership,
  staffInviteModal,
  setStaffInviteModal,
  copiedStaffInvite,
  setCopiedStaffInvite,
  onGetStaffInvite,
  onToggleStaffStatus,
  onRemoveStaff,
  newStaffName,
  setNewStaffName,
  newStaffPhone,
  setNewStaffPhone,
  newStaffRole,
  setNewStaffRole,
  newStaffTitle,
  setNewStaffTitle,
  staffSubmitting,
  onAddStaff,
}: ManagerStaffTabProps) {
  return (
    <div className="card" style={{ padding: "24px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: "20px",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: "18px", display: "flex", alignItems: "center", gap: "8px" }}>
            <Users size={20} style={{ color: "var(--teal)" }} />
            Team &amp; Staff Management ({staffList.length})
          </h3>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            Manage who has access to {venue.name}. If an employee leaves, deactivate or remove them here — the venue and all bookings remain safe.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowTransferModal(!showTransferModal)}
          className="btn btn-secondary"
          style={{ fontSize: "13px" }}
        >
          <ArrowLeftRight size={14} />
          Transfer Primary Ownership
        </button>
      </div>

      {showTransferModal && (
        <div
          style={{
            padding: "16px",
            background: "#fffbeb",
            border: "1px solid #fef3c7",
            borderRadius: "8px",
            marginBottom: "20px",
          }}
        >
          <h4 style={{ margin: "0 0 6px", fontSize: "14px", color: "#92400e" }}>
            Transfer Primary Venue Ownership
          </h4>
          <p style={{ margin: "0 0 12px", fontSize: "13px", color: "#b45309" }}>
            Enter the phone number of the successor manager. They will become the primary owner; you will remain on the team as an active manager.
          </p>
          <form onSubmit={onTransferOwnership} style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            <input
              type="text"
              className="field"
              style={{ flex: 1, minWidth: "220px", padding: "8px 12px", fontSize: "13px" }}
              placeholder="e.g. 0911223344 or +251911223344"
              value={transferPhone}
              onChange={(e) => setTransferPhone(e.target.value)}
              required
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={transferring || !transferPhone}
              style={{ fontSize: "13px" }}
            >
              {transferring ? "Transferring..." : "Confirm Transfer"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowTransferModal(false);
                setTransferPhone("");
              }}
              className="btn btn-secondary"
              style={{ fontSize: "13px" }}
            >
              Cancel
            </button>
          </form>
        </div>
      )}

      {staffInviteModal && (
        <div
          style={{
            padding: "16px",
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            borderRadius: "8px",
            marginBottom: "20px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
            <div>
              <h4
                style={{
                  margin: "0 0 4px",
                  fontSize: "14px",
                  color: "#065f46",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <Check size={16} />
                Staff Onboarding &amp; Password Setup Link for {staffInviteModal.staffName}
              </h4>
              <p style={{ margin: "0 0 10px", fontSize: "12px", color: "#047857" }}>
                Send this one-time link to the invited staff member. They will be able to set their password and sign in directly.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setStaffInviteModal(null);
                setCopiedStaffInvite(false);
              }}
              className="btn btn-secondary"
              style={{ padding: "4px 8px", fontSize: "12px" }}
            >
              <X size={14} />
            </button>
          </div>
          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            <input
              type="text"
              readOnly
              value={
                typeof window !== "undefined"
                  ? `${window.location.origin}${staffInviteModal.inviteUrl}`
                  : staffInviteModal.inviteUrl
              }
              className="field"
              style={{ flex: 1, minWidth: "240px", padding: "8px 12px", fontSize: "13px", fontFamily: "monospace", background: "#ffffff" }}
            />
            <button
              type="button"
              onClick={() => {
                const fullUrl =
                  typeof window !== "undefined"
                    ? `${window.location.origin}${staffInviteModal.inviteUrl}`
                    : staffInviteModal.inviteUrl;
                navigator.clipboard.writeText(fullUrl);
                setCopiedStaffInvite(true);
                setTimeout(() => setCopiedStaffInvite(false), 3000);
              }}
              className="btn btn-primary"
              style={{ fontSize: "13px", display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <Copy size={14} />
              {copiedStaffInvite ? "Copied!" : "Copy Link"}
            </button>
          </div>
        </div>
      )}

      <div className="manager-cards-grid manager-staff-grid" style={{ marginBottom: "24px" }}>
        {staffList.map((member) => (
          <div
            key={member.id}
            className="manager-staff-card"
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: "12px",
              padding: "14px 16px",
              background: member.isActive ? "var(--paper)" : "#f9fafb",
              border: "1px solid var(--line)",
              borderRadius: "10px",
              opacity: member.isActive ? 1 : 0.65,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div
                style={{
                  width: "38px",
                  height: "38px",
                  borderRadius: "50%",
                  background:
                    member.role === "owner"
                      ? "#fef3c7"
                      : member.role === "manager"
                      ? "var(--teal-soft)"
                      : "#e0f2fe",
                  color: member.role === "owner" ? "#b45309" : member.role === "manager" ? "var(--teal)" : "#0284c7",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 700,
                  fontSize: "14px",
                  flexShrink: 0,
                }}
              >
                {member.name.charAt(0).toUpperCase()}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 600, fontSize: "14px" }}>{member.name}</span>
                  <span
                    style={{
                      fontSize: "11px",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      padding: "1px 6px",
                      borderRadius: "4px",
                      background:
                        member.role === "owner"
                          ? "#fef3c7"
                          : member.role === "manager"
                          ? "var(--teal-soft)"
                          : "#e0f2fe",
                      color:
                        member.role === "owner" ? "#b45309" : member.role === "manager" ? "var(--teal)" : "#0284c7",
                    }}
                  >
                    {member.role}
                  </span>
                  {member.isPrimaryOwner && (
                    <span style={{ fontSize: "11px", color: "var(--teal)", fontWeight: 700 }}>
                      ★ Primary Owner
                    </span>
                  )}
                  {!member.isActive && (
                    <span style={{ fontSize: "11px", color: "#dc2626", fontWeight: 700 }}>
                      (Deactivated)
                    </span>
                  )}
                </div>
                <div style={{ fontSize: "12px", color: "var(--muted)", marginTop: "2px" }}>
                  {member.phone} {member.title ? `• ${member.title}` : ""}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => onGetStaffInvite(member.accountId, member.name)}
                className="btn btn-secondary"
                style={{ fontSize: "12px", padding: "4px 8px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                title="Get password setup & invite link"
              >
                <Link2 size={13} />
                <span>Invite Link</span>
              </button>
              {!member.isPrimaryOwner && (
                <>
                  <button
                    type="button"
                    onClick={() => onToggleStaffStatus(member.accountId, member.isActive)}
                    className="btn btn-secondary"
                    style={{ fontSize: "12px", padding: "4px 8px" }}
                  >
                    {member.isActive ? "Deactivate" : "Activate"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveStaff(member.accountId, member.name)}
                    className="btn btn-secondary"
                    style={{ fontSize: "12px", padding: "4px 8px", color: "#dc2626", borderColor: "#fecaca" }}
                    title="Remove staff member from venue"
                  >
                    <UserX size={14} />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <form
        onSubmit={onAddStaff}
        className="manager-staff-form"
        style={{
          padding: "20px",
          background: "var(--paper)",
          borderRadius: "10px",
          border: "1px solid var(--line)",
          display: "grid",
          gap: "12px",
        }}
      >
        <h4
          style={{
            margin: 0,
            fontSize: "14px",
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          <UserPlus size={16} />
          Add New Team Member
        </h4>
        <div className="form-grid-2col">
          <div>
            <label htmlFor="staff-name" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
              Full Name
            </label>
            <input
              id="staff-name"
              type="text"
              className="field"
              placeholder="e.g. Almaz Bekele"
              value={newStaffName}
              onChange={(e) => setNewStaffName(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="staff-phone" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
              Mobile Phone Number
            </label>
            <input
              id="staff-phone"
              type="tel"
              className="field"
              placeholder="e.g. 0911223344"
              value={newStaffPhone}
              onChange={(e) => setNewStaffPhone(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="staff-role" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
              Permission Role
            </label>
            <select
              id="staff-role"
              className="field"
              value={newStaffRole}
              onChange={(e) => setNewStaffRole(e.target.value as any)}
            >
              <option value="manager">Manager (Manage halls, bookings, blocks, photos)</option>
              <option value="receptionist">Receptionist (View calendar, view reservations)</option>
              <option value="owner">Co-Owner (Full administrative access)</option>
            </select>
          </div>
          <div>
            <label htmlFor="staff-title" style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
              Job Title (Optional)
            </label>
            <input
              id="staff-title"
              type="text"
              className="field"
              placeholder="e.g. Event Sales Coordinator"
              value={newStaffTitle}
              onChange={(e) => setNewStaffTitle(e.target.value)}
            />
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={staffSubmitting || !newStaffPhone}
            style={{ fontSize: "13px" }}
          >
            <UserPlus size={14} />
            {staffSubmitting ? "Adding Staff..." : "Add Team Member"}
          </button>
        </div>
      </form>
    </div>
  );
}
