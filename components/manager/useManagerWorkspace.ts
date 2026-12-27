"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useSession } from "@/components/SessionProvider";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import { useManagerWorkspaceMeta } from "./ManagerWorkspaceContext";
import { useManagerCalendar } from "./hooks/useManagerCalendar";
import { useManagerInquiries } from "./hooks/useManagerInquiries";
import { useManagerSpaces } from "./hooks/useManagerSpaces";
import { useManagerTeam } from "./hooks/useManagerTeam";
import {
  resolveManagerTab,
  type Account,
  type Hall,
  type ManagerSectionKey,
  type ManagerSpacesSubTab,
  type ManagerTabKey,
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
  const [managedVenues, setManagedVenues] = useState<Venue[]>([]);
  const [memberRole, setMemberRole] = useState<"owner" | "manager" | "receptionist" | null>(null);
  const [isConciergeOperator, setIsConciergeOperator] = useState(false);
  const [halls, setHalls] = useState<Hall[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<ManagerStatusMessage>(null);
  const [kpis, setKpis] = useState<VenueKpisData | null>(null);
  const [kpisLoading, setKpisLoading] = useState(false);

  const loadedSectionsRef = useRef<Set<string>>(new Set());
  const refreshDataRef = useRef<(targetVenueId?: string) => Promise<void>>(async () => {});

  useEffect(() => {
    if (!statusMessage) return;
    const timeout = window.setTimeout(
      () => setStatusMessage(null),
      statusMessage.type === "success" ? 3200 : 8000
    );
    return () => window.clearTimeout(timeout);
  }, [statusMessage]);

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
  const canManageStaff = isOwnerOrConcierge || effectiveMemberRole === "manager";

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

  const calendar = useManagerCalendar({
    venueId: venue?.id ?? null,
    halls,
    activeSection,
    setStatusMessage,
    loadKpis,
  });

  const inquiries = useManagerInquiries({
    venueId: venue?.id ?? null,
    activeSection,
    monthCursor: calendar.monthCursor,
    setStatusMessage,
    loadKpis,
    loadBookings: calendar.loadBookings,
    loadMonthAvailability: calendar.loadMonthAvailability,
  });

  const spaces = useManagerSpaces({
    venue,
    setVenue,
    setManagedVenues,
    halls,
    setHalls,
    selectedHall: calendar.selectedHall,
    setSelectedHall: calendar.setSelectedHall,
    monthCursor: calendar.monthCursor,
    isOwnerOrConcierge,
    loadedSectionsRef,
    setStatusMessage,
    refreshData: (targetVenueId) => refreshDataRef.current(targetVenueId),
    loadKpis,
    loadMonthAvailability: calendar.loadMonthAvailability,
  });

  const team = useManagerTeam({
    venue,
    loadedSectionsRef,
    setStatusMessage,
    refreshData: (targetVenueId) => refreshDataRef.current(targetVenueId),
  });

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
        spaces.setPackages([]);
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
          setMemberRole(managedData.role || null);
          if (managedData.staff) {
            team.setStaffList(managedData.staff);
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
          inquiries.resetInquiriesState();
          calendar.resetCalendarState();
          setVenue(myVenue);
          spaces.syncVenueSettings(myVenue);
          setHalls([]);
          spaces.setPackages([]);
          await loadKpis(myVenue.id);
        } else {
          setVenue(null);
          setMemberRole(null);
          setHalls([]);
          spaces.setPackages([]);
          calendar.resetCalendarState();
          inquiries.resetInquiriesState();
          setKpis(null);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  refreshDataRef.current = refreshData;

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
      void spaces.loadHallsSection(vid);
    }
    if (needsPackages && !loaded.has("packages")) {
      loaded.add("packages");
      void spaces.loadPackagesSection(vid);
    }
    if (needsBookings && !loaded.has("bookings")) {
      loaded.add("bookings");
      void calendar.loadBookings(vid);
    }
    if (needsInquiries && !loaded.has("inquiries")) {
      loaded.add("inquiries");
      void inquiries.loadInquiries(vid);
    }
    if (needsStaff && !loaded.has("staff")) {
      loaded.add("staff");
      void team.loadStaffSection(vid);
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

  const handleOpenHallSchedule = (hall: Hall) => {
    calendar.setSelectedHall(hall);
    switchTab("calendar");
  };

  useRealtimeSubscription(
    ["venues", "availability", "bookings", "payments", "credits", "inquiries"],
    () => {
      if (!venue?.id) return;
      const loaded = loadedSectionsRef.current;
      if (loaded.has("bookings") || activeSection === "calendar") {
        void calendar.loadBookings(venue.id);
        void calendar.loadMonthAvailability(calendar.monthCursor);
        const targetHall = calendar.selectedHall || halls[0] || null;
        if (targetHall && activeSection === "calendar") {
          void calendar.loadHallSchedule(targetHall.id, calendar.scheduleDate);
        }
      }
      if (loaded.has("inquiries") || activeSection === "inquiries") {
        void inquiries.loadInquiries(venue.id);
        if (inquiries.selectedInquiry?.id) {
          void inquiries.loadInquiryMessages(inquiries.selectedInquiry.id);
        }
      }
      void loadKpis(venue.id);
    },
    { enabled: Boolean(venue?.id) }
  );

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
    venueName: spaces.venueName,
    setVenueName: spaces.setVenueName,
    venueArea: spaces.venueArea,
    setVenueArea: spaces.setVenueArea,
    venueType: spaces.venueType,
    setVenueType: spaces.setVenueType,
    venueDesc: spaces.venueDesc,
    setVenueDesc: spaces.setVenueDesc,
    venueCreating: spaces.venueCreating,
    handleCreateVenue: spaces.handleCreateVenue,

    // Venue settings & lifecycle
    editManagementMode: spaces.editManagementMode,
    setEditManagementMode: spaces.setEditManagementMode,
    editStartingPrice: spaces.editStartingPrice,
    setEditStartingPrice: spaces.setEditStartingPrice,
    editDepositType: spaces.editDepositType,
    setEditDepositType: spaces.setEditDepositType,
    editDepositValue: spaces.editDepositValue,
    setEditDepositValue: spaces.setEditDepositValue,
    savingSettings: spaces.savingSettings,
    handleSaveSettings: spaces.handleSaveSettings,
    handleUpdateVenueProfile: spaces.handleUpdateVenueProfile,
    handleToggleListingStatus: spaces.handleToggleListingStatus,
    handleDeleteVenue: spaces.handleDeleteVenue,

    // Halls
    halls,
    selectedHall: calendar.selectedHall,
    setSelectedHall: calendar.setSelectedHall,
    hallName: spaces.hallName,
    setHallName: spaces.setHallName,
    hallCapacity: spaces.hallCapacity,
    setHallCapacity: spaces.setHallCapacity,
    hallSetting: spaces.hallSetting,
    setHallSetting: spaces.setHallSetting,
    hallNotes: spaces.hallNotes,
    setHallNotes: spaces.setHallNotes,
    hallPricePerDay: spaces.hallPricePerDay,
    setHallPricePerDay: spaces.setHallPricePerDay,
    hallMorningPrice: spaces.hallMorningPrice,
    setHallMorningPrice: spaces.setHallMorningPrice,
    hallEveningPrice: spaces.hallEveningPrice,
    setHallEveningPrice: spaces.setHallEveningPrice,
    hallCreating: spaces.hallCreating,
    handleCreateHall: spaces.handleCreateHall,
    handleUpdateHall: spaces.handleUpdateHall,
    handleDeleteHall: spaces.handleDeleteHall,
    handleOpenHallSchedule,

    // Packages
    packages: spaces.packages,
    pkgName: spaces.pkgName,
    setPkgName: spaces.setPkgName,
    pkgDescription: spaces.pkgDescription,
    setPkgDescription: spaces.setPkgDescription,
    pkgPricingModel: spaces.pkgPricingModel,
    setPkgPricingModel: spaces.setPkgPricingModel,
    pkgPriceEtb: spaces.pkgPriceEtb,
    setPkgPriceEtb: spaces.setPkgPriceEtb,
    pkgHallId: spaces.pkgHallId,
    setPkgHallId: spaces.setPkgHallId,
    pkgMinGuests: spaces.pkgMinGuests,
    setPkgMinGuests: spaces.setPkgMinGuests,
    pkgMaxGuests: spaces.pkgMaxGuests,
    setPkgMaxGuests: spaces.setPkgMaxGuests,
    pkgCreating: spaces.pkgCreating,
    handleCreatePackage: spaces.handleCreatePackage,
    handleUpdatePackage: spaces.handleUpdatePackage,
    handleDeletePackage: spaces.handleDeletePackage,

    // Calendar & blocks
    scheduleDate: calendar.scheduleDate,
    setScheduleDate: calendar.setScheduleDate,
    monthCursor: calendar.monthCursor,
    setMonthCursor: calendar.setMonthCursor,
    monthAvailability: calendar.monthAvailability,
    monthAvailabilityLoading: calendar.monthAvailabilityLoading,
    timelineSlots: calendar.timelineSlots,
    activeBlocks: calendar.activeBlocks,
    blockStartHour: calendar.blockStartHour,
    setBlockStartHour: calendar.setBlockStartHour,
    blockEndHour: calendar.blockEndHour,
    setBlockEndHour: calendar.setBlockEndHour,
    blockReason: calendar.blockReason,
    setBlockReason: calendar.setBlockReason,
    blockSubmitting: calendar.blockSubmitting,
    handleCreateBlock: calendar.handleCreateBlock,
    handleQuickHold: calendar.handleQuickHold,
    handleReleaseBlock: calendar.handleReleaseBlock,

    // Bookings
    bookings: calendar.bookings,
    bookingsLoading: calendar.bookingsLoading,
    loadBookings: calendar.loadBookings,
    handleConfirmBooking: calendar.handleConfirmBooking,
    handleCancelBooking: calendar.handleCancelBooking,

    // Inquiries
    inquiries: inquiries.inquiries,
    selectedInquiry: inquiries.selectedInquiry,
    inquiryMessages: inquiries.inquiryMessages,
    loadingInquiryMessages: inquiries.loadingInquiryMessages,
    inquiryLinkedPayments: inquiries.inquiryLinkedPayments,
    inquiryHasConfirmed: inquiries.inquiryHasConfirmed,
    inquiryAttachmentUrl: inquiries.inquiryAttachmentUrl,
    uploadingInquiryAttachment: inquiries.uploadingInquiryAttachment,
    inquiryQuotedTotal: inquiries.inquiryQuotedTotal,
    setInquiryQuotedTotal: inquiries.setInquiryQuotedTotal,
    inquiryQuotedDeposit: inquiries.inquiryQuotedDeposit,
    setInquiryQuotedDeposit: inquiries.setInquiryQuotedDeposit,
    inquiryModerationBanner: inquiries.inquiryModerationBanner,
    inquiryBusyPaymentId: inquiries.inquiryBusyPaymentId,
    replyContent: inquiries.replyContent,
    setReplyContent: inquiries.setReplyContent,
    sendingReply: inquiries.sendingReply,
    decidingInquiry: inquiries.decidingInquiry,
    selectedInquiryAvailability: inquiries.selectedInquiryAvailability,
    otherPartyTyping: inquiries.otherPartyTyping,
    sendTyping: inquiries.sendTyping,
    loadInquiries: inquiries.loadInquiries,
    handleSelectInquiry: inquiries.handleSelectInquiry,
    handleUploadInquiryAttachment: inquiries.handleUploadInquiryAttachment,
    handleVerifyInquiryPayment: inquiries.handleVerifyInquiryPayment,
    handleSendReply: inquiries.handleSendReply,
    handleDecideInquiry: inquiries.handleDecideInquiry,

    // Photos
    photoFile: spaces.photoFile,
    setPhotoFile: spaces.setPhotoFile,
    photoPreview: spaces.photoPreview,
    setPhotoPreview: spaces.setPhotoPreview,
    photoUploading: spaces.photoUploading,
    photoDeleting: spaces.photoDeleting,
    fileInputRef: spaces.fileInputRef,
    handleFileChange: spaces.handleFileChange,
    handleUploadPhoto: spaces.handleUploadPhoto,
    handleDeletePhoto: spaces.handleDeletePhoto,
    hallPhotoUploadingId: spaces.hallPhotoUploadingId,
    hallPhotoDeletingUrl: spaces.hallPhotoDeletingUrl,
    handleUploadHallPhoto: spaces.handleUploadHallPhoto,
    handleDeleteHallPhoto: spaces.handleDeleteHallPhoto,

    // Staff
    staffList: team.staffList,
    newStaffPhone: team.newStaffPhone,
    setNewStaffPhone: team.setNewStaffPhone,
    newStaffName: team.newStaffName,
    setNewStaffName: team.setNewStaffName,
    newStaffRole: team.newStaffRole,
    setNewStaffRole: team.setNewStaffRole,
    newStaffTitle: team.newStaffTitle,
    setNewStaffTitle: team.setNewStaffTitle,
    staffSubmitting: team.staffSubmitting,
    showTransferModal: team.showTransferModal,
    setShowTransferModal: team.setShowTransferModal,
    transferPhone: team.transferPhone,
    setTransferPhone: team.setTransferPhone,
    transferring: team.transferring,
    staffInviteModal: team.staffInviteModal,
    setStaffInviteModal: team.setStaffInviteModal,
    copiedStaffInvite: team.copiedStaffInvite,
    setCopiedStaffInvite: team.setCopiedStaffInvite,
    handleAddStaff: team.handleAddStaff,
    handleGetStaffInvite: team.handleGetStaffInvite,
    handleToggleStaffStatus: team.handleToggleStaffStatus,
    handleRemoveStaff: team.handleRemoveStaff,
    handleTransferOwnership: team.handleTransferOwnership,
  };
}
