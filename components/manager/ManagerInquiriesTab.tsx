"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Calendar, CheckCircle2, XCircle } from "lucide-react";
import { formatEtbAmount } from "@/lib/format";
import { useDemo } from "@/lib/store";
import { PartnerMessenger } from "@/components/messenger/PartnerMessenger";
import type {
  MessengerFilterTab,
  MessengerInfoRow,
  MessengerMessage,
  MessengerPendingPayment,
  MessengerStatusTone,
  MessengerThread,
} from "@/components/messenger/types";
import type { InquiryItem, InquiryMessageItem, PackageItem } from "./types";

interface DateAvailabilitySummary {
  status: "open" | "partial" | "booked" | "unknown";
  freeHallsCount: number;
  totalHallsCount: number;
}

interface ManagerInquiriesTabProps {
  venueId?: string;
  venueName?: string;
  topStripSlot?: React.ReactNode;
  inquiries: InquiryItem[];
  selectedInquiry: InquiryItem | null;
  inquiryMessages: InquiryMessageItem[];
  replyContent: string;
  setReplyContent: (val: string) => void;
  sendingReply: boolean;
  onRefreshInquiries: () => void;
  onSelectInquiry: (inq: InquiryItem) => void;
  onSendReply: (e: React.FormEvent) => void;
  linkedPayments?: any[];
  hasConfirmedBooking?: boolean;
  attachmentUrl?: string | null;
  onUploadAttachment?: (file: File) => void;
  uploadingAttachment?: boolean;
  quotedTotalEtb?: string;
  setQuotedTotalEtb?: (val: string) => void;
  quotedDepositEtb?: string;
  setQuotedDepositEtb?: (val: string) => void;
  onVerifyPayment?: (paymentId: string, action: "approve" | "reject") => void;
  busyPaymentId?: string | null;
  moderationBanner?: string | null;
  otherPartyTyping?: boolean;
  onTypingChange?: (isTyping: boolean) => void;
  loadingMessages?: boolean;
  decidingInquiry?: boolean;
  onDecideInquiry?: (decision: "accepted" | "declined", dateAlreadyBooked?: boolean) => void;
  packages?: PackageItem[];
  venueDepositType?: "percentage" | "fixed";
  venueDepositValue?: number;
  selectedDateAvailability?: DateAvailabilitySummary | null;
  canEdit?: boolean;
}

type InquiryFilter = "all" | "pending" | "accepted" | "declined";

const VENUE_QUICK_REPLIES = [
  "We have halls available on that date!",
  "Happy to share a package quote.",
  "Would you like to schedule a venue tour?",
];

function decisionToTone(decision?: string | null): {
  tone: MessengerStatusTone;
  label: string;
} {
  if (decision === "accepted") return { tone: "confirmed", label: "Accepted" };
  if (decision === "declined") return { tone: "declined", label: "Declined" };
  return { tone: "new", label: "Pending" };
}

