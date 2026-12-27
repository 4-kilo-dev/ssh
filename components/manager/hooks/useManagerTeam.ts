"use client";

import React, { useState } from "react";
import type { StaffMember, Venue } from "../types";
import type { ManagerStatusMessage } from "../useManagerWorkspace";

interface UseManagerTeamParams {
  venue: Venue | null;
  loadedSectionsRef: React.MutableRefObject<Set<string>>;
  setStatusMessage: React.Dispatch<React.SetStateAction<ManagerStatusMessage>>;
  refreshData: (targetVenueId?: string) => Promise<void>;
}

export function useManagerTeam({
  venue,
  loadedSectionsRef,
  setStatusMessage,
  refreshData,
}: UseManagerTeamParams) {
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [newStaffPhone, setNewStaffPhone] = useState("");
  const [newStaffName, setNewStaffName] = useState("");
  const [newStaffRole, setNewStaffRole] = useState<"owner" | "manager" | "receptionist">("manager");
  const [newStaffTitle, setNewStaffTitle] = useState("");
  const [staffSubmitting, setStaffSubmitting] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferPhone, setTransferPhone] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [staffInviteModal, setStaffInviteModal] = useState<{
    staffName: string;
    inviteUrl: string;
  } | null>(null);
  const [copiedStaffInvite, setCopiedStaffInvite] = useState(false);

  const loadStaffSection = async (venueId: string) => {
    const res = await fetch(`/api/venues/${venueId}/staff`);
    if (res.ok) {
      const data = await res.json();
      setStaffList(data.staff || []);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!venue || !newStaffPhone) return;
    setStaffSubmitting(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/staff`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: newStaffPhone,
          name: newStaffName || "Staff Member",
          role: newStaffRole,
          title: newStaffTitle || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add staff member");
      if (data.member?.inviteUrl) {
        setStaffInviteModal({ staffName: data.member.name, inviteUrl: data.member.inviteUrl });
      }
      setStatusMessage({
        type: "success",
        text: `Staff member ${data.member.name} (${data.member.phone}) added as ${data.member.role}.`,
      });
      setNewStaffPhone("");
      setNewStaffName("");
      setNewStaffTitle("");
      loadedSectionsRef.current.add("staff");
      await loadStaffSection(venue.id);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error adding staff member",
      });
    } finally {
      setStaffSubmitting(false);
    }
  };

  const handleGetStaffInvite = async (staffAccountId: string, staffName: string) => {
    if (!venue) return;
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/staff/invite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staffAccountId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate invite link");
      setStaffInviteModal({ staffName, inviteUrl: data.inviteUrl });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error generating invite link",
      });
    }
  };

  const handleToggleStaffStatus = async (staffAccountId: string, currentActive: boolean) => {
    if (!venue) return;
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/staff`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staffAccountId, isActive: !currentActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update staff status");
      setStatusMessage({
        type: "success",
        text: `Staff status updated to ${!currentActive ? "Active" : "Deactivated"}.`,
      });
      await loadStaffSection(venue.id);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error updating staff",
      });
    }
  };

  const handleRemoveStaff = async (staffAccountId: string, staffName: string) => {
    if (!venue) return;
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/staff?staffAccountId=${staffAccountId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove staff member");
      setStatusMessage({
        type: "success",
        text: `Staff member '${staffName}' removed. Venue and bookings are preserved.`,
      });
      await loadStaffSection(venue.id);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error removing staff member",
      });
    }
  };

  const handleTransferOwnership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!venue || !transferPhone) return;
    setTransferring(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newOwnerPhoneOrId: transferPhone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to transfer venue ownership");
      setStatusMessage({
        type: "success",
        text: `Primary ownership of '${venue.name}' transferred to ${transferPhone}.`,
      });
      setShowTransferModal(false);
      setTransferPhone("");
      await refreshData(venue.id);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error transferring ownership",
      });
    } finally {
      setTransferring(false);
    }
  };

  return {
    staffList,
    setStaffList,
    newStaffPhone,
    setNewStaffPhone,
    newStaffName,
    setNewStaffName,
    newStaffRole,
    setNewStaffRole,
    newStaffTitle,
    setNewStaffTitle,
    staffSubmitting,
    showTransferModal,
    setShowTransferModal,
    transferPhone,
    setTransferPhone,
    transferring,
    staffInviteModal,
    setStaffInviteModal,
    copiedStaffInvite,
    setCopiedStaffInvite,
    loadStaffSection,
    handleAddStaff,
    handleGetStaffInvite,
    handleToggleStaffStatus,
    handleRemoveStaff,
    handleTransferOwnership,
  };
}
