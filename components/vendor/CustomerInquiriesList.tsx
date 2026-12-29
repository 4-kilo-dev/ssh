"use client";

import React from "react";
import { CreditCard, ExternalLink } from "lucide-react";
import { Link } from "@/lib/nav";
import { ChatFaqChips } from "@/components/ChatFaqChips";
import { PartnerMessenger } from "@/components/messenger/PartnerMessenger";
import type { MessengerInfoRow } from "@/components/messenger/types";
import { formatETB } from "@/lib/format";
import { useCustomerInquiries } from "./useCustomerInquiries";
import { VenueCheckoutSlotPicker } from "./VenueCheckoutSlotPicker";

export function CustomerInquiries({
  initialSelectedId,
}: {
  initialSelectedId?: string;
} = {}) {
  const ci = useCustomerInquiries(initialSelectedId);
  const {
    locale,
    isWeb,
    isVenue,
    hasMatchingDetail,
    threadData,
    activeBooking,
    eventCompleted,
    activeTitle,
    requestStage,
    canProceedToPayment,
  } = ci;

  const agreedTotal = hasMatchingDetail
    ? isVenue
      ? Number(activeBooking?.agreedTotalEtb || activeBooking?.subtotalEtb || 0)
      : Number(threadData.inquiry?.agreedTotalEtb || 0)
    : 0;
  const amountPaid = hasMatchingDetail
    ? isVenue
      ? Number(activeBooking?.amountPaidEtb || 0)
      : Number(threadData.inquiry?.amountPaidEtb || 0)
    : 0;
  const directContact = hasMatchingDetail
    ? isVenue
      ? threadData.venueContact
      : threadData.inquiry?.vendorPhone || threadData.inquiry?.vendorEmail
        ? {
            contactPhone: threadData.inquiry.vendorPhone,
            contactEmail: threadData.inquiry.vendorEmail,
          }
        : null
    : null;
  const listingHref = hasMatchingDetail
    ? isVenue && threadData.conversation?.venueId
      ? `/venues/${threadData.conversation.venueId}`
      : !isVenue && threadData.inquiry?.vendorId
        ? `/vendors/${threadData.inquiry.vendorId}`
        : null
    : null;

  const infoEventRows: MessengerInfoRow[] = [];
  if (hasMatchingDetail) {
    const evtDate = isVenue ? threadData.conversation?.eventDate : threadData.inquiry?.eventDate;
    if (evtDate) infoEventRows.push({ label: "Event Date", value: evtDate, tabular: true });
    if (requestStage) infoEventRows.push({ label: "Stage", value: requestStage.label });
    if (directContact?.contactPhone) {
      infoEventRows.push({
        label: "Phone",
        value: (
          <a className="vnd-inline-link" href={`tel:${directContact.contactPhone}`}>
            {directContact.contactPhone}
          </a>
        ),
      });
    }
    if (directContact?.contactEmail) {
      infoEventRows.push({ label: "Email", value: directContact.contactEmail });
    }
  }

  const contactInherited = Boolean(
    hasMatchingDetail && isVenue && threadData.contactInheritedFromPriorBooking
  );
  const hasVenueQuote = Boolean(
    hasMatchingDetail &&
      isVenue &&
      ci.messages.some((m) => typeof m.quotedTotalEtb === "number" && m.quotedTotalEtb > 0)
  );
  const canProceedVenuePayment = Boolean(
    hasMatchingDetail &&
      isVenue &&
      !eventCompleted &&
      threadData.conversation?.bookingDecision !== "declined" &&
      (activeBooking || threadData.conversation?.bookingDecision === "accepted" || hasVenueQuote)
  );
  const canPayThread = Boolean(
    hasMatchingDetail &&
      !ci.isConfirmed &&
      (isVenue
        ? canProceedVenuePayment
        : canProceedToPayment && threadData.inquiry?.status !== "declined")
  );

  const infoDealContent = hasMatchingDetail ? (
    <div className="msg-kv-list">
      {contactInherited && (
        <p style={{ margin: "0 0 6px", fontSize: "12px", color: "var(--muted)", lineHeight: 1.45 }}>
          Contact unlocked from an earlier confirmed booking with this venue. Quote and payment
          tracking below apply only to this request.
        </p>
      )}
      {agreedTotal > 0 ? (
        <>
          <div className="msg-kv-row">
            <span className="msg-kv-label">Agreed Total</span>
            <span className="msg-kv-value msg-tabular">{formatETB(agreedTotal, locale)}</span>
          </div>
          <div className="msg-kv-row">
            <span className="msg-kv-label">Paid</span>
            <span className="msg-kv-value msg-tabular" style={{ color: "var(--success)" }}>
              {formatETB(amountPaid, locale)}
            </span>
          </div>
          <div className="msg-kv-row">
            <span className="msg-kv-label">Remaining</span>
            <span className="msg-kv-value msg-tabular">
              {formatETB(Math.max(0, agreedTotal - amountPaid), locale)}
            </span>
          </div>
        </>
      ) : ci.latestQuote ? (
        <>
          <div className="msg-kv-row">
            <span className="msg-kv-label">Quoted Total</span>
            <span className="msg-kv-value msg-tabular">
              {formatETB(ci.latestQuote.totalEtb, locale)}
            </span>
          </div>
          {ci.latestQuote.depositEtb ? (
            <div className="msg-kv-row">
              <span className="msg-kv-label">Requested Deposit</span>
              <span className="msg-kv-value msg-tabular" style={{ color: "var(--teal)" }}>
                {formatETB(ci.latestQuote.depositEtb, locale)}
              </span>
            </div>
          ) : null}
        </>
      ) : (
        <p style={{ margin: 0, fontSize: "12.5px", color: "var(--muted)" }}>
          {requestStage?.next || "Confirm a quote with the provider to proceed to payment."}
        </p>
      )}
    </div>
  ) : null;

  const topBannerSlot =
    hasMatchingDetail && eventCompleted && isVenue ? (
      <div className="msg-banner is-success">
        <div className="msg-banner-main">
          <span>
            <strong>Event completed.</strong> Planning another event with {activeTitle}? Start a
            fresh inquiry thread so dates, quotes, and payment protection stay separate.
          </span>
        </div>
        <Link
          className="btn btn-secondary"
          href={`/venues/${threadData.conversation.venueId}#venue-inquiry-box`}
        >
          New Event Inquiry
        </Link>
      </div>
    ) : hasMatchingDetail && isVenue && ci.showSlotPicker && !activeBooking ? (
      <VenueCheckoutSlotPicker
        locale={locale}
        halls={ci.venueCatalog.halls}
        packages={ci.venueCatalog.packages}
        slotHallId={ci.slotHallId}
        setSlotHallId={ci.setSlotHallId}
        slotPackageId={ci.slotPackageId}
        setSlotPackageId={ci.setSlotPackageId}
        slotDate={ci.slotDate}
        setSlotDate={ci.setSlotDate}
        slotGuests={ci.slotGuests}
        setSlotGuests={ci.setSlotGuests}
        slotStartHour={ci.slotStartHour}
        setSlotStartHour={ci.setSlotStartHour}
        slotEndHour={ci.slotEndHour}
        setSlotEndHour={ci.setSlotEndHour}
        holdingCheckout={ci.holdingCheckout}
        onConfirm={() => void ci.handleVenueProceedToPayment()}
        onCancel={() => ci.setShowSlotPicker(false)}
      />
    ) : hasMatchingDetail && canPayThread && ci.latestQuote ? (
      <div className="msg-banner is-quote">
        <div className="msg-banner-main">
          <strong>
            Official quote received: {formatETB(ci.latestQuote.totalEtb, locale)}
          </strong>
          <span className="msg-banner-quote-meta msg-tabular">
            {ci.latestQuote.depositEtb
              ? `Requested deposit: ${formatETB(ci.latestQuote.depositEtb, locale)} · Accept this quote to go straight to deposit payment.`
              : "Accept this quote to go straight to deposit payment."}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={ci.holdingCheckout}
          onClick={() => void ci.handleSendDepositFromQuote()}
        >
          <CreditCard size={14} aria-hidden="true" />{" "}
          {ci.holdingCheckout ? "Opening Deposit Page…" : "Accept & Pay Deposit"}
        </button>
      </div>
    ) : hasMatchingDetail && canPayThread && !ci.latestQuote ? (
      <div className="msg-banner is-quote">
        <div className="msg-banner-main">
          <strong>
            {isVenue && threadData.conversation?.bookingDecision === "accepted"
              ? "Booking request accepted"
              : "Ready for deposit payment"}
          </strong>
          <span className="msg-banner-quote-meta">
            Continue to deposit funds on Checkout to confirm your booking.
          </span>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={ci.holdingCheckout}
          onClick={() => void ci.handleSendDepositFromQuote()}
        >
          <CreditCard size={14} aria-hidden="true" />{" "}
          {ci.holdingCheckout ? "Opening Deposit Page…" : "Continue to Deposit"}
        </button>
      </div>
    ) : null;

  const paymentCta = hasMatchingDetail ? (
    !isVenue ? (
      canProceedToPayment ? (
        <button
          type="button"
          className="btn btn-primary"
          style={{ width: "100%" }}
          disabled={ci.holdingCheckout}
          onClick={() => void ci.handleVendorProceedToPayment()}
        >
          <CreditCard size={14} aria-hidden="true" />{" "}
          {ci.holdingCheckout ? "Preparing..." : "Proceed to Payment"}
        </button>
      ) : null
    ) : eventCompleted ? (
      <Link
        className="btn btn-primary"
        style={{ width: "100%", justifyContent: "center" }}
        href={`/venues/${threadData.conversation.venueId}#venue-inquiry-box`}
      >
        Start New Event Inquiry
      </Link>
    ) : activeBooking && canProceedVenuePayment ? (
      <button
        type="button"
        className="btn btn-primary"
        style={{ width: "100%" }}
        disabled={ci.holdingCheckout}
        onClick={() => void ci.handleVenueProceedToPayment(activeBooking.id)}
      >
        <CreditCard size={14} aria-hidden="true" />{" "}
        {ci.holdingCheckout ? "Locking 30m Hold..." : "Proceed to Payment"}
      </button>
    ) : canProceedVenuePayment ? (
      <button
        type="button"
        className="btn btn-primary"
        style={{ width: "100%" }}
        onClick={() => ci.setShowSlotPicker((v) => !v)}
      >
        <CreditCard size={14} aria-hidden="true" />{" "}
        {ci.showSlotPicker ? "Hide Slot Selector" : "Proceed to Payment"}
      </button>
    ) : null
  ) : null;

  return (
    <PartnerMessenger
      locale={locale}
      title="My Inquiries"
      partnerName="You"
      threads={ci.visibleThreads}
      selectedThreadId={ci.activeThreadId}
      onSelectThread={(threadId) => ci.setSelectedThreadId(threadId)}
      filters={ci.filters}
      activeFilter={ci.filter}
      onFilterChange={ci.setFilter}
      searchQuery={ci.searchQuery}
      onSearchChange={ci.setSearchQuery}
      loadingList={ci.loadingList}
      emptyTitle="No inquiries yet"
      emptyDescription="Start an inquiry from any venue or vendor page to plan your event safely on Addis Gathering."
      emptyActionsSlot={
        <>
          <Link className="btn btn-primary" href="/venues">
            Browse Venues
          </Link>
          <Link className="btn btn-secondary" href="/vendors">
            Browse Vendors
          </Link>
        </>
      }
      initialMobileChatOpen={Boolean(initialSelectedId)}
      activeThread={ci.activeThread}
      messages={ci.messages}
      loadingMessages={ci.loadingDetail}
      headerSubtitle={
        hasMatchingDetail
          ? [
              isVenue ? "Venue Chat" : "Vendor Chat",
              isVenue ? threadData.conversation?.eventDate : threadData.inquiry?.eventDate,
            ]
              .filter(Boolean)
              .join(" · ")
          : undefined
      }
      topBannerSlot={topBannerSlot}
      feedback={ci.feedback}
      moderationBanner={ci.moderationBanner}
      hideModeration={ci.isConfirmed}
      pendingPayments={ci.pendingPayments}
      canVerifyPayments={false}
      renderQuoteAction={(m) => {
        const isLatestPartnerQuote =
          !m.isPartnerSender &&
          Boolean(m.quotedTotalEtb) &&
          (!ci.latestQuote?.messageId || m.id === ci.latestQuote.messageId);
        if (!isLatestPartnerQuote || !canPayThread) return null;
        return (
          <button
            type="button"
            className="btn btn-primary msg-quote-action"
            disabled={ci.holdingCheckout}
            onClick={() => void ci.handleSendDepositFromQuote()}
          >
            <CreditCard size={13} aria-hidden="true" />{" "}
            {ci.holdingCheckout
              ? "Opening Deposit Page…"
              : m.quotedDepositEtb
                ? `Accept & Pay Deposit (${formatETB(m.quotedDepositEtb, locale)})`
                : "Accept & Pay Deposit"}
          </button>
        );
      }}
      renderPendingPaymentAction={(p) =>
        !p.isDisputed ? (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={ci.disputingId === p.id}
            onClick={() => void ci.handleDispute(p.id)}
            style={{ fontSize: "12px" }}
          >
            {ci.disputingId === p.id ? "Escalating..." : "Dispute / Provider Hasn't Confirmed"}
          </button>
        ) : null
      }
      otherPartyTyping={isWeb && ci.otherPartyTyping}
      moderationReminderText="Safety Notice: Addis Gathering is NOT liable for any financial loss that occurs from off-platform communication or direct external payments made outside Checkout."
      composerAboveSlot={
        ci.activeFaqs.length > 0 ? (
          <ChatFaqChips
            faqs={ci.activeFaqs}
            label="Quick Questions (Instant Answer)"
            disabled={ci.sending}
            onSelect={ci.handleTapFaq}
          />
        ) : null
      }
      replyContent={ci.replyContent}
      setReplyContent={ci.setReplyContent}
      onTypingChange={isWeb ? ci.sendTyping : undefined}
      onSend={ci.handleSendMessage}
      sending={ci.sending}
      canCompose
      attachmentUrl={ci.attachmentUrl}
      onUploadAttachment={ci.handleUploadAttachment}
      onClearAttachment={() => ci.setAttachmentUrl(null)}
      uploadingAttachment={ci.uploadingAttachment}
      infoTitle="Booking & Payment"
      infoIdBadgeText={isVenue ? "Venue Chat" : "Vendor Chat"}
      infoEventRows={infoEventRows}
      infoBrief={
        hasMatchingDetail
          ? isVenue
            ? threadData.conversation?.subject || null
            : threadData.inquiry?.detail || null
          : null
      }
      infoDealContent={infoDealContent}
      infoActionsSlot={
        <>
          {paymentCta}
          {listingHref && (
            <Link
              className="btn btn-secondary"
              style={{ width: "100%", justifyContent: "center" }}
              href={listingHref}
            >
              <ExternalLink size={14} aria-hidden="true" /> View Listing
            </Link>
          )}
        </>
      }
    />
  );
}

export function CustomerInquiryDetail({ inquiryId }: { inquiryId: string }) {
  return <CustomerInquiries initialSelectedId={inquiryId} />;
}
