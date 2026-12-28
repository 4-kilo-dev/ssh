"use client";

import React, { Suspense } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  Check,
  DoorOpen,
  Image as ImageIcon,
  Layers,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { PartnerSubscriptionLockGate } from "@/components/PartnerSubscriptionLockGate";
import { ManagerKpiDashboard } from "@/components/manager/ManagerKpiDashboard";
import { ManagerOverviewTab } from "@/components/manager/ManagerOverviewTab";
import { useManagerWorkspace } from "@/components/manager/useManagerWorkspace";
import type { ManagerSpacesSubTab } from "@/components/manager/types";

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

function ManagerVenueContent() {
  const ws = useManagerWorkspace();
  const { account, venue, halls, packages, statusMessage, activeSection, spacesSubTab } = ws;

  const isStaffAuthorized =
    account &&
    (account.role === "venue_manager" ||
      account.role === "super_admin" ||
      account.role === "ops_admin");

  const spacesTabs: Array<{
    id: ManagerSpacesSubTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }> = [
    { id: "halls", label: "Halls & Pricing", icon: <DoorOpen size={14} />, count: halls.length || undefined },
    { id: "packages", label: "Packages", icon: <Layers size={14} />, count: packages.length || undefined },
    {
      id: "photos",
      label: "Photos",
      icon: <ImageIcon size={14} />,
      count:
        (venue?.photos?.length || 0) +
          halls.reduce((sum, h) => sum + (h.photos?.length || 0), 0) || undefined,
    },
    { id: "profile", label: "Venue Profile", icon: <Building2 size={14} /> },
  ];

  const isInquiriesFullBleed = Boolean(isStaffAuthorized && venue && activeSection === "inquiries");

  const statusBannerEl = statusMessage ? (
    <div
      className={`mgr-status-banner ${statusMessage.type === "success" ? "is-success" : "is-error"}`}
      role="status"
    >
      {statusMessage.type === "success" ? (
        <Check size={18} aria-hidden="true" className="mgr-status-icon" />
      ) : (
        <ShieldAlert size={18} aria-hidden="true" className="mgr-status-icon" />
      )}
      <div>
        <strong>{statusMessage.type === "success" ? "Saved" : "Notice"}</strong>
        <p>{statusMessage.text}</p>
      </div>
    </div>
  ) : null;

  const conciergeBannerEl =
    venue && ws.isConciergeOperator ? (
      <div className="card mgr-concierge-banner">
        <div>
          <div className="mgr-concierge-title-row">
            <ShieldCheck size={17} style={{ color: "var(--teal)" }} />
            <strong className="mgr-concierge-title">
              Concierge Mode — Editing on behalf of {venue.name}
            </strong>
            <span
              className={`mgr-pill ${venue.listingStatus === "published" ? "is-published" : "is-draft"}`}
            >
              {venue.listingStatus || "published"}
            </span>
          </div>
          <p className="mgr-concierge-sub">
            Every edit, hall, photo, package, booking confirmation, and reply is recorded in the
            platform audit log.
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          {venue.listingStatus !== "published" ? (
            <button
              type="button"
              onClick={() => ws.handleToggleListingStatus("published")}
              className="btn btn-primary"
              style={{ fontSize: "12px", padding: "6px 12px" }}
            >
              Publish Listing
            </button>
          ) : (
            <button
              type="button"
              onClick={() => ws.handleToggleListingStatus("draft")}
              className="btn btn-secondary"
              style={{ fontSize: "12px", padding: "6px 12px" }}
            >
              Move to Draft
            </button>
          )}
        </div>
      </div>
    ) : null;

  const venueSwitcherEl =
    venue && (ws.managedVenues.length > 1 || ws.isConciergeOperator) && ws.managedVenues.length > 0 ? (
      <div className="card mgr-venue-switcher">
        <div className="mgr-venue-switcher-label">
          <Building2 size={16} style={{ color: "var(--teal)" }} />
          <span>
            {ws.isConciergeOperator ? "Concierge Venue Selector:" : "Switch Property:"}
          </span>
          <span className="mgr-venue-switcher-count">
            ({ws.managedVenues.length} accessible)
          </span>
        </div>
        <select
          value={venue.id}
          onChange={(e) => ws.switchVenue(e.target.value)}
          className="field mgr-venue-switcher-select"
          aria-label="Switch managed venue"
        >
          {ws.managedVenues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name} ({v.area}) — {v.listingStatus || "published"}
            </option>
          ))}
        </select>
      </div>
    ) : null;

  if (isInquiriesFullBleed && venue) {
    const hasTopStrip = Boolean(statusBannerEl || conciergeBannerEl || venueSwitcherEl);
    return (
      <PartnerSubscriptionLockGate partnerType="venue" partnerId={venue.id}>
        <ManagerInquiriesTab
          venueId={venue.id}
          venueName={venue.name}
          topStripSlot={
            hasTopStrip ? (
              <>
                {statusBannerEl}
                {conciergeBannerEl}
                {venueSwitcherEl}
              </>
            ) : undefined
          }
          inquiries={ws.inquiries}
          selectedInquiry={ws.selectedInquiry}
          inquiryMessages={ws.inquiryMessages}
          replyContent={ws.replyContent}
          setReplyContent={ws.setReplyContent}
          sendingReply={ws.sendingReply}
          onRefreshInquiries={() => ws.loadInquiries()}
          onSelectInquiry={ws.handleSelectInquiry}
          onSendReply={ws.handleSendReply}
          linkedPayments={ws.inquiryLinkedPayments}
          hasConfirmedBooking={ws.inquiryHasConfirmed}
          attachmentUrl={ws.inquiryAttachmentUrl}
          onUploadAttachment={ws.handleUploadInquiryAttachment}
          uploadingAttachment={ws.uploadingInquiryAttachment}
          quotedTotalEtb={ws.inquiryQuotedTotal}
          setQuotedTotalEtb={ws.setInquiryQuotedTotal}
          quotedDepositEtb={ws.inquiryQuotedDeposit}
          setQuotedDepositEtb={ws.setInquiryQuotedDeposit}
          onVerifyPayment={ws.handleVerifyInquiryPayment}
          busyPaymentId={ws.inquiryBusyPaymentId}
          moderationBanner={ws.inquiryModerationBanner}
          otherPartyTyping={ws.otherPartyTyping}
          onTypingChange={ws.sendTyping}
          loadingMessages={ws.loadingInquiryMessages}
          decidingInquiry={ws.decidingInquiry}
          onDecideInquiry={ws.handleDecideInquiry}
          packages={packages}
          venueDepositType={venue.depositType === "fixed" ? "fixed" : "percentage"}
          venueDepositValue={venue.depositValue ?? 25}
          selectedDateAvailability={ws.selectedInquiryAvailability}
          canEdit={ws.canEditVenue}
        />
      </PartnerSubscriptionLockGate>
    );
  }

  return (
    <div className="page-stack manager-workspace-page">
      <header className="page-heading">
        <div className="mgr-header-row">
          <div>
            <p className="eyebrow">
              <Building2 size={14} aria-hidden="true" />
              <span>Venue workspace</span>
            </p>
            <h1>{venue ? venue.name : "Venue & Hall Management"}</h1>
            <p>
              {venue
                ? `${venue.area} · ${venue.type} — manage bookings, inquiries, spaces, and payments.`
                : "Manage your venue profile, bookable spaces, calendar, team, and payments."}
            </p>
            {account && venue && (
              <p className="muted" style={{ marginTop: "6px", fontSize: "12.5px" }}>
                {account.role === "super_admin" || account.role === "ops_admin"
                  ? `Signed in as ${account.role === "super_admin" ? "Super Admin" : "Operations Concierge"} · Acting in Concierge Mode for ${venue.name}`
                  : `Signed in as ${
                      ws.kpis?.memberRole === "owner"
                        ? "Owner"
                        : ws.kpis?.memberRole === "receptionist"
                          ? "Receptionist (view-only finances)"
                          : "Venue Manager"
                    } · ${venue.name}`}
              </p>
            )}
          </div>
          <div className="mgr-header-actions">
            <Link href="/vendors" className="btn btn-outline mgr-header-link">
              <Sparkles size={14} /> Vendors Directory
            </Link>
            {(account?.role === "super_admin" || account?.role === "ops_admin") && (
              <Link href="/admin" className="btn btn-outline mgr-header-link">
                <ShieldCheck size={14} /> Admin Console
              </Link>
            )}
          </div>
        </div>
      </header>

      {statusBannerEl}

      {ws.loading && !venue && !account ? (
        <div className="card mgr-empty-card" style={{ color: "var(--muted)" }}>
          Loading Venue Workspace…
        </div>
      ) : !isStaffAuthorized ? (
        <div className="card form-card mgr-empty-card">
          <Lock size={32} className="mgr-empty-icon" />
          <h2 className="mgr-empty-title">Venue Manager Sign-In Required</h2>
          <p className="mgr-empty-copy">
            To manage venues and halls, sign in with a venue manager, operations, or admin account.
          </p>
          <div className="mgr-empty-actions">
            <Link href="/login" className="btn btn-primary">
              Go to Sign In
            </Link>
          </div>
        </div>
      ) : !venue ? (
        account.role === "super_admin" || account.role === "ops_admin" ? (
          <div className="card form-card mgr-empty-card">
            <Building2 size={32} className="mgr-empty-icon is-teal" />
            <h2 className="mgr-empty-title">No Concierge Venues Found Yet</h2>
            <p className="mgr-empty-copy">
              Onboard a partner or concierge-managed venue in the Admin Console first, then return
              here to manage their halls, pricing, photos, and bookings.
            </p>
            <div className="mgr-empty-actions">
              <Link href="/admin?tab=onboard" className="btn btn-primary">
                Onboard a Venue &rarr;
              </Link>
            </div>
          </div>
        ) : (
          <form className="card form-card" onSubmit={ws.handleCreateVenue}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
              <Building2 size={20} style={{ color: "var(--teal)" }} />
              <div>
                <h2 style={{ margin: 0, fontSize: "18px" }}>Register Your Venue</h2>
                <p style={{ margin: "2px 0 0", fontSize: "13px", color: "var(--muted)" }}>
                  Create your venue profile to begin adding bookable halls.
                </p>
              </div>
            </div>

            <div className="form-grid-2col" style={{ marginTop: "12px" }}>
              <div className="form-grid-full">
                <label className="label" htmlFor="venue-name">
                  Venue Name <span aria-hidden="true">*</span>
                </label>
                <input
                  id="venue-name"
                  className="field"
                  required
                  value={ws.venueName}
                  onChange={(e) => ws.setVenueName(e.target.value)}
                  placeholder="e.g. Imperial Palace Addis"
                />
              </div>

              <div>
                <label className="label" htmlFor="venue-area">
                  Area / Subcity <span aria-hidden="true">*</span>
                </label>
                <select
                  id="venue-area"
                  className="field"
                  value={ws.venueArea}
                  onChange={(e) => ws.setVenueArea(e.target.value)}
                >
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
                <label className="label" htmlFor="venue-type">
                  Venue Type <span aria-hidden="true">*</span>
                </label>
                <select
                  id="venue-type"
                  className="field"
                  value={ws.venueType}
                  onChange={(e) => ws.setVenueType(e.target.value)}
                >
                  <option value="Hotel ballroom">Hotel ballroom</option>
                  <option value="Wedding hall">Wedding hall</option>
                  <option value="Garden venue">Garden venue</option>
                  <option value="Conference space">Conference space</option>
                </select>
              </div>

              <div className="form-grid-full">
                <label className="label" htmlFor="venue-desc">
                  Description
                </label>
                <textarea
                  id="venue-desc"
                  className="field"
                  rows={3}
                  value={ws.venueDesc}
                  onChange={(e) => ws.setVenueDesc(e.target.value)}
                  placeholder="Tell guests about your venue location, atmosphere, and amenities..."
                />
              </div>
            </div>

            <div className="form-actions" style={{ marginTop: "20px" }}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={ws.venueCreating || !ws.venueName}
              >
                {ws.venueCreating ? "Creating Venue..." : "Create Venue Profile"}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </form>
        )
      ) : (
        <div className="mgr-stack">
          {conciergeBannerEl}
          {venueSwitcherEl}

          <PartnerSubscriptionLockGate partnerType="venue" partnerId={venue.id}>
            <div className="mgr-stack">
              {activeSection === "overview" && (
                <ManagerKpiDashboard
                  kpis={ws.kpis}
                  loading={ws.kpisLoading}
                  onSelectTab={ws.switchTab}
                  activeTab={activeSection}
                  inquiries={ws.inquiries}
                  onOpenInquiry={(inq) => {
                    ws.switchTab("inquiries");
                    ws.handleSelectInquiry(inq);
                  }}
                />
              )}

              {activeSection === "calendar" && (
                <ManagerCalendarTab
                  halls={halls}
                  selectedHall={ws.selectedHall}
                  setSelectedHall={ws.setSelectedHall}
                  scheduleDate={ws.scheduleDate}
                  setScheduleDate={ws.setScheduleDate}
                  monthCursor={ws.monthCursor}
                  setMonthCursor={ws.setMonthCursor}
                  monthAvailability={ws.monthAvailability}
                  monthAvailabilityLoading={ws.monthAvailabilityLoading}
                  timelineSlots={ws.timelineSlots}
                  activeBlocks={ws.activeBlocks}
                  blockStartHour={ws.blockStartHour}
                  setBlockStartHour={ws.setBlockStartHour}
                  blockEndHour={ws.blockEndHour}
                  setBlockEndHour={ws.setBlockEndHour}
                  blockReason={ws.blockReason}
                  setBlockReason={ws.setBlockReason}
                  blockSubmitting={ws.blockSubmitting}
                  onCreateBlock={ws.handleCreateBlock}
                  onQuickHold={ws.handleQuickHold}
                  onReleaseBlock={ws.handleReleaseBlock}
                  bookings={ws.bookings}
                  bookingsLoading={ws.bookingsLoading}
                  onRefreshBookings={() => ws.loadBookings()}
                  onConfirmBooking={ws.handleConfirmBooking}
                  onCancelBooking={ws.handleCancelBooking}
                  canEdit={ws.canEditVenue}
                />
              )}


              {activeSection === "spaces" && (
                <>
                  <nav className="mgr-subtabs" aria-label="Venue and spaces sections">
                    {spacesTabs.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => ws.switchSpacesSubTab(tab.id)}
                        className={`mgr-subtab ${spacesSubTab === tab.id ? "active" : ""}`}
                        aria-current={spacesSubTab === tab.id ? "page" : undefined}
                      >
                        {tab.icon}
                        <span>{tab.label}</span>
                        {tab.count !== undefined && (
                          <span className="mgr-subtab-count">{tab.count}</span>
                        )}
                      </button>
                    ))}
                  </nav>

                  {spacesSubTab === "halls" && (
                    <ManagerHallsTab
                      halls={halls}
                      selectedHall={ws.selectedHall}
                      setSelectedHall={ws.setSelectedHall}
                      scheduleDate={ws.scheduleDate}
                      setScheduleDate={ws.setScheduleDate}
                      monthCursor={ws.monthCursor}
                      setMonthCursor={ws.setMonthCursor}
                      monthAvailability={ws.monthAvailability}
                      monthAvailabilityLoading={ws.monthAvailabilityLoading}
                      timelineSlots={ws.timelineSlots}
                      activeBlocks={ws.activeBlocks}
                      blockStartHour={ws.blockStartHour}
                      setBlockStartHour={ws.setBlockStartHour}
                      blockEndHour={ws.blockEndHour}
                      setBlockEndHour={ws.setBlockEndHour}
                      blockReason={ws.blockReason}
                      setBlockReason={ws.setBlockReason}
                      blockSubmitting={ws.blockSubmitting}
                      onCreateBlock={ws.handleCreateBlock}
                      onReleaseBlock={ws.handleReleaseBlock}
                      onDeleteHall={ws.handleDeleteHall}
                      onUpdateHall={ws.handleUpdateHall}
                      onOpenHallSchedule={ws.handleOpenHallSchedule}
                      onOpenPhotos={() => ws.switchSpacesSubTab("photos")}
                      canEdit={ws.canEditVenue}
                      hallPhotoUploadingId={ws.hallPhotoUploadingId}
                      hallPhotoDeletingUrl={ws.hallPhotoDeletingUrl}
                      onUploadHallPhoto={ws.handleUploadHallPhoto}
                      onDeleteHallPhoto={ws.handleDeleteHallPhoto}
                      hallName={ws.hallName}
                      setHallName={ws.setHallName}
                      hallCapacity={ws.hallCapacity}
                      setHallCapacity={ws.setHallCapacity}
                      hallSetting={ws.hallSetting}
                      setHallSetting={ws.setHallSetting}
                      hallPricePerDay={ws.hallPricePerDay}
                      setHallPricePerDay={ws.setHallPricePerDay}
                      hallMorningPrice={ws.hallMorningPrice}
                      setHallMorningPrice={ws.setHallMorningPrice}
                      hallEveningPrice={ws.hallEveningPrice}
                      setHallEveningPrice={ws.setHallEveningPrice}
                      hallNotes={ws.hallNotes}
                      setHallNotes={ws.setHallNotes}
                      hallCreating={ws.hallCreating}
                      onCreateHall={ws.handleCreateHall}
                    />
                  )}

                  {spacesSubTab === "packages" && (
                    <ManagerPackagesTab
                      packages={packages}
                      halls={halls}
                      pkgName={ws.pkgName}
                      setPkgName={ws.setPkgName}
                      pkgPricingModel={ws.pkgPricingModel}
                      setPkgPricingModel={ws.setPkgPricingModel}
                      pkgPriceEtb={ws.pkgPriceEtb}
                      setPkgPriceEtb={ws.setPkgPriceEtb}
                      pkgHallId={ws.pkgHallId}
                      setPkgHallId={ws.setPkgHallId}
                      pkgMinGuests={ws.pkgMinGuests}
                      setPkgMinGuests={ws.setPkgMinGuests}
                      pkgMaxGuests={ws.pkgMaxGuests}
                      setPkgMaxGuests={ws.setPkgMaxGuests}
                      pkgDescription={ws.pkgDescription}
                      setPkgDescription={ws.setPkgDescription}
                      pkgCreating={ws.pkgCreating}
                      onCreatePackage={ws.handleCreatePackage}
                      onUpdatePackage={ws.handleUpdatePackage}
                      onDeletePackage={ws.handleDeletePackage}
                      canEdit={ws.canEditVenue}
                    />
                  )}

                  {spacesSubTab === "photos" && (
                    <ManagerPhotosTab
                      venue={venue}
                      halls={halls}
                      monthAvailability={ws.monthAvailability}
                      photoFile={ws.photoFile}
                      setPhotoFile={ws.setPhotoFile}
                      photoPreview={ws.photoPreview}
                      setPhotoPreview={ws.setPhotoPreview}
                      photoUploading={ws.photoUploading}
                      photoDeleting={ws.photoDeleting}
                      fileInputRef={ws.fileInputRef}
                      onFileChange={ws.handleFileChange}
                      onUploadPhoto={ws.handleUploadPhoto}
                      onDeletePhoto={ws.handleDeletePhoto}
                      hallPhotoUploadingId={ws.hallPhotoUploadingId}
                      hallPhotoDeletingUrl={ws.hallPhotoDeletingUrl}
                      onUploadHallPhoto={ws.handleUploadHallPhoto}
                      onDeleteHallPhoto={ws.handleDeleteHallPhoto}
                      onOpenHallSchedule={ws.handleOpenHallSchedule}
                      canEdit={ws.canEditVenue}
                    />
                  )}

                  {spacesSubTab === "profile" && (
                    <ManagerOverviewTab
                      venue={venue}
                      account={account}
                      isConciergeOperator={ws.isConciergeOperator}
                      isOwnerOrConcierge={ws.isOwnerOrConcierge}
                      canEdit={ws.canEditVenue}
                      editManagementMode={ws.editManagementMode}
                      setEditManagementMode={ws.setEditManagementMode}
                      editStartingPrice={ws.editStartingPrice}
                      setEditStartingPrice={ws.setEditStartingPrice}
                      editDepositType={ws.editDepositType}
                      setEditDepositType={ws.setEditDepositType}
                      editDepositValue={ws.editDepositValue}
                      setEditDepositValue={ws.setEditDepositValue}
                      savingSettings={ws.savingSettings}
                      onSaveSettings={ws.handleSaveSettings}
                      onUpdateVenueProfile={ws.handleUpdateVenueProfile}
                      onToggleListingStatus={ws.handleToggleListingStatus}
                      onDeleteVenue={ws.handleDeleteVenue}
                    />
                  )}
                </>
              )}

              {activeSection === "settlements" &&
                (ws.canViewFinancials ? (
                  <VenueSettlementPanel
                    venueId={venue.id}
                    venueName={venue.name}
                    onStatusMessage={ws.setStatusMessage}
                    onBookingsChanged={() => ws.loadBookings()}
                  />
                ) : (
                  <div className="card mgr-empty-card">
                    <Lock size={28} className="mgr-empty-icon" />
                    <h2 className="mgr-empty-title">Payments &amp; Wallet Restricted</h2>
                    <p className="mgr-empty-copy">
                      Financial balances, receiving accounts, and payouts are only visible to venue
                      owners and managers.
                    </p>
                    <div className="mgr-empty-actions">
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => ws.switchTab("overview")}
                      >
                        Back to Home
                      </button>
                    </div>
                  </div>
                ))}

              {activeSection === "staff" && (
                <ManagerStaffTab
                  venue={venue}
                  staffList={ws.staffList}
                  showTransferModal={ws.showTransferModal}
                  setShowTransferModal={ws.setShowTransferModal}
                  transferPhone={ws.transferPhone}
                  setTransferPhone={ws.setTransferPhone}
                  transferring={ws.transferring}
                  onTransferOwnership={ws.handleTransferOwnership}
                  staffInviteModal={ws.staffInviteModal}
                  setStaffInviteModal={ws.setStaffInviteModal}
                  copiedStaffInvite={ws.copiedStaffInvite}
                  setCopiedStaffInvite={ws.setCopiedStaffInvite}
                  onGetStaffInvite={ws.handleGetStaffInvite}
                  onToggleStaffStatus={ws.handleToggleStaffStatus}
                  onRemoveStaff={ws.handleRemoveStaff}
                  newStaffName={ws.newStaffName}
                  setNewStaffName={ws.setNewStaffName}
                  newStaffPhone={ws.newStaffPhone}
                  setNewStaffPhone={ws.setNewStaffPhone}
                  newStaffRole={ws.newStaffRole}
                  setNewStaffRole={ws.setNewStaffRole}
                  newStaffTitle={ws.newStaffTitle}
                  setNewStaffTitle={ws.setNewStaffTitle}
                  staffSubmitting={ws.staffSubmitting}
                  onAddStaff={ws.handleAddStaff}
                  canManageStaff={ws.canManageStaff}
                  canTransferOwnership={ws.isOwnerOrConcierge}
                />
              )}
            </div>
          </PartnerSubscriptionLockGate>
        </div>
      )}
    </div>
  );
}

export default function ManagerVenuePage() {
  return (
    <Suspense
      fallback={
        <div style={{ padding: "3rem", textAlign: "center", color: "var(--muted)" }}>
          Loading Venue Workspace…
        </div>
      }
    >
      <ManagerVenueContent />
    </Suspense>
  );
}