export function ManagerInquiriesTab({
  venueId,
  venueName,
  topStripSlot,
  inquiries,
  selectedInquiry,
  inquiryMessages,
  replyContent,
  setReplyContent,
  sendingReply,
  onRefreshInquiries,
  onSelectInquiry,
  onSendReply,
  linkedPayments = [],
  hasConfirmedBooking = false,
  attachmentUrl = null,
  onUploadAttachment,
  uploadingAttachment = false,
  quotedTotalEtb = "",
  setQuotedTotalEtb,
  quotedDepositEtb = "",
  setQuotedDepositEtb,
  onVerifyPayment,
  busyPaymentId = null,
  moderationBanner = null,
  otherPartyTyping = false,
  onTypingChange,
  loadingMessages = false,
  decidingInquiry = false,
  onDecideInquiry,
  packages = [],
  venueDepositType = "percentage",
  venueDepositValue = 25,
  selectedDateAvailability = null,
  canEdit = true,
}: ManagerInquiriesTabProps) {
  const { locale } = useDemo();
  const [showDeclineOptions, setShowDeclineOptions] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<InquiryFilter>("all");

  // Auto-select first conversation when opening the tab so right pane isn't blank
  useEffect(() => {
    if (!selectedInquiry && inquiries.length > 0) {
      onSelectInquiry(inquiries[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inquiries.length, selectedInquiry?.id]);

  useEffect(() => {
    setShowDeclineOptions(false);
  }, [selectedInquiry?.id]);

  const activePackages = useMemo(() => packages.filter((p) => p.isActive), [packages]);

  const filters = useMemo<ReadonlyArray<MessengerFilterTab<InquiryFilter>>>(() => {
    let pending = 0;
    let accepted = 0;
    let declined = 0;
    for (const inq of inquiries) {
      if (inq.bookingDecision === "accepted") accepted += 1;
      else if (inq.bookingDecision === "declined") declined += 1;
      else pending += 1;
    }
    return [
      { key: "all", label: "All", count: inquiries.length },
      { key: "pending", label: "Needs Action", count: pending },
      { key: "accepted", label: "Accepted", count: accepted },
      { key: "declined", label: "Declined", count: declined },
    ];
  }, [inquiries]);

  const visibleThreads = useMemo<MessengerThread[]>(() => {
    const q = query.trim().toLowerCase();
    return inquiries
      .filter((inq) => {
        const decision = inq.bookingDecision || "pending";
        if (filter !== "all" && decision !== filter) return false;
        if (!q) return true;
        const haystack = [
          inq.customer?.name || "",
          inq.customer?.phone || "",
          inq.subject || "",
          inq.eventDate || "",
          inq.id,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      })
      .map((inq) => {
        const decision = inq.bookingDecision || "pending";
        const { tone, label } = decisionToTone(decision);
        return {
          id: inq.id,
          customerName: inq.customer?.name || "Customer",
          customerPhone: inq.customer?.phone || null,
          preview: inq.subject || "Venue Inquiry",
          timestamp: inq.updatedAt,
          statusKey: decision,
          statusTone: tone,
          statusLabel: label,
          needsAttention: decision === "pending",
          eventDate: inq.eventDate || null,
        };
      });
  }, [inquiries, filter, query]);

  const activeThread = useMemo<MessengerThread | null>(() => {
    if (!selectedInquiry) return null;
    const match = visibleThreads.find((th) => th.id === selectedInquiry.id);
    if (match) return match;
    const decision = selectedInquiry.bookingDecision || "pending";
    const { tone, label } = decisionToTone(decision);
    return {
      id: selectedInquiry.id,
      customerName: selectedInquiry.customer?.name || "Customer",
      customerPhone: selectedInquiry.customer?.phone || null,
      preview: selectedInquiry.subject || "Venue Inquiry",
      timestamp: selectedInquiry.updatedAt,
      statusKey: decision,
      statusTone: tone,
      statusLabel: label,
      needsAttention: decision === "pending",
      eventDate: selectedInquiry.eventDate || null,
    };
  }, [selectedInquiry, visibleThreads]);

  const messages = useMemo<MessengerMessage[]>(() => {
    if (!selectedInquiry) return [];
    return inquiryMessages.map((msg) => {
      const isManagerSender = msg.senderId !== selectedInquiry.customerId;
      return {
        id: msg.id,
        isPartnerSender: isManagerSender,
        senderName: isManagerSender ? "You" : selectedInquiry.customer?.name || "Customer",
        content: msg.content,
        createdAt: msg.createdAt,
        isAutoReply: Boolean(msg.isAutoReply),
        quotedTotalEtb: msg.quotedTotalEtb ?? null,
        quotedDepositEtb: msg.quotedDepositEtb ?? null,
        attachmentUrl: msg.attachmentUrl ?? null,
        moderationFlagged: Boolean(msg.moderationFlagged),
      };
    });
  }, [inquiryMessages, selectedInquiry]);

  const pendingPayments = useMemo<MessengerPendingPayment[]>(
    () =>
      linkedPayments
        .filter((p) => p.status === "pending_verification")
        .map((p) => ({
          id: p.id,
          amountEtb: p.amountEtb,
          provider: p.provider,
          referenceCode: p.referenceCode,
          agreedTotalEtb: p.agreedTotalEtb ?? null,
          receiptImageUrl: p.receiptImageUrl ?? null,
        })),
    [linkedPayments]
  );

  const handleApplyPackage = (packageId: string) => {
    if (!packageId || !setQuotedTotalEtb || !setQuotedDepositEtb) return;
    const pkg = activePackages.find((p) => p.id === packageId);
    if (!pkg) return;
    const guests =
      selectedInquiry?.guestCount && selectedInquiry.guestCount > 0
        ? selectedInquiry.guestCount
        : 1;
    const total = pkg.pricingModel === "per_guest" ? pkg.priceEtb * guests : pkg.priceEtb;
    const deposit =
      venueDepositType === "fixed"
        ? Math.min(total, venueDepositValue)
        : Math.round((total * venueDepositValue) / 100);
    setQuotedTotalEtb(String(total));
    setQuotedDepositEtb(String(deposit));
  };

  const infoEventRows: MessengerInfoRow[] = selectedInquiry
    ? [
        ...(selectedInquiry.eventDate
          ? [{ label: "Date", value: selectedInquiry.eventDate, tabular: true }]
          : []),
        ...(selectedInquiry.guestCount
          ? [
              {
                label: "Guests",
                value: selectedInquiry.guestCount.toLocaleString(),
                tabular: true,
              },
            ]
          : []),
        ...(selectedInquiry.eventStartTime || selectedInquiry.eventEndTime
          ? [
              {
                label: "Time",
                value: `${selectedInquiry.eventStartTime || "—"} – ${
                  selectedInquiry.eventEndTime || "—"
                }`,
                tabular: true,
              },
            ]
          : []),
        ...(selectedInquiry.customer?.phone
          ? [
              {
                label: "Phone",
                value: (
                  <a className="vnd-inline-link" href={`tel:${selectedInquiry.customer.phone}`}>
                    {selectedInquiry.customer.phone}
                  </a>
                ),
              },
            ]
          : []),
      ]
    : [];

  const availabilityBadge =
    selectedInquiry?.eventDate &&
    selectedDateAvailability &&
    selectedDateAvailability.status !== "unknown" ? (
      <span className={`mgr-inq-avail-pill is-${selectedDateAvailability.status}`}>
        <Calendar size={12} aria-hidden="true" />
        {selectedDateAvailability.status === "booked"
          ? `Fully booked (${selectedInquiry.eventDate})`
          : `${selectedDateAvailability.freeHallsCount}/${selectedDateAvailability.totalHallsCount} open`}
      </span>
    ) : null;

  const decisionBar =
    canEdit && onDecideInquiry && !hasConfirmedBooking && selectedInquiry?.bookingDecision === "pending" ? (
      showDeclineOptions ? (
        <div className="mgr-inq-decline-box">
          <strong>How would you like to decline this request?</strong>
          <div className="mgr-inq-decline-actions">
            <button
              type="button"
              className="btn btn-secondary mgr-btn-danger"
              disabled={decidingInquiry}
              style={{ fontSize: "12px", padding: "6px 12px" }}
              onClick={() => {
                setShowDeclineOptions(false);
                onDecideInquiry("declined", true);
              }}
            >
              Decline &amp; mark date booked
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={decidingInquiry}
              style={{ fontSize: "12px", padding: "6px 12px" }}
              onClick={() => {
                setShowDeclineOptions(false);
                onDecideInquiry("declined", false);
              }}
            >
              Decline only (keep date open)
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ fontSize: "12px", padding: "6px 12px" }}
              onClick={() => setShowDeclineOptions(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mgr-inq-decision-bar">
          <div>
            <strong style={{ fontSize: "12.5px", color: "var(--ink)" }}>
              Respond to this request
            </strong>
            <div style={{ fontSize: "11.5px", color: "var(--muted)", marginTop: "2px" }}>
              Accepting lets the customer proceed to checkout.
            </div>
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={decidingInquiry}
              onClick={() => onDecideInquiry("accepted")}
              style={{ padding: "6px 12px", fontSize: "12px" }}
            >
              <CheckCircle2 size={13} aria-hidden="true" /> Accept
            </button>
            <button
              type="button"
              className="btn btn-outline mgr-btn-danger"
              disabled={decidingInquiry}
              onClick={() => setShowDeclineOptions(true)}
              style={{ padding: "6px 12px", fontSize: "12px" }}
            >
              <XCircle size={13} aria-hidden="true" /> Decline
            </button>
          </div>
        </div>
      )
    ) : null;

  const infoDealContent = selectedInquiry ? (
    <div className="msg-kv-list">
      {availabilityBadge && (
        <div className="msg-kv-row">
          <span className="msg-kv-label">Halls</span>
          <span className="msg-kv-value">{availabilityBadge}</span>
        </div>
      )}
      <div className="msg-kv-row">
        <span className="msg-kv-label">Booking</span>
        <span
          className="msg-kv-value"
          style={{
            color:
              hasConfirmedBooking || selectedInquiry.bookingDecision === "accepted"
                ? "var(--success)"
                : selectedInquiry.bookingDecision === "declined"
                  ? "var(--danger)"
                  : undefined,
          }}
        >
          {hasConfirmedBooking
            ? "Confirmed"
            : selectedInquiry.bookingDecision === "accepted"
              ? "Accepted"
              : selectedInquiry.bookingDecision === "declined"
                ? selectedInquiry.declineReason === "date_already_booked"
                  ? "Declined (Date booked)"
                  : "Declined"
                : "Awaiting decision"}
        </span>
      </div>
    </div>
  ) : null;

  return (
    <PartnerMessenger
      locale={locale}
      title="Inquiries"
      partnerName={venueName || "Venue"}
      topStripSlot={topStripSlot}
      threads={visibleThreads}
      selectedThreadId={activeThread?.id ?? null}
      onSelectThread={(threadId) => {
        const match = inquiries.find((i) => i.id === threadId);
        if (match) onSelectInquiry(match);
      }}
      filters={filters}
      activeFilter={filter}
      onFilterChange={setFilter}
      searchQuery={query}
      onSearchChange={setQuery}
      emptyTitle="No customer inquiries yet"
      emptyDescription="Customer questions and booking requests for this venue will open here."
      onRefresh={onRefreshInquiries}
      faqConfig={
        venueId
          ? {
              partnerType: "venue",
              partnerId: venueId,
              partnerName: venueName,
            }
          : null
      }
      activeThread={activeThread}
      messages={messages}
      loadingMessages={loadingMessages}
      headerSubtitle={
        selectedInquiry
          ? [selectedInquiry.subject || "Venue Inquiry", selectedInquiry.eventDate]
              .filter(Boolean)
              .join(" · ")
          : undefined
      }
      headerBadgesSlot={
        <>
          {availabilityBadge}
          {hasConfirmedBooking && <span className="mgr-pill is-published">Confirmed</span>}
        </>
      }
      topBannerSlot={decisionBar}
      moderationBanner={moderationBanner}
      hideModeration={hasConfirmedBooking}
      pendingPayments={pendingPayments}
      canVerifyPayments={Boolean(canEdit && onVerifyPayment)}
      busyPaymentId={busyPaymentId}
      onVerifyPayment={onVerifyPayment}
      otherPartyTyping={otherPartyTyping}
      quickReplies={VENUE_QUICK_REPLIES}
      replyContent={replyContent}
      setReplyContent={setReplyContent}
      onTypingChange={onTypingChange}
      onSend={onSendReply}
      sending={sendingReply}
      canCompose={canEdit}
      allowQuote={Boolean(setQuotedTotalEtb && setQuotedDepositEtb)}
      quotedTotalEtb={quotedTotalEtb}
      setQuotedTotalEtb={setQuotedTotalEtb}
      quotedDepositEtb={quotedDepositEtb}
      setQuotedDepositEtb={setQuotedDepositEtb}
      quoteExtraSlot={
        activePackages.length > 0 ? (
          <div>
            <label className="label" htmlFor="inq-quote-pkg" style={{ fontSize: "11px" }}>
              Fill from package (optional)
            </label>
            <select
              id="inq-quote-pkg"
              className="field"
              defaultValue=""
              onChange={(e) => handleApplyPackage(e.target.value)}
            >
              <option value="">Choose a package to pre-fill price…</option>
              {activePackages.map((pkg) => (
                <option key={pkg.id} value={pkg.id}>
                  {pkg.name} — {formatEtbAmount(pkg.priceEtb)}
                  {pkg.pricingModel === "per_guest" ? " / guest" : " flat"}
                </option>
              ))}
            </select>
          </div>
        ) : undefined
      }
      attachmentUrl={attachmentUrl}
      onUploadAttachment={onUploadAttachment}
      uploadingAttachment={uploadingAttachment}
      infoEventRows={infoEventRows}
      infoBrief={selectedInquiry?.subject || null}
      infoDealContent={infoDealContent}
      infoActionsSlot={
        canEdit && onDecideInquiry && !hasConfirmedBooking && selectedInquiry?.bookingDecision === "pending" ? (
          <>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: "100%" }}
              disabled={decidingInquiry}
              onClick={() => onDecideInquiry("accepted")}
            >
              <CheckCircle2 size={14} aria-hidden="true" /> Accept Request
            </button>
            <button
              type="button"
              className="btn btn-outline mgr-btn-danger"
              style={{ width: "100%" }}
              disabled={decidingInquiry}
              onClick={() => setShowDeclineOptions(true)}
            >
              <XCircle size={14} aria-hidden="true" /> Decline Request
            </button>
          </>
        ) : null
      }
    />
  );
}
