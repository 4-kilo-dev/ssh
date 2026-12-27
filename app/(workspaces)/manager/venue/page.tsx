"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Building2,
  Calendar,
  Check,
  DoorOpen,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Lock,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import { PartnerSubscriptionLockGate } from "@/components/PartnerSubscriptionLockGate";
import { ManagerKpiDashboard } from "@/components/manager/ManagerKpiDashboard";
import { ManagerOverviewTab } from "@/components/manager/ManagerOverviewTab";
import { useSession } from "@/components/SessionProvider";

const VenueSettlementPanel = dynamic(
  () => import("@/components/VenueSettlementPanel").then((m) => m.VenueSettlementPanel),
  { ssr: false }
);
const ManagerHallsTab = dynamic(
  () => import("@/components/manager/ManagerHallsTab").then((m) => m.ManagerHallsTab),
  { ssr: false }
);
const ManagerPackagesTab = dynamic(
  () => import("@/components/manager/ManagerPackagesTab").then((m) => m.ManagerPackagesTab),
  { ssr: false }
);
const ManagerPhotosTab = dynamic(
  () => import("@/components/manager/ManagerPhotosTab").then((m) => m.ManagerPhotosTab),
  { ssr: false }
);
const ManagerCalendarTab = dynamic(
  () => import("@/components/manager/ManagerCalendarTab").then((m) => m.ManagerCalendarTab),
  { ssr: false }
);
const ManagerInquiriesTab = dynamic(
  () => import("@/components/manager/ManagerInquiriesTab").then((m) => m.ManagerInquiriesTab),
  { ssr: false }
);
const ManagerStaffTab = dynamic(
  () => import("@/components/manager/ManagerStaffTab").then((m) => m.ManagerStaffTab),
  { ssr: false }
);
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import { useChatSocket } from "@/lib/useChatSocket";
import type {
  Account,
  ActiveSlotBlock,
  BookingItem,
  Hall,
  InquiryItem,
  InquiryMessageItem,
  ManagerTabKey,
  MonthAvailabilityDay,
  PackageItem,
  StaffMember,
  TimelineSlot,
  Venue,
  VenueKpisData,
} from "@/components/manager/types";

const VALID_TABS: ManagerTabKey[] = [
  "overview",
  "halls",
  "packages",
  "photos",
  "calendar",
  "inquiries",
  "settlements",
  "staff",
  "all",
];

