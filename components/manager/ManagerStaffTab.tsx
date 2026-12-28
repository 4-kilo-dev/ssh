"use client";

import React, { useState } from "react";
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
  canManageStaff?: boolean;
  canTransferOwnership?: boolean;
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
  canManageStaff = true,
  canTransferOwnership = true,
}: ManagerStaffTabProps) {
  const [showAddForm, setShowAddForm] = useState(staffList.length === 0);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [confirmTransfer, setConfirmTransfer] = useState(false);

  return (
    <div className="mgr-list-stack">
      <div className="mgr-list-toolbar">
        <div>
          <p className="mgr-list-summary">
            <strong style={{ color: "var(--ink)" }}>{staffList.length}</strong> team member
            {staffList.length === 1 ? "" : "s"} with access to {venue.name}. Removing someone keeps
            your venue and bookings safe.
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {canTransferOwnership && (
            <button
              type="button"
              onClick={() => {
                setShowTransferModal(!showTransferModal);
                setConfirmTransfer(false);
              }}
              className="btn btn-secondary"
              style={{ fontSize: "12.5px" }}
            >
              <ArrowLeftRight size={14} aria-hidden="true" />
              Transfer Ownership
            </button>
          )}
          {canManageStaff && (
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className={`btn ${showAddForm ? "btn-secondary" : "btn-primary"}`}
              style={{ fontSize: "12.5px" }}
            >
              {showAddForm ? (
                <>
                  <X size={14} aria-hidden="true" /> Close Form
                </>
              ) : (
                <>
                  <UserPlus size={14} aria-hidden="true" /> Add Member
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {canTransferOwnership && showTransferModal && (
        <form
          className="mgr-alert-warn"
          style={{ display: "grid", gap: "10px" }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!confirmTransfer) {
              setConfirmTransfer(true);
              return;
            }
            setConfirmTransfer(false);
            onTransferOwnership(e);
          }}
        >
          <div>
            <strong>Transfer Primary Venue Ownership</strong>
            <p style={{ margin: "4px 0 0", opacity: 0.9 }}>
              Enter the successor manager&apos;s phone number. They become the primary owner; you
              remain on the team as an active manager.
            </p>
          </div>
          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            <input
              type="text"
              className="field"
              style={{ flex: 1, minWidth: "220px", fontSize: "13px" }}
              placeholder="e.g. 0911223344 or +251911223344"
              value={transferPhone}
              onChange={(e) => {
                setTransferPhone(e.target.value);
                setConfirmTransfer(false);
              }}
              required
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={transferring || !transferPhone}
              style={{ fontSize: "12.5px" }}
            >
              {transferring
                ? "Transferring…"
                : confirmTransfer
                  ? "Yes, Transfer Now"
                  : "Confirm Transfer"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowTransferModal(false);
                setTransferPhone("");
                setConfirmTransfer(false);
              }}
              className="btn btn-secondary"
              style={{ fontSize: "12.5px" }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {staffInviteModal && (
        <div className="mgr-alert-success" style={{ display: "grid", gap: "10px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: "12px",
            }}
          >
            <div>
              <strong style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                <Check size={16} aria-hidden="true" />
                Setup Link for {staffInviteModal.staffName}
              </strong>
              <p style={{ margin: "4px 0 0", opacity: 0.9 }}>
                Share this one-time link so they can set a password and sign in.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setStaffInviteModal(null);
                setCopiedStaffInvite(false);
              }}
              className="btn btn-secondary"
              style={{ padding: "4px 8px" }}
              aria-label="Close invite link"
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
              style={{
                flex: 1,
                minWidth: "240px",
                fontSize: "13px",
                fontFamily: "var(--font-mono), monospace",
              }}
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
              style={{ fontSize: "12.5px" }}
            >
              <Copy size={14} aria-hidden="true" />
              {copiedStaffInvite ? "Copied" : "Copy Link"}
            </button>
          </div>
        </div>
      )}

      {canManageStaff && showAddForm && (
        <form onSubmit={onAddStaff} className="card mgr-space-form">
          <h4
            style={{
              margin: 0,
              fontSize: "14px",
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: "6px",
              color: "var(--ink)",
            }}
          >
            <UserPlus size={16} aria-hidden="true" />
            Add Team Member
          </h4>
          <div className="form-grid-2col">
            <div>
              <label className="label" htmlFor="staff-name">Full Name</label>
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
              <label className="label" htmlFor="staff-phone">Mobile Phone Number</label>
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
              <label className="label" htmlFor="staff-role">Role</label>
              <select
                id="staff-role"
                className="field"
                value={newStaffRole}
                onChange={(e) => setNewStaffRole(e.target.value as any)}
              >
                <option value="manager">Manager (halls, bookings, quotes, photos)</option>
                <option value="receptionist">Receptionist (calendar &amp; bookings view)</option>
                <option value="owner">Co-Owner (full access)</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="staff-title">Job Title (optional)</label>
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
          <div className="mgr-space-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={staffSubmitting || !newStaffPhone}
              style={{ fontSize: "13px" }}
            >
              <UserPlus size={14} aria-hidden="true" />
              {staffSubmitting ? "Adding…" : "Add Team Member"}
            </button>
          </div>
        </form>
      )}

      {staffList.length === 0 ? (
        <div className="card mgr-empty-card">
          <Users size={28} className="mgr-empty-icon" aria-hidden="true" />
          <p style={{ margin: 0, fontWeight: 600, color: "var(--ink)" }}>No team members yet</p>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--muted)" }}>
            Add managers or receptionists above to share workspace access.
          </p>
        </div>
      ) : (
        <div className="mgr-list-card">
          <div className="mgr-list-scroll">
            <table className="mgr-list-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Phone</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th className="is-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {staffList.map((member) => {
                  const isConfirmingRemove = confirmRemoveId === member.accountId;
                  return (
                    <React.Fragment key={member.id}>
                      <tr className={`mgr-list-row ${member.isActive ? "" : "is-paused"}`}>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: "200px" }}>
                            <div className={`mgr-staff-avatar is-${member.role}`}>
                              {member.name.charAt(0).toUpperCase()}
                            </div>
                            <div style={{ minWidth: 0 }}>
                              <div className="mgr-space-title-line">
                                <strong>{member.name}</strong>
                                {member.isPrimaryOwner && (
                                  <span style={{ fontSize: "11px", color: "var(--teal)", fontWeight: 700 }}>
                                    Primary Owner
                                  </span>
                                )}
                              </div>
                              {member.title && (
                                <div className="mgr-space-note">{member.title}</div>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="mgr-tabular" style={{ whiteSpace: "nowrap" }}>
                          {member.phone}
                        </td>

                        <td>
                          <span
                            className={`mgr-pill ${member.role === "owner" ? "is-draft" : "is-teal"}`}
                            style={{ textTransform: "uppercase", fontSize: "10px" }}
                          >
                            {member.role}
                          </span>
                        </td>

                        <td>
                          <span className={`mgr-pill ${member.isActive ? "is-published" : "is-draft"}`}>
                            {member.isActive ? "Active" : "Deactivated"}
                          </span>
                        </td>

                        <td className="is-right">
                          {canManageStaff && (
                            <div className="mgr-row-actions">
                              <button
                                type="button"
                                onClick={() => onGetStaffInvite(member.accountId, member.name)}
                                className="btn btn-secondary"
                                style={{ fontSize: "12px", padding: "5px 9px" }}
                              >
                                <Link2 size={13} aria-hidden="true" />
                                Invite Link
                              </button>
                              {!member.isPrimaryOwner && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onToggleStaffStatus(member.accountId, member.isActive)}
                                    className="btn btn-secondary"
                                    style={{ fontSize: "12px", padding: "5px 9px" }}
                                  >
                                    {member.isActive ? "Deactivate" : "Activate"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmRemoveId(isConfirmingRemove ? null : member.accountId)
                                    }
                                    className="btn btn-secondary mgr-btn-danger"
                                    style={{ fontSize: "12px", padding: "5px 8px" }}
                                    aria-label={`Remove ${member.name}`}
                                  >
                                    <UserX size={14} aria-hidden="true" />
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>

                      {isConfirmingRemove && (
                        <tr>
                          <td colSpan={5} className="mgr-expand-cell">
                            <div className="mgr-inline-confirm">
                              <span style={{ flex: 1 }}>
                                Remove <strong>{member.name}</strong> from {venue.name}?
                              </span>
                              <button
                                type="button"
                                className="btn btn-secondary mgr-btn-danger"
                                style={{ fontSize: "12px", padding: "5px 12px" }}
                                onClick={() => {
                                  setConfirmRemoveId(null);
                                  onRemoveStaff(member.accountId, member.name);
                                }}
                              >
                                Remove
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ fontSize: "12px", padding: "5px 12px" }}
                                onClick={() => setConfirmRemoveId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
