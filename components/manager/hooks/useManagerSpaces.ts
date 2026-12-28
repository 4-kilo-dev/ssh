"use client";

import React, { useEffect, useRef, useState } from "react";
import type { Hall, PackageItem, Venue } from "../types";
import type { ManagerStatusMessage } from "../useManagerWorkspace";

interface UseManagerSpacesParams {
  venue: Venue | null;
  setVenue: React.Dispatch<React.SetStateAction<Venue | null>>;
  setManagedVenues: React.Dispatch<React.SetStateAction<Venue[]>>;
  halls: Hall[];
  setHalls: React.Dispatch<React.SetStateAction<Hall[]>>;
  selectedHall: Hall | null;
  setSelectedHall: React.Dispatch<React.SetStateAction<Hall | null>>;
  monthCursor: string;
  isOwnerOrConcierge: boolean;
  loadedSectionsRef: React.MutableRefObject<Set<string>>;
  setStatusMessage: React.Dispatch<React.SetStateAction<ManagerStatusMessage>>;
  refreshData: (targetVenueId?: string) => Promise<void>;
  loadKpis: (venueId: string) => Promise<void>;
  loadMonthAvailability: (month: string, targetVenueId?: string) => Promise<void>;
}

export function useManagerSpaces({
  venue,
  setVenue,
  setManagedVenues,
  setHalls,
  selectedHall,
  setSelectedHall,
  monthCursor,
  isOwnerOrConcierge,
  loadedSectionsRef,
  setStatusMessage,
  refreshData,
  loadKpis,
  loadMonthAvailability,
}: UseManagerSpacesParams) {
  // Create venue state
  const [venueName, setVenueName] = useState("");
  const [venueArea, setVenueArea] = useState("Bole");
  const [venueType, setVenueType] = useState("Hotel ballroom");
  const [venueDesc, setVenueDesc] = useState("");
  const [venueCreating, setVenueCreating] = useState(false);

  // Create hall state
  const [hallName, setHallName] = useState("");
  const [hallCapacity, setHallCapacity] = useState("200");
  const [hallSetting, setHallSetting] = useState("indoor");
  const [hallNotes, setHallNotes] = useState("");
  const [hallPricePerDay, setHallPricePerDay] = useState("0");
  const [hallMorningPrice, setHallMorningPrice] = useState("");
  const [hallEveningPrice, setHallEveningPrice] = useState("");
  const [hallCreating, setHallCreating] = useState(false);

  // Management Mode & Deposit Policy state
  const [editManagementMode, setEditManagementMode] = useState<
    "concierge_managed" | "co_managed" | "self_managed"
  >("co_managed");
  const [editStartingPrice, setEditStartingPrice] = useState("0");
  const [editDepositType, setEditDepositType] = useState<"percentage" | "fixed">("percentage");
  const [editDepositValue, setEditDepositValue] = useState("25");
  const [savingSettings, setSavingSettings] = useState(false);

  // Packages state
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [pkgName, setPkgName] = useState("");
  const [pkgDescription, setPkgDescription] = useState("");
  const [pkgPricingModel, setPkgPricingModel] = useState<"flat" | "per_guest">("flat");
  const [pkgPriceEtb, setPkgPriceEtb] = useState("");
  const [pkgHallId, setPkgHallId] = useState("");
  const [pkgMinGuests, setPkgMinGuests] = useState("");
  const [pkgMaxGuests, setPkgMaxGuests] = useState("");
  const [pkgCreating, setPkgCreating] = useState(false);

  // Venue & Hall Photos state
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoDeleting, setPhotoDeleting] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [hallPhotoUploadingId, setHallPhotoUploadingId] = useState<string | null>(null);
  const [hallPhotoDeletingUrl, setHallPhotoDeletingUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (photoPreview && photoPreview.startsWith("blob:")) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  const syncVenueSettings = (myVenue: Venue) => {
    setEditManagementMode(myVenue.managementMode || "co_managed");
    setEditStartingPrice(String(myVenue.startingPriceEtb ?? 0));
    setEditDepositType(myVenue.depositType === "fixed" ? "fixed" : "percentage");
    setEditDepositValue(String(myVenue.depositValue ?? 25));
  };

  const loadHallsSection = async (venueId: string) => {
    const res = await fetch(`/api/venues/${venueId}/halls`);
    if (res.ok) {
      const data = await res.json();
      const nextHalls: Hall[] = data.halls || [];
      setHalls(nextHalls);
      setSelectedHall((prev) =>
        prev && nextHalls.some((h) => h.id === prev.id)
          ? nextHalls.find((h) => h.id === prev.id) || null
          : null
      );
    }
  };

  const loadPackagesSection = async (venueId: string) => {
    const res = await fetch(`/api/venues/${venueId}/packages?includeInactive=true`);
    if (res.ok) {
      const data = await res.json();
      setPackages(data.packages || []);
    }
  };

  const handleCreateVenue = async (e: React.FormEvent) => {
    e.preventDefault();
    setVenueCreating(true);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/venues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: venueName,
          area: venueArea,
          type: venueType,
          description: venueDesc,
          amenities: ["Parking", "Wi-Fi", "Stage"],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create venue");
      setVenue(data.venue);
      setStatusMessage({ type: "success", text: `Venue '${data.venue.name}' created successfully.` });
      await refreshData(data.venue.id);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error creating venue",
      });
    } finally {
      setVenueCreating(false);
    }
  };

  const handleCreateHall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!venue) return;
    setHallCreating(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/halls`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: hallName,
          capacity: Number(hallCapacity),
          setting: hallSetting,
          notes: hallNotes,
          pricePerDayEtb: Number(hallPricePerDay) || 0,
          morningPriceEtb: hallMorningPrice ? Number(hallMorningPrice) : null,
          eveningPriceEtb: hallEveningPrice ? Number(hallEveningPrice) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create hall");
      setHallName("");
      setHallCapacity("200");
      setHallNotes("");
      setHallPricePerDay("0");
      setHallMorningPrice("");
      setHallEveningPrice("");
      setStatusMessage({ type: "success", text: `Hall '${data.hall.name}' added to ${venue.name}.` });
      loadedSectionsRef.current.add("halls");
      await Promise.all([
        loadHallsSection(venue.id),
        loadMonthAvailability(monthCursor, venue.id),
        loadKpis(venue.id),
      ]);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error creating hall",
      });
    } finally {
      setHallCreating(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!venue) return;
    setSavingSettings(true);
    setStatusMessage(null);
    try {
      const payload = {
        managementMode: editManagementMode,
        startingPriceEtb: Number(editStartingPrice) || 0,
        depositType: editDepositType,
        depositValue: Number(editDepositValue) || 0,
      };
      const res = await fetch(`/api/venues/${venue.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update venue settings");
      const updatedVenue: Venue = data.venue ? { ...venue, ...data.venue } : { ...venue, ...payload };
      setVenue(updatedVenue);
      setManagedVenues((prev) => prev.map((v) => (v.id === venue.id ? updatedVenue : v)));
      setStatusMessage({
        type: "success",
        text: "Management preference, pricing, and deposit policy saved.",
      });
      await loadKpis(venue.id);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error saving settings",
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleToggleListingStatus = async (nextStatus: "draft" | "published" | "archived") => {
    if (!venue) return;
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingStatus: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update listing status");
      const updatedVenue: Venue = data.venue
        ? { ...venue, ...data.venue }
        : { ...venue, listingStatus: nextStatus };
      setVenue(updatedVenue);
      setManagedVenues((prev) => prev.map((v) => (v.id === venue.id ? updatedVenue : v)));
      setStatusMessage({ type: "success", text: `Listing status updated to '${nextStatus}'.` });
      await loadKpis(venue.id);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error updating listing status",
      });
    }
  };

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!venue || !pkgName.trim() || !pkgPriceEtb) return;
    setPkgCreating(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/packages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: pkgName.trim(),
          description: pkgDescription.trim() || null,
          pricingModel: pkgPricingModel,
          priceEtb: Number(pkgPriceEtb),
          hallId: pkgHallId || null,
          minGuests: pkgMinGuests ? Number(pkgMinGuests) : null,
          maxGuests: pkgMaxGuests ? Number(pkgMaxGuests) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create package");
      setPkgName("");
      setPkgDescription("");
      setPkgPriceEtb("");
      setPkgHallId("");
      setPkgMinGuests("");
      setPkgMaxGuests("");
      setStatusMessage({
        type: "success",
        text: `Package '${data.package.name}' added (ETB ${Number(data.package.priceEtb).toLocaleString()}).`,
      });
      loadedSectionsRef.current.add("packages");
      await Promise.all([loadPackagesSection(venue.id), loadKpis(venue.id)]);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error creating package",
      });
    } finally {
      setPkgCreating(false);
    }
  };

  const handleUpdateVenueProfile = async (payload: {
    name: string;
    area: string;
    type: string;
    description: string;
    contactPhone: string;
    contactEmail: string;
    policies: string;
    amenities: string[];
    startingPriceEtb: number;
    depositType: "percentage" | "fixed";
    depositValue: number;
    managementMode?: "concierge_managed" | "co_managed" | "self_managed";
  }): Promise<boolean> => {
    if (!venue) return false;
    setSavingSettings(true);
    setStatusMessage(null);
    try {
      const body: Record<string, unknown> = {
        name: payload.name.trim(),
        area: payload.area,
        type: payload.type,
        description: payload.description.trim(),
        contactPhone: payload.contactPhone.trim(),
        contactEmail: payload.contactEmail.trim(),
        policies: payload.policies.trim(),
        amenities: payload.amenities,
        startingPriceEtb: Number(payload.startingPriceEtb) || 0,
        depositType: payload.depositType,
        depositValue: Number(payload.depositValue) || 0,
      };
      if (isOwnerOrConcierge && payload.managementMode) {
        body.managementMode = payload.managementMode;
      }
      const res = await fetch(`/api/venues/${venue.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update venue profile");
      const updatedVenue: Venue = data.venue
        ? { ...venue, ...data.venue }
        : { ...venue, ...(body as Partial<Venue>) };
      setVenue(updatedVenue);
      setManagedVenues((prev) => prev.map((v) => (v.id === venue.id ? updatedVenue : v)));
      syncVenueSettings(updatedVenue);
      setStatusMessage({ type: "success", text: "Venue profile saved." });
      await loadKpis(venue.id);
      return true;
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error saving venue profile",
      });
      return false;
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUpdateHall = async (
    hallId: string,
    payload: {
      name: string;
      capacity: number;
      setting: string;
      notes: string;
      pricePerDayEtb: number;
      morningPriceEtb: number | null;
      eveningPriceEtb: number | null;
    }
  ): Promise<boolean> => {
    if (!venue) return false;
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/halls/${hallId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update hall");
      const updatedHall: Hall = data.hall;
      setHalls((prev) => prev.map((h) => (h.id === hallId ? { ...h, ...updatedHall } : h)));
      setSelectedHall((prev) => (prev && prev.id === hallId ? { ...prev, ...updatedHall } : prev));
      setStatusMessage({ type: "success", text: `Hall '${updatedHall.name}' updated.` });
      await loadKpis(venue.id);
      return true;
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error updating hall",
      });
      return false;
    }
  };

  const handleUpdatePackage = async (
    packageId: string,
    payload: {
      name?: string;
      description?: string | null;
      pricingModel?: "flat" | "per_guest";
      priceEtb?: number;
      hallId?: string | null;
      minGuests?: number | null;
      maxGuests?: number | null;
      isActive?: boolean;
    }
  ): Promise<boolean> => {
    if (!venue) return false;
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/packages/${packageId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update package");
      const updatedPkg: PackageItem = data.package;
      setPackages((prev) =>
        prev.map((p) => (p.id === packageId ? { ...p, ...updatedPkg } : p))
      );
      setStatusMessage({
        type: "success",
        text:
          payload.isActive !== undefined && Object.keys(payload).length === 1
            ? `Package '${updatedPkg.name}' ${updatedPkg.isActive ? "activated" : "paused"}.`
            : `Package '${updatedPkg.name}' updated.`,
      });
      await loadKpis(venue.id);
      return true;
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error updating package",
      });
      return false;
    }
  };

  const handleDeletePackage = async (packageId: string, name: string) => {
    if (!venue) return;
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/packages/${packageId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete package");
      }
      setStatusMessage({ type: "success", text: `Package '${name}' removed.` });
      await Promise.all([loadPackagesSection(venue.id), loadKpis(venue.id)]);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error removing package",
      });
    }
  };

  const handleDeleteHall = async (hallId: string, name: string) => {
    if (!venue) return;
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/halls/${hallId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete hall");
      }
      if (selectedHall?.id === hallId) {
        setSelectedHall(null);
      }
      setStatusMessage({ type: "success", text: `Hall '${name}' deleted.` });
      await Promise.all([
        loadHallsSection(venue.id),
        loadMonthAvailability(monthCursor, venue.id),
        loadKpis(venue.id),
      ]);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error deleting hall",
      });
    }
  };

  const handleDeleteVenue = async () => {
    if (!venue) return;
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete venue");
      }
      setVenue(null);
      setHalls([]);
      setStatusMessage({ type: "success", text: "Venue and all its halls were deleted." });
      await refreshData();
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error deleting venue",
      });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setPhotoFile(file);
      setPhotoPreview(URL.createObjectURL(file));
    } else {
      setPhotoFile(null);
      setPhotoPreview(null);
    }
  };

  const handleUploadPhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!venue) return;
    if (!photoFile) {
      setStatusMessage({ type: "error", text: "Please select an image file to upload." });
      return;
    }
    setPhotoUploading(true);
    setStatusMessage(null);
    try {
      const formData = new FormData();
      formData.append("file", photoFile);
      const res = await fetch(`/api/venues/${venue.id}/photos`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to upload photo");
      setStatusMessage({ type: "success", text: "Venue photo uploaded." });
      setPhotoFile(null);
      if (photoPreview && photoPreview.startsWith("blob:")) URL.revokeObjectURL(photoPreview);
      setPhotoPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (data.photos) setVenue((prev) => (prev ? { ...prev, photos: data.photos } : prev));
      await loadKpis(venue.id);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error uploading photo",
      });
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleDeletePhoto = async (photoUrl: string) => {
    if (!venue || !confirm("Are you sure you want to remove this photo?")) return;
    setPhotoDeleting(photoUrl);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/venues/${venue.id}/photos?photoUrl=${encodeURIComponent(photoUrl)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete photo");
      setStatusMessage({ type: "success", text: "Photo removed." });
      if (data.photos) setVenue((prev) => (prev ? { ...prev, photos: data.photos } : prev));
      await loadKpis(venue.id);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error deleting photo",
      });
    } finally {
      setPhotoDeleting(null);
    }
  };

  const handleUploadHallPhoto = async (hallId: string, file: File): Promise<boolean> => {
    if (!venue) return false;
    setHallPhotoUploadingId(hallId);
    setStatusMessage(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/venues/${venue.id}/halls/${hallId}/photos`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to upload hall photo");
      if (data.photos) {
        setHalls((prev) =>
          prev.map((h) => (h.id === hallId ? { ...h, photos: data.photos } : h))
        );
        setSelectedHall((prev) =>
          prev && prev.id === hallId ? { ...prev, photos: data.photos } : prev
        );
      }
      setStatusMessage({ type: "success", text: "Hall photo uploaded." });
      await loadKpis(venue.id);
      return true;
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error uploading hall photo",
      });
      return false;
    } finally {
      setHallPhotoUploadingId(null);
    }
  };

  const handleDeleteHallPhoto = async (hallId: string, photoUrl: string) => {
    if (!venue || !confirm("Are you sure you want to remove this hall photo?")) return;
    setHallPhotoDeletingUrl(photoUrl);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/venues/${venue.id}/halls/${hallId}/photos?photoUrl=${encodeURIComponent(photoUrl)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete hall photo");
      if (data.photos) {
        setHalls((prev) =>
          prev.map((h) => (h.id === hallId ? { ...h, photos: data.photos } : h))
        );
        setSelectedHall((prev) =>
          prev && prev.id === hallId ? { ...prev, photos: data.photos } : prev
        );
      }
      setStatusMessage({ type: "success", text: "Hall photo removed." });
      await loadKpis(venue.id);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error deleting hall photo",
      });
    } finally {
      setHallPhotoDeletingUrl(null);
    }
  };

  return {
    // Create venue
    venueName,
    setVenueName,
    venueArea,
    setVenueArea,
    venueType,
    setVenueType,
    venueDesc,
    setVenueDesc,
    venueCreating,
    handleCreateVenue,

    // Venue settings & lifecycle
    editManagementMode,
    setEditManagementMode,
    editStartingPrice,
    setEditStartingPrice,
    editDepositType,
    setEditDepositType,
    editDepositValue,
    setEditDepositValue,
    savingSettings,
    syncVenueSettings,
    handleSaveSettings,
    handleUpdateVenueProfile,
    handleToggleListingStatus,
    handleDeleteVenue,

    // Halls
    hallName,
    setHallName,
    hallCapacity,
    setHallCapacity,
    hallSetting,
    setHallSetting,
    hallNotes,
    setHallNotes,
    hallPricePerDay,
    setHallPricePerDay,
    hallMorningPrice,
    setHallMorningPrice,
    hallEveningPrice,
    setHallEveningPrice,
    hallCreating,
    loadHallsSection,
    handleCreateHall,
    handleUpdateHall,
    handleDeleteHall,

    // Packages
    packages,
    setPackages,
    pkgName,
    setPkgName,
    pkgDescription,
    setPkgDescription,
    pkgPricingModel,
    setPkgPricingModel,
    pkgPriceEtb,
    setPkgPriceEtb,
    pkgHallId,
    setPkgHallId,
    pkgMinGuests,
    setPkgMinGuests,
    pkgMaxGuests,
    setPkgMaxGuests,
    pkgCreating,
    loadPackagesSection,
    handleCreatePackage,
    handleUpdatePackage,
    handleDeletePackage,

    // Photos
    photoFile,
    setPhotoFile,
    photoPreview,
    setPhotoPreview,
    photoUploading,
    photoDeleting,
    fileInputRef,
    handleFileChange,
    handleUploadPhoto,
    handleDeletePhoto,
    hallPhotoUploadingId,
    hallPhotoDeletingUrl,
    handleUploadHallPhoto,
    handleDeleteHallPhoto,
  };
}