function ManagerVenueContent() {
  const searchParams = useSearchParams();
  const { account: sessionAccount, status: sessionStatus } = useSession();
  const [activeTab, setActiveTab] = useState<ManagerTabKey>("overview");

  const [account, setAccount] = useState<Account | null>(null);
  const [venue, setVenue] = useState<Venue | null>(null);
  const [halls, setHalls] = useState<Hall[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [kpis, setKpis] = useState<VenueKpisData | null>(null);
  const [kpisLoading, setKpisLoading] = useState(false);

  useEffect(() => {
    if (!statusMessage) return;

    const timeout = window.setTimeout(
      () => setStatusMessage(null),
      statusMessage.type === "success" ? 3200 : 8000,
    );

    return () => window.clearTimeout(timeout);
  }, [statusMessage]);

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
  const [isConciergeOperator, setIsConciergeOperator] = useState(false);
  const [editManagementMode, setEditManagementMode] = useState<"concierge_managed" | "co_managed" | "self_managed">("co_managed");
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

  // Schedule & manual block state
  const todayStr = new Date().toISOString().split("T")[0];
  const [selectedHall, setSelectedHall] = useState<Hall | null>(null);
  const [scheduleDate, setScheduleDate] = useState(todayStr);
  const [monthCursor, setMonthCursor] = useState(`${todayStr.slice(0, 7)}-01`);
  const [monthAvailability, setMonthAvailability] = useState<MonthAvailabilityDay[]>([]);
  const [monthAvailabilityLoading, setMonthAvailabilityLoading] = useState(false);
  const [timelineSlots, setTimelineSlots] = useState<TimelineSlot[]>([]);
  const [activeBlocks, setActiveBlocks] = useState<ActiveSlotBlock[]>([]);
  const [blockStartHour, setBlockStartHour] = useState("14:00");
  const [blockEndHour, setBlockEndHour] = useState("18:00");
  const [blockReason, setBlockReason] = useState("Off-platform wedding reception");
  const [blockSubmitting, setBlockSubmitting] = useState(false);

  // Bookings & Lifecycle state
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);

  // Inquiries & Conversations state
  const [inquiries, setInquiries] = useState<InquiryItem[]>([]);
  const [selectedInquiry, setSelectedInquiry] = useState<InquiryItem | null>(null);
  const [inquiryMessages, setInquiryMessages] = useState<InquiryMessageItem[]>([]);
  const [loadingInquiryMessages, setLoadingInquiryMessages] = useState(false);
  const activeInquiryIdRef = useRef<string | null>(null);
  const inquiryFetchAbortRef = useRef<AbortController | null>(null);
  const inquiryThreadCacheRef = useRef<
    Map<
      string,
      {
        messages: InquiryMessageItem[];
        linkedPayments: any[];
        hasConfirmed: boolean;
      }
    >
  >(new Map());
  const [inquiryLinkedPayments, setInquiryLinkedPayments] = useState<any[]>([]);
  const [inquiryHasConfirmed, setInquiryHasConfirmed] = useState(false);
  const [inquiryAttachmentUrl, setInquiryAttachmentUrl] = useState<string | null>(null);
  const [uploadingInquiryAttachment, setUploadingInquiryAttachment] = useState(false);
  const [inquiryQuotedTotal, setInquiryQuotedTotal] = useState("");
  const [inquiryQuotedDeposit, setInquiryQuotedDeposit] = useState("");
  const [inquiryModerationBanner, setInquiryModerationBanner] = useState<string | null>(null);
  const [inquiryBusyPaymentId, setInquiryBusyPaymentId] = useState<string | null>(null);
  const [replyContent, setReplyContent] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [decidingInquiry, setDecidingInquiry] = useState(false);

  // Venue & Hall Photos state
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoDeleting, setPhotoDeleting] = useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [hallPhotoUploadingId, setHallPhotoUploadingId] = useState<string | null>(null);
  const [hallPhotoDeletingUrl, setHallPhotoDeletingUrl] = useState<string | null>(null);

  // Staff & Team Management state
  const [managedVenues, setManagedVenues] = useState<Venue[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [newStaffPhone, setNewStaffPhone] = useState("");
  const [newStaffName, setNewStaffName] = useState("");
  const [newStaffRole, setNewStaffRole] = useState<"owner" | "manager" | "receptionist">("manager");
  const [newStaffTitle, setNewStaffTitle] = useState("");
  const [staffSubmitting, setStaffSubmitting] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferPhone, setTransferPhone] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [staffInviteModal, setStaffInviteModal] = useState<{ staffName: string; inviteUrl: string } | null>(null);
  const [copiedStaffInvite, setCopiedStaffInvite] = useState(false);

  useEffect(() => {
    const paramTab = searchParams.get("tab") as ManagerTabKey | null;
    if (paramTab && VALID_TABS.includes(paramTab)) {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  const switchTab = (tab: ManagerTabKey) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      params.set("tab", tab);
      window.history.replaceState(null, "", `/manager/venue?${params.toString()}`);
    }
  };

  useEffect(() => {
    return () => {
      if (photoPreview && photoPreview.startsWith("blob:")) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  const loadKpis = async (venueId: string) => {
    setKpisLoading(true);
    try {
      const res = await fetch(`/api/venues/${venueId}/kpis`);
      if (res.ok) {
        const data = await res.json();
        setKpis(data.kpis || null);
      } else {
        setKpis(null);
      }
    } catch {
      setKpis(null);
    } finally {
      setKpisLoading(false);
    }
  };

  const loadHallSchedule = async (hallId: string, date: string) => {
    if (!venue) return;
    try {
      const [availRes, blocksRes] = await Promise.all([
        fetch(`/api/venues/${venue.id}/halls/${hallId}/availability?date=${date}`),
        fetch(`/api/venues/${venue.id}/halls/${hallId}/blocks`),
      ]);
      if (availRes.ok) {
        const data = await availRes.json();
        setTimelineSlots(data.timeline?.slots || []);
      }
      if (blocksRes.ok) {
        const data = await blocksRes.json();
        setActiveBlocks(data.blocks || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const loadMonthAvailability = async (month: string) => {
    if (!venue) return;
    setMonthAvailabilityLoading(true);
    try {
      const monthStart = `${month.slice(0, 7)}-01`;
      const [year, monthNumber] = month.slice(0, 7).split("-").map(Number);
      const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
      const monthEnd = `${month.slice(0, 7)}-${String(lastDay).padStart(2, "0")}`;
      const res = await fetch(`/api/venues/${venue.id}/availability?from=${monthStart}&to=${monthEnd}`);
      if (res.ok) {
        const data = await res.json();
        setMonthAvailability(Array.isArray(data.days) ? data.days : []);
      } else {
        setMonthAvailability([]);
      }
    } catch {
      setMonthAvailability([]);
    } finally {
      setMonthAvailabilityLoading(false);
    }
  };

  useEffect(() => {
    const targetHall = selectedHall || halls[0] || null;
    if (targetHall && venue) {
      loadHallSchedule(targetHall.id, scheduleDate);
    }
  }, [selectedHall, halls, scheduleDate, venue?.id]);

  useEffect(() => {
    if (venue) loadMonthAvailability(monthCursor);
  }, [monthCursor, venue?.id]);

  const loadInquiryMessages = async (convId: string, silent = false) => {
    activeInquiryIdRef.current = convId;
    inquiryFetchAbortRef.current?.abort();
    const controller = new AbortController();
    inquiryFetchAbortRef.current = controller;
    if (!silent && !inquiryThreadCacheRef.current.has(convId)) {
      setLoadingInquiryMessages(true);
    }
    try {
      const res = await fetch(`/api/inquiries/${convId}`, { signal: controller.signal });
      if (res.ok) {
        const data = await res.json();
        if (controller.signal.aborted || activeInquiryIdRef.current !== convId) return;
        const messages = data.messages || [];
        const linkedPayments = Array.isArray(data.linkedPayments) ? data.linkedPayments : [];
        const confirmed = Array.isArray(data.linkedBookings)
          ? data.linkedBookings.some(
              (b: any) =>
                b.status === "confirmed" &&
                (!b.endTime || new Date(b.endTime).getTime() >= Date.now())
            )
          : false;
        inquiryThreadCacheRef.current.set(convId, {
          messages,
          linkedPayments,
          hasConfirmed: confirmed,
        });
        setInquiryMessages(messages);
        setInquiryLinkedPayments(linkedPayments);
        setInquiryHasConfirmed(confirmed);
      }
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return;
      console.error(err);
    } finally {
      if (!controller.signal.aborted && activeInquiryIdRef.current === convId) {
        setLoadingInquiryMessages(false);
      }
    }
  };

  const refreshData = async (targetVenueId?: string) => {
    setLoading(true);
    setStatusMessage(null);
    try {
      let resolvedAccount: Account | null = null;
      if (sessionStatus === "authenticated" && sessionAccount) {
        resolvedAccount = sessionAccount as Account;
      } else if (sessionStatus === "unauthenticated") {
        resolvedAccount = null;
      } else {
        const meRes = await fetch("/api/auth/me");
        if (meRes.ok) {
          const meData = await meRes.json();
          resolvedAccount = meData.account || null;
        }
      }

      if (!resolvedAccount) {
        setAccount(null);
        setVenue(null);
        setManagedVenues([]);
        setHalls([]);
        setPackages([]);
        setKpis(null);
        setLoading(false);
        return;
      }

      setAccount(resolvedAccount);

      const urlVenueId =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("venueId") || undefined
          : undefined;
      const effectiveTargetVenueId = targetVenueId || urlVenueId;

      if (
        resolvedAccount.role === "venue_manager" ||
        resolvedAccount.role === "super_admin" ||
        resolvedAccount.role === "ops_admin"
      ) {
        const managedUrl = effectiveTargetVenueId
          ? `/api/venues/managed?venueId=${encodeURIComponent(effectiveTargetVenueId)}`
          : "/api/venues/managed";
        const managedRes = await fetch(managedUrl);
        let myVenue: Venue | null = null;
        if (managedRes.ok) {
          const managedData = await managedRes.json();
          myVenue = managedData.venue || null;
          setIsConciergeOperator(Boolean(managedData.isConciergeOperator));
          setManagedVenues(managedData.venues || (myVenue ? [myVenue] : []));
          if (managedData.staff) {
            setStaffList(managedData.staff);
          }
        }

        if (!myVenue && resolvedAccount.role === "venue_manager") {
          const listRes = await fetch("/api/venues");
          if (listRes.ok) {
            const { venues } = await listRes.json();
            myVenue = venues.find((v: Venue) => v.managerId === resolvedAccount!.id) || null;
            if (myVenue) setManagedVenues([myVenue]);
          }
        }

        if (myVenue) {
          loadedSectionsRef.current.clear();
          setVenue(myVenue);
          setEditManagementMode(myVenue.managementMode || "co_managed");
          setEditStartingPrice(String(myVenue.startingPriceEtb ?? 0));
          setEditDepositType(myVenue.depositType === "fixed" ? "fixed" : "percentage");
          setEditDepositValue(String(myVenue.depositValue ?? 25));
          setHalls([]);
          setPackages([]);
          setBookings([]);
          setInquiries([]);
          setSelectedInquiry(null);
          setInquiryMessages([]);

          await loadKpis(myVenue.id);
        } else {
          setVenue(null);
          setHalls([]);
          setPackages([]);
          setBookings([]);
          setInquiries([]);
          setSelectedInquiry(null);
          setInquiryMessages([]);
          setKpis(null);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadedSectionsRef = useRef<Set<string>>(new Set());

  const loadStaffSection = async (venueId: string) => {
    const res = await fetch(`/api/venues/${venueId}/staff`);
    if (res.ok) {
      const data = await res.json();
      setStaffList(data.staff || []);
    }
  };

  const loadHallsSection = async (venueId: string) => {
    const res = await fetch(`/api/venues/${venueId}/halls`);
    if (res.ok) {
      const data = await res.json();
      setHalls(data.halls || []);
    }
  };

  const loadPackagesSection = async (venueId: string) => {
    const res = await fetch(`/api/venues/${venueId}/packages?includeInactive=true`);
    if (res.ok) {
      const data = await res.json();
      setPackages(data.packages || []);
    }
  };

  useEffect(() => {
    if (sessionStatus === "checking") return;
    refreshData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionStatus, sessionAccount?.id]);

  useEffect(() => {
    const vid = venue?.id;
    if (!vid) return;
    const loaded = loadedSectionsRef.current;

    const needsHalls =
      activeTab === "halls" || activeTab === "photos" || activeTab === "calendar" || activeTab === "all";
    const needsPackages = activeTab === "packages" || activeTab === "all";
    const needsBookings = activeTab === "calendar" || activeTab === "all";
    const needsInquiries = activeTab === "overview" || activeTab === "inquiries" || activeTab === "all";
    const needsStaff = activeTab === "staff" || activeTab === "all";

    if (needsHalls && !loaded.has("halls")) {
      loaded.add("halls");
      void loadHallsSection(vid);
    }
    if (needsPackages && !loaded.has("packages")) {
      loaded.add("packages");
      void loadPackagesSection(vid);
    }
    if (needsBookings && !loaded.has("bookings")) {
      loaded.add("bookings");
      void loadBookings(vid);
    }
    if (needsInquiries && !loaded.has("inquiries")) {
      loaded.add("inquiries");
      void loadInquiries(vid);
    }
    if (needsStaff && !loaded.has("staff")) {
      loaded.add("staff");
      void loadStaffSection(vid);
    }
  }, [venue?.id, activeTab]);

  const switchVenue = async (venueId: string) => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      params.set("venueId", venueId);
      window.history.replaceState(null, "", `/manager/venue?${params.toString()}`);
    }
    await refreshData(venueId);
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
      setStatusMessage({ type: "success", text: `Venue '${data.venue.name}' created successfully!` });
      await refreshData();
    } catch (err) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error creating venue" });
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
      setStatusMessage({ type: "success", text: `Hall '${data.hall.name}' added to ${venue.name}!` });
      await Promise.all([refreshData(venue.id), loadMonthAvailability(monthCursor)]);
    } catch (err) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error creating hall" });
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
      const res = await fetch(`/api/venues/${venue.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          managementMode: editManagementMode,
          startingPriceEtb: Number(editStartingPrice) || 0,
          depositType: editDepositType,
          depositValue: Number(editDepositValue) || 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update venue settings");
      setStatusMessage({ type: "success", text: "Venue management preference, pricing, and deposit policy updated." });
      await refreshData(venue.id);
    } catch (err) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error saving settings" });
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
      setStatusMessage({ type: "success", text: `Venue listing status updated to '${nextStatus}'.` });
      await refreshData(venue.id);
    } catch (err) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error updating listing status" });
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
      await refreshData(venue.id);
    } catch (err) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error creating package" });
    } finally {
      setPkgCreating(false);
    }
  };

  const handleDeletePackage = async (packageId: string, name: string) => {
    if (!venue || !confirm(`Delete package '${name}'?`)) return;
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/packages/${packageId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete package");
      }
      setStatusMessage({ type: "success", text: `Package '${name}' removed.` });
      await refreshData(venue.id);
    } catch (err) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error removing package" });
    }
  };

  const handleDeleteHall = async (hallId: string, name: string) => {
    if (!venue || !confirm(`Are you sure you want to delete hall '${name}'?`)) return;
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/halls/${hallId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete hall");
      }
      setStatusMessage({ type: "success", text: `Hall '${name}' deleted successfully.` });
      await Promise.all([refreshData(venue.id), loadMonthAvailability(monthCursor)]);
    } catch (err) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error deleting hall" });
    }
  };

  const handleDeleteVenue = async () => {
    if (!venue || !confirm(`Are you sure you want to delete venue '${venue.name}'? All its halls will be deleted!`)) return;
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
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error deleting venue" });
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
      const res = await fetch(`/api/venues/${venue.id}/photos`, { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to upload photo");
      setStatusMessage({ type: "success", text: "Photo uploaded and attached to venue successfully!" });
      setPhotoFile(null);
      if (photoPreview && photoPreview.startsWith("blob:")) URL.revokeObjectURL(photoPreview);
      setPhotoPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (data.photos) setVenue((prev) => (prev ? { ...prev, photos: data.photos } : prev));
      await loadKpis(venue.id);
    } catch (err) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error uploading photo" });
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleDeletePhoto = async (photoUrl: string) => {
    if (!venue || !confirm("Are you sure you want to remove this photo?")) return;
    setPhotoDeleting(photoUrl);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/photos?photoUrl=${encodeURIComponent(photoUrl)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete photo");
      setStatusMessage({ type: "success", text: "Photo removed successfully." });
      if (data.photos) setVenue((prev) => (prev ? { ...prev, photos: data.photos } : prev));
      await loadKpis(venue.id);
    } catch (err) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error deleting photo" });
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
      setStatusMessage({ type: "success", text: "Photo uploaded and attached to hall successfully!" });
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
      setStatusMessage({ type: "success", text: "Hall photo removed successfully." });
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

  const handleOpenHallSchedule = (hall: Hall) => {
    setSelectedHall(hall);
    switchTab("halls");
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
        text: `Staff member ${data.member.name} (${data.member.phone}) added successfully as ${data.member.role}!`,
      });
      setNewStaffPhone("");
      setNewStaffName("");
      setNewStaffTitle("");
      await refreshData(venue.id);
    } catch (err) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error adding staff member" });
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
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error generating invite link" });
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
      setStatusMessage({ type: "success", text: `Staff status updated to ${!currentActive ? "Active" : "Deactivated"}.` });
      await refreshData(venue.id);
    } catch (err) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error updating staff" });
    }
  };

  const handleRemoveStaff = async (staffAccountId: string, staffName: string) => {
    if (
      !venue ||
      !confirm(
        `Are you sure you want to remove '${staffName}' from this venue? They will no longer have access to manage bookings or halls.`
      )
    ) {
      return;
    }
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/staff?staffAccountId=${staffAccountId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove staff member");
      setStatusMessage({
        type: "success",
        text: `Staff member '${staffName}' removed successfully. Venue and bookings are preserved.`,
      });
      await refreshData(venue.id);
    } catch (err) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error removing staff" });
    }
  };

  const handleTransferOwnership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !venue ||
      !transferPhone ||
      !confirm(
        `Are you sure you want to transfer PRIMARY OWNERSHIP of '${venue.name}' to ${transferPhone}? You will remain on the team as an active manager.`
      )
    ) {
      return;
    }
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
        text: `Primary ownership of '${venue.name}' successfully transferred to ${transferPhone}!`,
      });
      setShowTransferModal(false);
      setTransferPhone("");
      await refreshData(venue.id);
    } catch (err) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error transferring ownership" });
    } finally {
      setTransferring(false);
    }
  };

  const handleCreateBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetHall = selectedHall || halls[0] || null;
    if (!venue || !targetHall) return;
    setBlockSubmitting(true);
    setStatusMessage(null);
    try {
      const startIso = new Date(`${scheduleDate}T${blockStartHour}:00+03:00`).toISOString();
      const endIso = new Date(`${scheduleDate}T${blockEndHour}:00+03:00`).toISOString();
      const res = await fetch(`/api/venues/${venue.id}/halls/${targetHall.id}/blocks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ startTime: startIso, endTime: endIso, reason: blockReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to block slot");
      setStatusMessage({
        type: "success",
        text: `Slot blocked: ${blockStartHour} - ${blockEndHour} on ${scheduleDate} (${blockReason})`,
      });
      await Promise.all([
        loadHallSchedule(targetHall.id, scheduleDate),
        loadMonthAvailability(monthCursor),
        loadKpis(venue.id),
      ]);
    } catch (err) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error creating block" });
    } finally {
      setBlockSubmitting(false);
    }
  };

  const handleReleaseBlock = async (blockId: string) => {
    const targetHall = selectedHall || halls[0] || null;
    if (!venue || !targetHall) return;
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/halls/${targetHall.id}/blocks/${blockId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to release block");
      }
      setStatusMessage({ type: "success", text: "Slot block released successfully. Time slot is now free." });
      await Promise.all([
        loadHallSchedule(targetHall.id, scheduleDate),
        loadMonthAvailability(monthCursor),
        loadKpis(venue.id),
      ]);
    } catch (err) {
      setStatusMessage({ type: "error", text: err instanceof Error ? err.message : "Error releasing block" });
    }
  };

  const loadBookings = async (targetVenueId?: string) => {
    setBookingsLoading(true);
    try {
      const vid = targetVenueId || venue?.id;
      const url = vid ? `/api/bookings?venueId=${encodeURIComponent(vid)}` : "/api/bookings";
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setBookings(Array.isArray(data) ? data : []);
      }
      if (vid) await loadKpis(vid);
    } catch (err) {
      console.error(err);
    } finally {
      setBookingsLoading(false);
    }
  };

  const handleConfirmBooking = async (bookingId: string) => {
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/bookings/${bookingId}/confirm`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to confirm booking");
      setStatusMessage({
        type: "success",
        text: `Booking ${bookingId.slice(0, 8)} confirmed! Manager re-verification complete.`,
      });
      await Promise.all([loadBookings(), loadMonthAvailability(monthCursor)]);
      const targetHall = selectedHall || halls[0] || null;
      if (targetHall) await loadHallSchedule(targetHall.id, scheduleDate);
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Confirmation failed" });
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    const reason = prompt("Enter cancellation reason (optional):") ?? undefined;
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/bookings/${bookingId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to cancel booking");
      setStatusMessage({
        type: "success",
        text: `Booking ${bookingId.slice(0, 8)} cancelled. All slot claims released immediately.`,
      });
      await Promise.all([loadBookings(), loadMonthAvailability(monthCursor)]);
      const targetHall = selectedHall || halls[0] || null;
      if (targetHall) await loadHallSchedule(targetHall.id, scheduleDate);
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Cancellation failed" });
    }
  };

  const loadInquiries = async (targetVenueId?: string) => {
    try {
      const vid = typeof targetVenueId === "string" ? targetVenueId : venue?.id;
      const url = vid ? `/api/inquiries?venueId=${encodeURIComponent(vid)}` : "/api/inquiries";
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setInquiries(Array.isArray(data) ? data : []);
      }
      if (vid) await loadKpis(vid);
    } catch (err) {
      console.error(err);
    }
  };

  const handleSelectInquiry = (inq: InquiryItem) => {
    activeInquiryIdRef.current = inq.id;
    setSelectedInquiry(inq);
    const cached = inquiryThreadCacheRef.current.get(inq.id);
    if (cached) {
      setInquiryMessages(cached.messages);
      setInquiryLinkedPayments(cached.linkedPayments);
      setInquiryHasConfirmed(cached.hasConfirmed);
      setLoadingInquiryMessages(false);
      void loadInquiryMessages(inq.id, true);
    } else {
      setInquiryMessages([]);
      setInquiryLinkedPayments([]);
      setInquiryHasConfirmed(false);
      setLoadingInquiryMessages(true);
      void loadInquiryMessages(inq.id, false);
    }
  };

  const handleUploadInquiryAttachment = async (file: File) => {
    setUploadingInquiryAttachment(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/uploads/receipt", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setInquiryAttachmentUrl(data.url);
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Attachment upload failed" });
    } finally {
      setUploadingInquiryAttachment(false);
    }
  };

  const handleVerifyInquiryPayment = async (paymentId: string, action: "approve" | "reject") => {
    setInquiryBusyPaymentId(paymentId);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/payments/${paymentId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          rejectionReason: action === "reject" ? "Transfer not confirmed in venue account" : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to verify payment");
      setStatusMessage({
        type: "success",
        text:
          action === "approve"
            ? "Confirmed Paid! Booking is held and credit deducted."
            : "Customer payment rejected.",
      });
      if (selectedInquiry) {
        await loadInquiryMessages(selectedInquiry.id);
      }
      await loadBookings();
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Failed to verify payment" });
    } finally {
      setInquiryBusyPaymentId(null);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInquiry || !replyContent.trim()) return;
    setSendingReply(true);
    setStatusMessage(null);
    setInquiryModerationBanner(null);
    try {
      const res = await fetch(`/api/inquiries/${selectedInquiry.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: replyContent,
          attachmentUrl: inquiryAttachmentUrl,
          quotedTotalEtb: inquiryQuotedTotal ? Number(inquiryQuotedTotal) : null,
          quotedDepositEtb: inquiryQuotedDeposit ? Number(inquiryQuotedDeposit) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send message");
      setReplyContent("");
      setInquiryAttachmentUrl(null);
      setInquiryQuotedTotal("");
      setInquiryQuotedDeposit("");
      sendTyping(false);
      if (data.moderationWarning) {
        setInquiryModerationBanner(data.moderationWarning);
      }
      await loadInquiryMessages(selectedInquiry.id);
      await loadInquiries();
      setStatusMessage({ type: "success", text: "Reply sent to customer!" });
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Error sending reply" });
    } finally {
      setSendingReply(false);
    }
  };

  const handleDecideInquiry = async (decision: "accepted" | "declined", dateAlreadyBooked = false) => {
    if (!selectedInquiry) return;
    setDecidingInquiry(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/inquiries/${selectedInquiry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, dateAlreadyBooked }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update inquiry");
      setSelectedInquiry((current) => current ? { ...current, ...data } : current);
      await Promise.all([loadInquiries(), loadInquiryMessages(selectedInquiry.id)]);
      if (decision === "declined" && dateAlreadyBooked) {
        await loadMonthAvailability(monthCursor);
      }
      setStatusMessage({ type: "success", text: decision === "accepted" ? "Booking request accepted. The chat can continue." : dateAlreadyBooked ? "Request declined and the entire date was locked." : "Booking request declined." });
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Failed to update inquiry" });
    } finally {
      setDecidingInquiry(false);
    }
  };

  const canViewFinancials = kpis ? kpis.canViewFinancials : true;

  const workspaceTabs: {
    id: ManagerTabKey;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    hidden?: boolean;
  }[] = [
    { id: "overview", label: "Overview & Profile", icon: <Building2 size={14} /> },
    { id: "halls", label: "Halls & Spaces", icon: <DoorOpen size={14} />, badge: halls.length },
    { id: "packages", label: "Packages", icon: <Layers size={14} />, badge: packages.length },
    {
      id: "photos",
      label: "Photos",
      icon: <ImageIcon size={14} />,
      badge:
        (venue?.photos?.length || 0) +
        halls.reduce((sum, h) => sum + (h.photos?.length || 0), 0),
    },
    { id: "calendar", label: "Calendar & Bookings", icon: <Calendar size={14} />, badge: bookings.length },
    { id: "inquiries", label: "Inquiries", icon: <MessageSquare size={14} />, badge: inquiries.length },
    { id: "settlements", label: "Settlements", icon: <Wallet size={14} />, hidden: !canViewFinancials },
    { id: "staff", label: "Team & Staff", icon: <Users size={14} />, badge: staffList.length },
    { id: "all", label: "All Sections", icon: <LayoutGrid size={14} /> },
  ];

  const showSection = (tab: ManagerTabKey) => activeTab === "all" || activeTab === tab;

  useRealtimeSubscription(
    ["venues", "availability", "bookings", "payments", "credits", "inquiries"],
    () => {
      if (!venue?.id) return;
      const loaded = loadedSectionsRef.current;
      if (loaded.has("bookings") || activeTab === "calendar" || activeTab === "all") {
        loadBookings(venue.id);
        loadMonthAvailability(monthCursor);
        const targetHall = selectedHall || halls[0] || null;
        if (targetHall) {
          loadHallSchedule(targetHall.id, scheduleDate);
        }
      }
      if (loaded.has("inquiries") || activeTab === "inquiries" || activeTab === "all") {
        loadInquiries(venue.id);
        if (selectedInquiry?.id) {
          loadInquiryMessages(selectedInquiry.id);
        }
      }
    },
    { enabled: Boolean(venue?.id) }
  );

  const { otherPartyTyping, sendTyping } = useChatSocket({
    enabled: Boolean(venue?.id) && (activeTab === "inquiries" || activeTab === "all"),
    threadKind: selectedInquiry ? "venue" : undefined,
    threadId: selectedInquiry?.id ?? null,
    onRefresh: () => {
      if (venue?.id) loadInquiries(venue.id);
      if (selectedInquiry?.id) loadInquiryMessages(selectedInquiry.id);
    },
  });

  return (
    <div className="page-stack manager-workspace-page">
      <header className="page-heading">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px" }}>
          <div>
            <p className="eyebrow">
              <Building2 size={14} aria-hidden="true" />
              <span>Venue workspace</span>
            </p>
            <h1>Venue &amp; Hall Management</h1>
            <p>Manage your venue profile, bookable spaces, availability calendar, team, and settlements.</p>
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <Link href="/vendors" className="btn btn-outline" style={{ fontSize: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
              <Sparkles size={14} /> Vendors Directory
            </Link>
            {(account?.role === "super_admin" || account?.role === "ops_admin") && (
              <Link href="/admin" className="btn btn-outline" style={{ fontSize: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
                <ShieldCheck size={14} /> Super Admin Control Center
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Status Messages */}
      {statusMessage && (
        <div
          className={statusMessage.type === "success" ? "demo-notice" : "conflict-alert"}
          style={
            statusMessage.type === "success"
              ? { borderColor: "var(--teal)", borderLeftColor: "var(--teal)", background: "var(--teal-soft)", color: "var(--teal-dark)" }
              : {}
          }
        >
          {statusMessage.type === "success" ? (
            <Check size={18} aria-hidden="true" style={{ marginTop: "2px", flexShrink: 0 }} />
          ) : (
            <ShieldAlert size={18} aria-hidden="true" style={{ marginTop: "2px", flexShrink: 0 }} />
          )}
          <div>
            <strong>{statusMessage.type === "success" ? "Operation Succeeded" : "Notice"}</strong>
            <p style={{ margin: "2px 0 0" }}>{statusMessage.text}</p>
          </div>
        </div>
      )}

      {/* Main Content */}
      {!account ||
      (account.role !== "venue_manager" &&
        account.role !== "super_admin" &&
        account.role !== "ops_admin") ? (
        <div className="card form-card" style={{ textAlign: "center", padding: "32px" }}>
          <Lock size={32} style={{ margin: "0 auto 12px", color: "var(--muted)" }} />
          <h2 style={{ fontSize: "18px", margin: "0 0 8px" }}>Venue Manager Authentication Required</h2>
          <p style={{ color: "var(--muted)", maxWidth: "440px", margin: "0 auto 20px", fontSize: "14px" }}>
            To manage venues and halls, sign in with a <strong>venue_manager</strong>,{" "}
            <strong>ops_admin</strong>, or <strong>super_admin</strong> account.
          </p>
          <div style={{ display: "flex", justifyContent: "center", gap: "10px" }}>
            <Link href="/login" className="btn btn-primary">
              Go to Manager Login
            </Link>
          </div>
        </div>
      ) : !venue ? (
        account.role === "super_admin" || account.role === "ops_admin" ? (
          <div className="card form-card" style={{ textAlign: "center", padding: "32px" }}>
            <Building2 size={32} style={{ margin: "0 auto 12px", color: "var(--teal)" }} />
            <h2 style={{ fontSize: "18px", margin: "0 0 8px" }}>No Concierge Venues Found Yet</h2>
            <p style={{ color: "var(--muted)", maxWidth: "460px", margin: "0 auto 20px", fontSize: "14px" }}>
              Onboard a partner or concierge-managed venue in the Admin Console first, then return here to enter their halls, pricing, photos, and bookings.
            </p>
            <div style={{ display: "flex", justifyContent: "center", gap: "10px" }}>
              <Link href="/admin?tab=onboard" className="btn btn-primary">
                Onboard a Venue &rarr;
              </Link>
            </div>
          </div>
        ) : (
          <form className="card form-card" onSubmit={handleCreateVenue}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
              <Building2 size={20} style={{ color: "var(--teal)" }} />
              <div>
                <h2 style={{ margin: 0, fontSize: "18px" }}>Register Your Venue</h2>
                <p style={{ margin: "2px 0 0", fontSize: "13px", color: "var(--muted)" }}>
                  Each manager owns one venue. Define your venue profile to begin adding bookable halls.
                </p>
              </div>
            </div>

            <div className="form-grid-2col" style={{ marginTop: "12px" }}>
              <div className="form-grid-full">
                <label className="label" htmlFor="venue-name">Venue Name <span aria-hidden="true">*</span></label>
                <input
                  id="venue-name"
                  className="field"
                  required
                  value={venueName}
                  onChange={(e) => setVenueName(e.target.value)}
                  placeholder="e.g. Imperial Palace Addis"
                />
              </div>

              <div>
                <label className="label" htmlFor="venue-area">Area / Subcity <span aria-hidden="true">*</span></label>
                <select id="venue-area" className="field" value={venueArea} onChange={(e) => setVenueArea(e.target.value)}>
                  <option value="Bole">Bole</option>
                  <option value="Kazanchis">Kazanchis</option>
                  <option value="Old Airport">Old Airport</option>
                  <option value="CMC">CMC</option>
                  <option value="Sar Bet">Sar Bet</option>
                  <option value="Piassa">Piassa</option>
                  <option value="Mexico">Mexico</option>
                  <option value="Yeka">Yeka</option>
                </select>
              </div>

              <div>
                <label className="label" htmlFor="venue-type">Venue Type <span aria-hidden="true">*</span></label>
                <select id="venue-type" className="field" value={venueType} onChange={(e) => setVenueType(e.target.value)}>
                  <option value="Hotel ballroom">Hotel ballroom</option>
                  <option value="Wedding hall">Wedding hall</option>
                  <option value="Garden venue">Garden venue</option>
                  <option value="Conference space">Conference space</option>
                </select>
              </div>

              <div className="form-grid-full">
                <label className="label" htmlFor="venue-desc">Description</label>
                <textarea
                  id="venue-desc"
                  className="field"
                  rows={3}
                  value={venueDesc}
                  onChange={(e) => setVenueDesc(e.target.value)}
                  placeholder="Tell guests about your venue location, atmosphere, and amenities..."
                />
              </div>
            </div>

            <div className="form-actions" style={{ marginTop: "20px" }}>
              <button type="submit" className="btn btn-primary" disabled={venueCreating || !venueName}>
                {venueCreating ? "Creating Venue..." : "Create Venue Profile"}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </form>
        )
      ) : (
        <div style={{ display: "grid", gap: "22px" }}>
          {/* Concierge Mode Banner */}
          {isConciergeOperator && (
            <div
              className="card"
              style={{
                padding: "14px 18px",
                background: "var(--teal-soft)",
                border: "1px solid var(--teal)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px",
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <ShieldCheck size={17} style={{ color: "var(--teal-dark)" }} />
                  <strong style={{ fontSize: "14px", color: "var(--teal-dark)" }}>
                    Concierge Mode — Editing on behalf of {venue.name}
                  </strong>
                  <span
                    className="pill"
                    style={{
                      fontSize: "10px",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      background: venue.listingStatus === "published" ? "#dcfce7" : "#fef3c7",
                      color: venue.listingStatus === "published" ? "#166534" : "#92400e",
                    }}
                  >
                    {venue.listingStatus || "published"}
                  </span>
                </div>
                <p style={{ margin: "4px 0 0", fontSize: "12px", color: "var(--teal-dark)" }}>
                  Every edit, hall, photo, package, booking confirmation, and inquiry reply is recorded in the platform audit log.
                </p>
              </div>
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                {venue.listingStatus !== "published" ? (
                  <button
                    type="button"
                    onClick={() => handleToggleListingStatus("published")}
                    className="btn btn-primary"
                    style={{ fontSize: "12px", padding: "6px 12px" }}
                  >
                    Publish Listing
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleToggleListingStatus("draft")}
                    className="btn btn-secondary"
                    style={{ fontSize: "12px", padding: "6px 12px" }}
                  >
                    Move to Draft
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Multi-Venue / Concierge Venue Switcher */}
          {(managedVenues.length > 1 || isConciergeOperator) && managedVenues.length > 0 && (
            <div
              className="card"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "12px",
                padding: "12px 18px",
                background: "var(--paper)",
                border: "1px solid var(--teal)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Building2 size={16} style={{ color: "var(--teal)" }} />
                <span style={{ fontSize: "13px", fontWeight: 700 }}>
                  {isConciergeOperator ? "Concierge Venue Selector:" : "Hospitality Group Venue Switcher:"}
                </span>
                <span style={{ fontSize: "12px", color: "var(--muted)" }}>
                  ({managedVenues.length} properties accessible)
                </span>
              </div>
              <select
                value={venue.id}
                onChange={(e) => switchVenue(e.target.value)}
                className="field"
                style={{ width: "auto", minWidth: "240px", padding: "6px 12px", fontSize: "13px" }}
              >
                {managedVenues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.area}) — {v.listingStatus || "published"}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Venue KPI Telemetry Dashboard */}
          {activeTab === "overview" && (
            <ManagerKpiDashboard kpis={kpis} loading={kpisLoading} onSelectTab={switchTab} activeTab={activeTab}
              inquiries={inquiries} onOpenInquiry={(inq) => { switchTab("inquiries"); handleSelectInquiry(inq); }} />
          )}

          <PartnerSubscriptionLockGate partnerType="venue" partnerId={venue.id}>
          {/* Sticky Desktop Workspace Navigation Tabs */}
          <nav className="manager-workspace-tabs" aria-label="Venue Workspace Sections">
            {workspaceTabs
              .filter((t) => !t.hidden)
              .map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchTab(tab.id)}
                  className={`manager-workspace-tab ${activeTab === tab.id ? "active" : ""}`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && <span className="manager-tab-badge">{tab.badge}</span>}
                </button>
              ))}
          </nav>

          {showSection("overview") && (
            <ManagerOverviewTab
              venue={venue}
              account={account}
              isConciergeOperator={isConciergeOperator}
              editManagementMode={editManagementMode}
              setEditManagementMode={setEditManagementMode}
              editStartingPrice={editStartingPrice}
              setEditStartingPrice={setEditStartingPrice}
              editDepositType={editDepositType}
              setEditDepositType={setEditDepositType}
              editDepositValue={editDepositValue}
              setEditDepositValue={setEditDepositValue}
              savingSettings={savingSettings}
              onSaveSettings={handleSaveSettings}
              onToggleListingStatus={handleToggleListingStatus}
              onDeleteVenue={handleDeleteVenue}
            />
          )}

          {showSection("halls") && (
            <ManagerHallsTab
              halls={halls}
              selectedHall={selectedHall}
              setSelectedHall={setSelectedHall}
              scheduleDate={scheduleDate}
              setScheduleDate={setScheduleDate}
              monthCursor={monthCursor}
              setMonthCursor={setMonthCursor}
              monthAvailability={monthAvailability}
              monthAvailabilityLoading={monthAvailabilityLoading}
              timelineSlots={timelineSlots}
              activeBlocks={activeBlocks}
              blockStartHour={blockStartHour}
              setBlockStartHour={setBlockStartHour}
              blockEndHour={blockEndHour}
              setBlockEndHour={setBlockEndHour}
              blockReason={blockReason}
              setBlockReason={setBlockReason}
              blockSubmitting={blockSubmitting}
              onCreateBlock={handleCreateBlock}
              onReleaseBlock={handleReleaseBlock}
              onDeleteHall={handleDeleteHall}
              hallPhotoUploadingId={hallPhotoUploadingId}
              hallPhotoDeletingUrl={hallPhotoDeletingUrl}
              onUploadHallPhoto={handleUploadHallPhoto}
              onDeleteHallPhoto={handleDeleteHallPhoto}
              hallName={hallName}
              setHallName={setHallName}
              hallCapacity={hallCapacity}
              setHallCapacity={setHallCapacity}
              hallSetting={hallSetting}
              setHallSetting={setHallSetting}
              hallPricePerDay={hallPricePerDay}
              setHallPricePerDay={setHallPricePerDay}
              hallMorningPrice={hallMorningPrice}
              setHallMorningPrice={setHallMorningPrice}
              hallEveningPrice={hallEveningPrice}
              setHallEveningPrice={setHallEveningPrice}
              hallNotes={hallNotes}
              setHallNotes={setHallNotes}
              hallCreating={hallCreating}
              onCreateHall={handleCreateHall}
            />
          )}

          {showSection("packages") && (
            <ManagerPackagesTab
              packages={packages}
              halls={halls}
              pkgName={pkgName}
              setPkgName={setPkgName}
              pkgPricingModel={pkgPricingModel}
              setPkgPricingModel={setPkgPricingModel}
              pkgPriceEtb={pkgPriceEtb}
              setPkgPriceEtb={setPkgPriceEtb}
              pkgHallId={pkgHallId}
              setPkgHallId={setPkgHallId}
              pkgMinGuests={pkgMinGuests}
              setPkgMinGuests={setPkgMinGuests}
              pkgMaxGuests={pkgMaxGuests}
              setPkgMaxGuests={setPkgMaxGuests}
              pkgDescription={pkgDescription}
              setPkgDescription={setPkgDescription}
              pkgCreating={pkgCreating}
              onCreatePackage={handleCreatePackage}
              onDeletePackage={handleDeletePackage}
            />
          )}

          {showSection("photos") && (
            <ManagerPhotosTab
              venue={venue}
              halls={halls}
              monthAvailability={monthAvailability}
              photoFile={photoFile}
              setPhotoFile={setPhotoFile}
              photoPreview={photoPreview}
              setPhotoPreview={setPhotoPreview}
              photoUploading={photoUploading}
              photoDeleting={photoDeleting}
              fileInputRef={fileInputRef}
              onFileChange={handleFileChange}
              onUploadPhoto={handleUploadPhoto}
              onDeletePhoto={handleDeletePhoto}
              hallPhotoUploadingId={hallPhotoUploadingId}
              hallPhotoDeletingUrl={hallPhotoDeletingUrl}
              onUploadHallPhoto={handleUploadHallPhoto}
              onDeleteHallPhoto={handleDeleteHallPhoto}
              onOpenHallSchedule={handleOpenHallSchedule}
            />
          )}

          {showSection("calendar") && (
            <ManagerCalendarTab
              halls={halls}
              selectedHall={selectedHall}
              setSelectedHall={setSelectedHall}
              scheduleDate={scheduleDate}
              setScheduleDate={setScheduleDate}
              monthCursor={monthCursor}
              setMonthCursor={setMonthCursor}
              monthAvailability={monthAvailability}
              monthAvailabilityLoading={monthAvailabilityLoading}
              timelineSlots={timelineSlots}
              activeBlocks={activeBlocks}
              blockStartHour={blockStartHour}
              setBlockStartHour={setBlockStartHour}
              blockEndHour={blockEndHour}
              setBlockEndHour={setBlockEndHour}
              blockReason={blockReason}
              setBlockReason={setBlockReason}
              blockSubmitting={blockSubmitting}
              onCreateBlock={handleCreateBlock}
              onReleaseBlock={handleReleaseBlock}
              bookings={bookings}
              bookingsLoading={bookingsLoading}
              onRefreshBookings={() => loadBookings()}
              onConfirmBooking={handleConfirmBooking}
              onCancelBooking={handleCancelBooking}
            />
          )}

          {showSection("inquiries") && (
            <ManagerInquiriesTab
              venueId={venue.id}
              venueName={venue.name}
              inquiries={inquiries}
              selectedInquiry={selectedInquiry}
              inquiryMessages={inquiryMessages}
              replyContent={replyContent}
              setReplyContent={setReplyContent}
              sendingReply={sendingReply}
              onRefreshInquiries={() => loadInquiries()}
              onSelectInquiry={handleSelectInquiry}
              onSendReply={handleSendReply}
              linkedPayments={inquiryLinkedPayments}
              hasConfirmedBooking={inquiryHasConfirmed}
              attachmentUrl={inquiryAttachmentUrl}
              onUploadAttachment={handleUploadInquiryAttachment}
              uploadingAttachment={uploadingInquiryAttachment}
              quotedTotalEtb={inquiryQuotedTotal}
              setQuotedTotalEtb={setInquiryQuotedTotal}
              quotedDepositEtb={inquiryQuotedDeposit}
              setQuotedDepositEtb={setInquiryQuotedDeposit}
              onVerifyPayment={handleVerifyInquiryPayment}
              busyPaymentId={inquiryBusyPaymentId}
              moderationBanner={inquiryModerationBanner}
              otherPartyTyping={otherPartyTyping}
              onTypingChange={sendTyping}
              loadingMessages={loadingInquiryMessages}
              decidingInquiry={decidingInquiry}
              onDecideInquiry={handleDecideInquiry}
            />
          )}

          {showSection("settlements") && canViewFinancials && (
            <VenueSettlementPanel
              venueId={venue.id}
              venueName={venue.name}
              onStatusMessage={setStatusMessage}
              onBookingsChanged={loadBookings}
            />
          )}

          {showSection("staff") && (
            <ManagerStaffTab
              venue={venue}
              staffList={staffList}
              showTransferModal={showTransferModal}
              setShowTransferModal={setShowTransferModal}
              transferPhone={transferPhone}
              setTransferPhone={setTransferPhone}
              transferring={transferring}
              onTransferOwnership={handleTransferOwnership}
              staffInviteModal={staffInviteModal}
              setStaffInviteModal={setStaffInviteModal}
              copiedStaffInvite={copiedStaffInvite}
              setCopiedStaffInvite={setCopiedStaffInvite}
              onGetStaffInvite={handleGetStaffInvite}
              onToggleStaffStatus={handleToggleStaffStatus}
              onRemoveStaff={handleRemoveStaff}
              newStaffName={newStaffName}
              setNewStaffName={setNewStaffName}
              newStaffPhone={newStaffPhone}
              setNewStaffPhone={setNewStaffPhone}
              newStaffRole={newStaffRole}
              setNewStaffRole={setNewStaffRole}
              newStaffTitle={newStaffTitle}
              setNewStaffTitle={setNewStaffTitle}
              staffSubmitting={staffSubmitting}
              onAddStaff={handleAddStaff}
            />
          )}
          </PartnerSubscriptionLockGate>
        </div>
      )}
    </div>
  );
}

export default function ManagerVenuePage() {
  return (
    <Suspense fallback={<div style={{ padding: "3rem", textAlign: "center", color: "var(--muted)" }}>Loading Venue Workspace...</div>}>
      <ManagerVenueContent />
    </Suspense>
  );
}
