"use client";

import React, { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useSession } from "@/components/SessionProvider";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import { useChatSocket } from "@/lib/useChatSocket";
import { useManagerWorkspaceMeta } from "./ManagerWorkspaceContext";
import {
  buildAddisIso,
  monthRangeOf,
  monthStartOf,
  todayInAddis,
} from "./manager-dates";
import {
  resolveManagerTab,
  type Account,
  type ActiveSlotBlock,
  type BookingItem,
  type Hall,
  type InquiryItem,
  type InquiryMessageItem,
  type ManagerSectionKey,
  type ManagerSpacesSubTab,
  type ManagerTabKey,
  type MonthAvailabilityDay,
  type PackageItem,
  type StaffMember,
  type TimelineSlot,
  type Venue,
  type VenueKpisData,
} from "./types";

const VALID_SUBTABS: ManagerSpacesSubTab[] = ["halls", "packages", "photos", "profile"];

export type ManagerStatusMessage = { type: "success" | "error"; text: string } | null;

export function useManagerWorkspace() {
  const searchParams = useSearchParams();
  const { account: sessionAccount, status: sessionStatus } = useSession();
  const { setMeta, resetMeta } = useManagerWorkspaceMeta();

  const [activeSection, setActiveSection] = useState<ManagerSectionKey>("overview");
  const [spacesSubTab, setSpacesSubTab] = useState<ManagerSpacesSubTab>("halls");

  const [account, setAccount] = useState<Account | null>(null);
  const [venue, setVenue] = useState<Venue | null>(null);
  const [memberRole, setMemberRole] = useState<"owner" | "manager" | "receptionist" | null>(null);
  const [halls, setHalls] = useState<Hall[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<ManagerStatusMessage>(null);
  const [kpis, setKpis] = useState<VenueKpisData | null>(null);
  const [kpisLoading, setKpisLoading] = useState(false);

  useEffect(() => {
    if (!statusMessage) return;

    const timeout = window.setTimeout(
      () => setStatusMessage(null),
      statusMessage.type === "success" ? 3200 : 8000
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

  // Schedule & manual block state (EAT / UTC+3)
  const [todayStr] = useState(() => todayInAddis());
  const [selectedHall, setSelectedHall] = useState<Hall | null>(null);
  const [scheduleDate, setScheduleDate] = useState(todayStr);
  const [monthCursor, setMonthCursor] = useState(() => monthStartOf(todayStr));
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
  const inquiryAvailCacheRef = useRef<
    Map<
      string,
      {
        status: "open" | "partial" | "booked" | "unknown";
        freeHallsCount: number;
        totalHallsCount: number;
      }
    >
  >(new Map());
  const [selectedInquiryAvailability, setSelectedInquiryAvailability] = useState<{
    status: "open" | "partial" | "booked" | "unknown";
    freeHallsCount: number;
    totalHallsCount: number;
  } | null>(null);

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
  const [staffInviteModal, setStaffInviteModal] = useState<{
    staffName: string;
    inviteUrl: string;
  } | null>(null);
  const [copiedStaffInvite, setCopiedStaffInvite] = useState(false);

  const loadedSectionsRef = useRef<Set<string>>(new Set());

  // Sync URL params (?tab=..., ?section=..., ?subtab=...) into canonical section + sub-tab state
  useEffect(() => {
    const rawTab = searchParams.get("tab") || searchParams.get("section");
    const rawSubTab = searchParams.get("subtab") as ManagerSpacesSubTab | null;
    const resolved = resolveManagerTab(rawTab);
    setActiveSection(resolved.section);
    if (resolved.spacesSubTab) {
      setSpacesSubTab(resolved.spacesSubTab);
    } else if (rawSubTab && VALID_SUBTABS.includes(rawSubTab)) {
      setSpacesSubTab(rawSubTab);
    }
  }, [searchParams]);

  const switchTab = (tab: ManagerTabKey, subTab?: ManagerSpacesSubTab) => {
    const resolved = resolveManagerTab(tab);
    const nextSection = resolved.section;
    const nextSubTab = subTab ?? resolved.spacesSubTab;

    setActiveSection(nextSection);
    if (nextSection === "spaces" && nextSubTab) {
      setSpacesSubTab(nextSubTab);
    }

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      params.set("tab", nextSection);
      params.delete("section");
      if (nextSection === "spaces" && (nextSubTab || spacesSubTab)) {
        params.set("subtab", nextSubTab || spacesSubTab);
      } else {
        params.delete("subtab");
      }
      if (venue?.id && !params.get("venueId")) {
        params.set("venueId", venue.id);
      }
      window.history.replaceState(null, "", `/manager/venue?${params.toString()}`);
    }
  };

  const switchSpacesSubTab = (subTab: ManagerSpacesSubTab) => {
    switchTab("spaces", subTab);
  };

  useEffect(() => {
    return () => {
      if (photoPreview && photoPreview.startsWith("blob:")) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  useEffect(() => {
    return () => {
      inquiryFetchAbortRef.current?.abort();
    };
  }, []);

  const effectiveMemberRole = kpis?.memberRole ?? memberRole;
  const canViewFinancials = kpis
    ? kpis.canViewFinancials
    : effectiveMemberRole
      ? effectiveMemberRole !== "receptionist"
      : true;
  const canEditVenue = effectiveMemberRole ? effectiveMemberRole !== "receptionist" : true;
  const isOwnerOrConcierge =
    isConciergeOperator ||
    effectiveMemberRole === "owner" ||
    account?.role === "super_admin" ||
    account?.role === "ops_admin";
  const canManageStaff =
    isOwnerOrConcierge || effectiveMemberRole === "manager";

  // Keep left sidebar context synchronized with live venue metadata & KPI badges
  useEffect(() => {
    setMeta({
      venueId: venue?.id ?? null,
      venueName: venue?.name ?? null,
      venueArea: venue?.area ?? null,
      memberRole: effectiveMemberRole,
      canViewFinancials,
      badges: {
        pendingRequests: kpis?.capacity.pendingRequestsCount ?? 0,
        unreadInquiries: kpis?.funnel.unreadInquiriesCount ?? 0,
      },
    });
  }, [
    venue?.id,
    venue?.name,
    venue?.area,
    effectiveMemberRole,
    canViewFinancials,
    kpis?.capacity.pendingRequestsCount,
    kpis?.funnel.unreadInquiriesCount,
    setMeta,
  ]);

  useEffect(() => {
    return () => {
      resetMeta();
    };
  }, [resetMeta]);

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

  const loadMonthAvailability = async (month: string, targetVenueId?: string) => {
    const vid = targetVenueId || venue?.id;
    if (!vid) return;
    setMonthAvailabilityLoading(true);
    try {
      const { from, to } = monthRangeOf(month);
      const res = await fetch(`/api/venues/${vid}/availability?from=${from}&to=${to}`);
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
    if (targetHall && venue && activeSection === "calendar") {
      void loadHallSchedule(targetHall.id, scheduleDate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedHall, halls, scheduleDate, venue?.id, activeSection]);

  useEffect(() => {
    if (venue && (activeSection === "calendar" || activeSection === "spaces")) {
      void loadMonthAvailability(monthCursor);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthCursor, venue?.id, activeSection]);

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
    } catch (err) {
      console.error(err);
    } finally {
      setBookingsLoading(false);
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
    } catch (err) {
      console.error(err);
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
        setMemberRole(null);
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
          if (managedData.role) {
            setMemberRole(managedData.role);
          } else {
            setMemberRole(null);
          }
          if (managedData.staff) {
            setStaffList(managedData.staff);
            loadedSectionsRef.current.add("staff");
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
          inquiryThreadCacheRef.current.clear();
          inquiryAvailCacheRef.current.clear();
          setSelectedInquiryAvailability(null);
          setVenue(myVenue);
          setEditManagementMode(myVenue.managementMode || "co_managed");
          setEditStartingPrice(String(myVenue.startingPriceEtb ?? 0));
          setEditDepositType(myVenue.depositType === "fixed" ? "fixed" : "percentage");
          setEditDepositValue(String(myVenue.depositValue ?? 25));
          setSelectedHall(null);
          setHalls([]);
          setPackages([]);
          setBookings([]);
          setInquiries([]);
          setSelectedInquiry(null);
          setInquiryMessages([]);

          await loadKpis(myVenue.id);
        } else {
          setVenue(null);
          setMemberRole(null);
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

  useEffect(() => {
    if (sessionStatus === "checking") return;
    void refreshData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionStatus, sessionAccount?.id]);

  // Lazy-load only the data required by the active section / sub-tab
  useEffect(() => {
    const vid = venue?.id;
    if (!vid) return;
    const loaded = loadedSectionsRef.current;

    const needsHalls = activeSection === "spaces" || activeSection === "calendar";
    const needsPackages =
      activeSection === "inquiries" ||
      (activeSection === "spaces" && spacesSubTab === "packages");
    const needsBookings = activeSection === "calendar";
    const needsInquiries = activeSection === "overview" || activeSection === "inquiries";
    const needsStaff = activeSection === "staff";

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue?.id, activeSection, spacesSubTab]);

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
      if (updatedVenue.managementMode) setEditManagementMode(updatedVenue.managementMode);
      setEditStartingPrice(String(updatedVenue.startingPriceEtb ?? 0));
      setEditDepositType(updatedVenue.depositType === "fixed" ? "fixed" : "percentage");
      setEditDepositValue(String(updatedVenue.depositValue ?? 25));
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

  const handleOpenHallSchedule = (hall: Hall) => {
    setSelectedHall(hall);
    switchTab("calendar");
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

  const handleCreateBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetHall = selectedHall || halls[0] || null;
    if (!venue || !targetHall) return;
    setBlockSubmitting(true);
    setStatusMessage(null);
    try {
      const startIso = buildAddisIso(scheduleDate, blockStartHour);
      const endIso = buildAddisIso(scheduleDate, blockEndHour);
      const res = await fetch(`/api/venues/${venue.id}/halls/${targetHall.id}/blocks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ startTime: startIso, endTime: endIso, reason: blockReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to block slot");
      setStatusMessage({
        type: "success",
        text: `Slot held: ${blockStartHour}–${blockEndHour} on ${scheduleDate} (${blockReason}).`,
      });
      await Promise.all([
        loadHallSchedule(targetHall.id, scheduleDate),
        loadMonthAvailability(monthCursor, venue.id),
        loadKpis(venue.id),
      ]);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error creating block",
      });
    } finally {
      setBlockSubmitting(false);
    }
  };

  const handleQuickHold = async (params: {
    hallId: string;
    date: string;
    startHour: string;
    endHour: string;
    reason: string;
  }): Promise<boolean> => {
    if (!venue) return false;
    setBlockSubmitting(true);
    setStatusMessage(null);
    try {
      const startIso = buildAddisIso(params.date, params.startHour);
      const endIso = buildAddisIso(params.date, params.endHour);
      const res = await fetch(`/api/venues/${venue.id}/halls/${params.hallId}/blocks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startTime: startIso,
          endTime: endIso,
          reason: params.reason.trim() || "Walk-in / phone hold",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to hold slot");
      setStatusMessage({
        type: "success",
        text: `Slot held: ${params.startHour}–${params.endHour} on ${params.date}.`,
      });
      await Promise.all([
        loadMonthAvailability(monthCursor, venue.id),
        loadHallSchedule(params.hallId, params.date),
        loadKpis(venue.id),
      ]);
      return true;
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error holding slot",
      });
      return false;
    } finally {
      setBlockSubmitting(false);
    }
  };

  const handleReleaseBlock = async (blockId: string, hallIdOverride?: string) => {
    const targetHallId = hallIdOverride || selectedHall?.id || halls[0]?.id || null;
    if (!venue || !targetHallId) return;
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/venues/${venue.id}/halls/${targetHallId}/blocks/${blockId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to release block");
      }
      setStatusMessage({ type: "success", text: "Hold released. This time slot is free again." });
      await Promise.all([
        loadHallSchedule(targetHallId, scheduleDate),
        loadMonthAvailability(monthCursor, venue.id),
        loadKpis(venue.id),
      ]);
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Error releasing block",
      });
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
        text: `Booking #${bookingId.slice(0, 8)} confirmed.`,
      });
      const tasks: Promise<unknown>[] = [
        loadBookings(venue?.id),
        loadMonthAvailability(monthCursor),
      ];
      if (venue?.id) tasks.push(loadKpis(venue.id));
      const targetHall = selectedHall || halls[0] || null;
      if (targetHall) tasks.push(loadHallSchedule(targetHall.id, scheduleDate));
      await Promise.all(tasks);
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Confirmation failed" });
    }
  };

  const handleCancelBooking = async (bookingId: string, reason?: string) => {
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/bookings/${bookingId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason?.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to cancel booking");
      setStatusMessage({
        type: "success",
        text: `Booking #${bookingId.slice(0, 8)} cancelled. Time slots are now free.`,
      });
      const tasks: Promise<unknown>[] = [
        loadBookings(venue?.id),
        loadMonthAvailability(monthCursor),
      ];
      if (venue?.id) tasks.push(loadKpis(venue.id));
      const targetHall = selectedHall || halls[0] || null;
      if (targetHall) tasks.push(loadHallSchedule(targetHall.id, scheduleDate));
      await Promise.all(tasks);
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Cancellation failed" });
    }
  };

  useEffect(() => {
    const vid = venue?.id;
    const rawDate = selectedInquiry?.eventDate;
    if (!vid || !rawDate) {
      setSelectedInquiryAvailability(null);
      return;
    }
    const dateKey = rawDate.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      setSelectedInquiryAvailability(null);
      return;
    }
    const cacheKey = `${vid}:${dateKey}`;
    const cached = inquiryAvailCacheRef.current.get(cacheKey);
    if (cached) {
      setSelectedInquiryAvailability(cached);
      return;
    }
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch(
          `/api/venues/${encodeURIComponent(vid)}/availability?from=${dateKey}&to=${dateKey}`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (controller.signal.aborted) return;
        const day = Array.isArray(data.days) ? data.days[0] : null;
        const dayHalls = Array.isArray(day?.halls) ? day.halls : [];
        const totalHallsCount = dayHalls.length;
        const freeHallsCount = dayHalls.filter(
          (h: any) => h.free?.morning || h.free?.evening || h.free?.fullDay
        ).length;
        const status: "open" | "partial" | "booked" | "unknown" =
          totalHallsCount === 0
            ? "unknown"
            : freeHallsCount === totalHallsCount
              ? "open"
              : freeHallsCount > 0
                ? "partial"
                : "booked";
        const result = { status, freeHallsCount, totalHallsCount };
        inquiryAvailCacheRef.current.set(cacheKey, result);
        setSelectedInquiryAvailability(result);
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        setSelectedInquiryAvailability(null);
      }
    })();
    return () => controller.abort();
  }, [venue?.id, selectedInquiry?.eventDate]);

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
          rejectionReason:
            action === "reject" ? "Transfer not confirmed in venue account" : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to verify payment");
      setStatusMessage({
        type: "success",
        text:
          action === "approve"
            ? "Payment confirmed. Booking is held and credit deducted."
            : "Customer payment rejected.",
      });
      const tasks: Promise<unknown>[] = [loadBookings(venue?.id)];
      if (selectedInquiry) tasks.push(loadInquiryMessages(selectedInquiry.id));
      if (venue?.id) tasks.push(loadKpis(venue.id));
      await Promise.all(tasks);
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
      await Promise.all([loadInquiryMessages(selectedInquiry.id), loadInquiries(venue?.id)]);
      setStatusMessage({ type: "success", text: "Reply sent to customer." });
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Error sending reply" });
    } finally {
      setSendingReply(false);
    }
  };

  const handleDecideInquiry = async (
    decision: "accepted" | "declined",
    dateAlreadyBooked = false
  ) => {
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
      setSelectedInquiry((current) => (current ? { ...current, ...data } : current));
      const tasks: Promise<unknown>[] = [
        loadInquiries(venue?.id),
        loadInquiryMessages(selectedInquiry.id),
      ];
      if (venue?.id) tasks.push(loadKpis(venue.id));
      if (decision === "declined" && dateAlreadyBooked) {
        tasks.push(loadMonthAvailability(monthCursor));
      }
      await Promise.all(tasks);
      setStatusMessage({
        type: "success",
        text:
          decision === "accepted"
            ? "Booking request accepted. The chat can continue."
            : dateAlreadyBooked
              ? "Request declined and the entire date was locked."
              : "Booking request declined.",
      });
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Failed to update inquiry" });
    } finally {
      setDecidingInquiry(false);
    }
  };

  useRealtimeSubscription(
    ["venues", "availability", "bookings", "payments", "credits", "inquiries"],
    () => {
      if (!venue?.id) return;
      const loaded = loadedSectionsRef.current;
      if (loaded.has("bookings") || activeSection === "calendar") {
        void loadBookings(venue.id);
        void loadMonthAvailability(monthCursor);
        const targetHall = selectedHall || halls[0] || null;
        if (targetHall && activeSection === "calendar") {
          void loadHallSchedule(targetHall.id, scheduleDate);
        }
      }
      if (loaded.has("inquiries") || activeSection === "inquiries") {
        void loadInquiries(venue.id);
        if (selectedInquiry?.id) {
          void loadInquiryMessages(selectedInquiry.id);
        }
      }
      void loadKpis(venue.id);
    },
    { enabled: Boolean(venue?.id) }
  );

  const { otherPartyTyping, sendTyping } = useChatSocket({
    enabled: Boolean(venue?.id) && activeSection === "inquiries",
    threadKind: selectedInquiry ? "venue" : undefined,
    threadId: selectedInquiry?.id ?? null,
    onRefresh: () => {
      if (venue?.id) void loadInquiries(venue.id);
      if (selectedInquiry?.id) void loadInquiryMessages(selectedInquiry.id);
    },
  });

  return {
    // Navigation & identity
    activeSection,
    spacesSubTab,
    switchTab,
    switchSpacesSubTab,
    account,
    venue,
    managedVenues,
    loading,
    statusMessage,
    setStatusMessage,
    kpis,
    kpisLoading,
    canViewFinancials,
    canEditVenue,
    canManageStaff,
    isOwnerOrConcierge,
    isConciergeOperator,
    switchVenue,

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
    handleSaveSettings,
    handleUpdateVenueProfile,
    handleToggleListingStatus,
    handleDeleteVenue,

    // Halls
    halls,
    selectedHall,
    setSelectedHall,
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
    handleCreateHall,
    handleUpdateHall,
    handleDeleteHall,
    handleOpenHallSchedule,

    // Packages
    packages,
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
    handleCreatePackage,
    handleUpdatePackage,
    handleDeletePackage,

    // Calendar & blocks
    scheduleDate,
    setScheduleDate,
    monthCursor,
    setMonthCursor,
    monthAvailability,
    monthAvailabilityLoading,
    timelineSlots,
    activeBlocks,
    blockStartHour,
    setBlockStartHour,
    blockEndHour,
    setBlockEndHour,
    blockReason,
    setBlockReason,
    blockSubmitting,
    handleCreateBlock,
    handleQuickHold,
    handleReleaseBlock,

    // Bookings
    bookings,
    bookingsLoading,
    loadBookings,
    handleConfirmBooking,
    handleCancelBooking,

    // Inquiries
    inquiries,
    selectedInquiry,
    inquiryMessages,
    loadingInquiryMessages,
    inquiryLinkedPayments,
    inquiryHasConfirmed,
    inquiryAttachmentUrl,
    uploadingInquiryAttachment,
    inquiryQuotedTotal,
    setInquiryQuotedTotal,
    inquiryQuotedDeposit,
    setInquiryQuotedDeposit,
    inquiryModerationBanner,
    inquiryBusyPaymentId,
    replyContent,
    setReplyContent,
    sendingReply,
    decidingInquiry,
    selectedInquiryAvailability,
    otherPartyTyping,
    sendTyping,
    loadInquiries,
    handleSelectInquiry,
    handleUploadInquiryAttachment,
    handleVerifyInquiryPayment,
    handleSendReply,
    handleDecideInquiry,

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

    // Staff
    staffList,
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
    handleAddStaff,
    handleGetStaffInvite,
    handleToggleStaffStatus,
    handleRemoveStaff,
    handleTransferOwnership,
  };
}
