"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Coins,
  MessageCircleQuestion,
  MessageSquare,
  Paperclip,
  Search,
  Send,
  Tag,
  XCircle,
} from "lucide-react";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";
import { AutoReplyBadge } from "@/components/ChatFaqChips";
import { PartnerFaqManager } from "@/components/PartnerFaqManager";
import { useChatAutoScroll } from "@/lib/useChatAutoScroll";
import { formatEtbAmount } from "@/lib/format";
import { formatAddisTime } from "./manager-dates";
import type { InquiryItem, InquiryMessageItem, PackageItem } from "./types";

interface DateAvailabilitySummary {
  status: "open" | "partial" | "booked" | "unknown";
  freeHallsCount: number;
  totalHallsCount: number;
}

interface ManagerInquiriesTabProps {
  venueId?: string;
  venueName?: string;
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

export function ManagerInquiriesTab({
  venueId,
  venueName,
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
  const [showQuoteFields, setShowQuoteFields] = useState(false);
  const [showFaqDrawer, setShowFaqDrawer] = useState(false);
  const [showDeclineOptions, setShowDeclineOptions] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<InquiryFilter>("all");

  const {
    containerRef: messagesContainerRef,
    onScroll: handleMessagesScroll,
    scrollToBottom,
  } = useChatAutoScroll({
    threadId: selectedInquiry?.id ?? null,
    messageCount: inquiryMessages.length,
    lastMessageKey: inquiryMessages[inquiryMessages.length - 1]?.id ?? null,
  });

  const pendingPayments = linkedPayments.filter((p) => p.status === "pending_verification");
  const activePackages = packages.filter((p) => p.isActive);

  const counts = useMemo(() => {
    let pending = 0;
    let accepted = 0;
    let declined = 0;
    for (const inq of inquiries) {
      if (inq.bookingDecision === "pending") pending += 1;
      else if (inq.bookingDecision === "accepted") accepted += 1;
      else if (inq.bookingDecision === "declined") declined += 1;
    }
    return { all: inquiries.length, pending, accepted, declined };
  }, [inquiries]);

  const visibleInquiries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inquiries.filter((inq) => {
      if (filter !== "all" && (inq.bookingDecision || "pending") !== filter) {
        return false;
      }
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
    });
  }, [inquiries, filter, query]);

  const handleApplyPackage = (packageId: string) => {
    if (!packageId || !setQuotedTotalEtb || !setQuotedDepositEtb) return;
    const pkg = activePackages.find((p) => p.id === packageId);
    if (!pkg) return;
    const guests = selectedInquiry?.guestCount && selectedInquiry.guestCount > 0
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

  return (
    <div className="mgr-inq-stack">
      <div className="card" style={{ padding: "20px", display: "grid", gap: "14px" }}>
        <div className="mgr-inq-controls">
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <MessageSquare size={20} style={{ color: "var(--teal)" }} aria-hidden="true" />
            <div>
              <h3 style={{ margin: 0, fontSize: "17px" }}>
                Customer Inquiries ({inquiries.length})
              </h3>
              <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--muted)" }}>
                Reply to clients, check if their date is open, send quotes, and confirm transfers.
              </p>
            </div>
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {venueId && (
              <button
                type="button"
                className={`btn ${showFaqDrawer ? "btn-primary" : "btn-secondary"}`}
                style={{ fontSize: "12px", padding: "6px 12px" }}
                onClick={() => setShowFaqDrawer((v) => !v)}
              >
                <MessageCircleQuestion size={14} aria-hidden="true" />
                Auto-Replies &amp; FAQs
              </button>
            )}
            <button
              type="button"
              onClick={onRefreshInquiries}
              className="btn btn-secondary"
              style={{ fontSize: "12px", padding: "6px 12px" }}
            >
              Refresh
            </button>
          </div>
        </div>

        {venueId && showFaqDrawer && (
          <div style={{ borderTop: "1px solid var(--adm-row-divider, var(--line))", paddingTop: "14px" }}>
            <PartnerFaqManager
              partnerType="venue"
              partnerId={venueId}
              partnerName={venueName}
            />
          </div>
        )}

        {inquiries.length === 0 ? (
          <div
            style={{
              padding: "32px 16px",
              textAlign: "center",
              background: "var(--paper)",
              borderRadius: "10px",
              border: "1px dashed var(--line)",
              color: "var(--muted)",
              fontSize: "13px",
            }}
          >
            <MessageSquare size={28} style={{ margin: "0 auto 8px", opacity: 0.5 }} />
            <p style={{ margin: 0 }}>No customer inquiries yet for this venue.</p>
          </div>
        ) : (
          <>
            <div className="mgr-inq-controls">
              <div className="mgr-filter-pills" role="tablist" aria-label="Filter inquiries">
                {(
                  [
                    ["all", "All"],
                    ["pending", "Needs Action"],
                    ["accepted", "Accepted"],
                    ["declined", "Declined"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={filter === key}
                    className={`mgr-filter-pill ${filter === key ? "active" : ""}`}
                    onClick={() => setFilter(key)}
                  >
                    {label} <span className="mgr-tabular">({counts[key]})</span>
                  </button>
                ))}
              </div>

              <div className="mgr-search-input">
                <Search size={14} aria-hidden="true" />
                <input
                  className="field"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search name, phone, subject, date…"
                  aria-label="Search inquiries"
                />
              </div>
            </div>

            <div className="mgr-inq-shell">
              {/* Left: Thread list */}
              <div className="mgr-inq-list" aria-label="Inquiry conversations">
                {visibleInquiries.map((inq) => {
                  const isSelected = selectedInquiry?.id === inq.id;
                  const decision = inq.bookingDecision || "pending";
                  return (
                    <button
                      key={inq.id}
                      type="button"
                      onClick={() => {
                        setShowDeclineOptions(false);
                        onSelectInquiry(inq);
                      }}
                      className={`mgr-inq-thread-btn ${isSelected ? "is-selected" : ""}`}
                    >
                      <div className="mgr-inq-thread-top">
                        <span className="mgr-inq-thread-name">
                          {inq.customer?.name || "Customer"}
                        </span>
                        <span className="mgr-inq-thread-time mgr-tabular">
                          {formatAddisTime(inq.updatedAt)}
                        </span>
                      </div>
                      <span className="mgr-inq-thread-sub">
                        {inq.subject || "Venue Inquiry"}
                      </span>
                      <div className="mgr-inq-thread-tags">
                        {inq.eventDate && (
                          <span className="mgr-pill is-teal mgr-tabular" style={{ fontSize: "10px" }}>
                            {inq.eventDate}
                          </span>
                        )}
                        <span
                          className={`mgr-pill ${
                            decision === "accepted"
                              ? "is-published"
                              : decision === "pending"
                                ? "is-draft"
                                : "is-teal"
                          }`}
                          style={{ fontSize: "10px" }}
                        >
                          {decision === "pending" ? "Pending" : decision}
                        </span>
                      </div>
                    </button>
                  );
                })}
                {visibleInquiries.length === 0 && (
                  <div
                    style={{
                      padding: "20px",
                      textAlign: "center",
                      fontSize: "12.5px",
                      color: "var(--muted)",
                      border: "1px dashed var(--line)",
                      borderRadius: "10px",
                    }}
                  >
                    No conversations match your filter.
                  </div>
                )}
              </div>

              {/* Right: Active conversation */}
              <div className="mgr-inq-pane">
                {selectedInquiry ? (
                  <>
                    <div className="mgr-inq-pane-head">
                      <div>
                        <h4 style={{ margin: 0, fontSize: "15px", color: "var(--ink)" }}>
                          {selectedInquiry.customer?.name || "Customer"}
                        </h4>
                        <span style={{ fontSize: "12px", color: "var(--muted)" }}>
                          {selectedInquiry.subject || "Venue Inquiry"}
                          {selectedInquiry.customer?.phone ? ` · ${selectedInquiry.customer.phone}` : ""}
                        </span>
                      </div>

                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                        {selectedInquiry.eventDate &&
                          selectedDateAvailability &&
                          selectedDateAvailability.status !== "unknown" && (
                            <span
                              className={`mgr-inq-avail-pill is-${selectedDateAvailability.status}`}
                            >
                              <Calendar size={12} aria-hidden="true" />
                              {selectedDateAvailability.status === "booked"
                                ? `Fully booked on ${selectedInquiry.eventDate}`
                                : `${selectedDateAvailability.freeHallsCount}/${selectedDateAvailability.totalHallsCount} halls open on ${selectedInquiry.eventDate}`}
                            </span>
                          )}
                        {hasConfirmedBooking && (
                          <span className="mgr-pill is-published">
                            Booking Confirmed
                          </span>
                        )}
                      </div>
                    </div>

                    {(selectedInquiry.eventDate ||
                      selectedInquiry.guestCount ||
                      selectedInquiry.eventStartTime ||
                      selectedInquiry.eventEndTime) && (
                      <div className="mgr-inq-details-strip">
                        {selectedInquiry.eventDate && (
                          <span>
                            Date: <strong>{selectedInquiry.eventDate}</strong>
                          </span>
                        )}
                        {selectedInquiry.guestCount ? (
                          <span>
                            Guests:{" "}
                            <strong className="mgr-tabular">
                              {selectedInquiry.guestCount.toLocaleString()}
                            </strong>
                          </span>
                        ) : null}
                        {(selectedInquiry.eventStartTime || selectedInquiry.eventEndTime) && (
                          <span>
                            Time:{" "}
                            <strong>
                              {selectedInquiry.eventStartTime || "—"} –{" "}
                              {selectedInquiry.eventEndTime || "—"}
                            </strong>
                          </span>
                        )}
                      </div>
                    )}

                    {/* Accept / Inline Decline Bar */}
                    {canEdit &&
                      onDecideInquiry &&
                      selectedInquiry.bookingDecision === "pending" &&
                      (showDeclineOptions ? (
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
                      ))}

                    {selectedInquiry.bookingDecision &&
                      selectedInquiry.bookingDecision !== "pending" && (
                        <div
                          style={{
                            fontSize: "12px",
                            fontWeight: 600,
                            color:
                              selectedInquiry.bookingDecision === "accepted"
                                ? "var(--success)"
                                : "var(--danger)",
                          }}
                        >
                          Request {selectedInquiry.bookingDecision}
                          {selectedInquiry.declineReason === "date_already_booked"
                            ? " — date marked fully booked."
                            : "."}
                        </div>
                      )}

                    {moderationBanner && !hasConfirmedBooking && (
                      <div className="mgr-inq-alert-box" style={{ display: "flex", gap: "8px", alignItems: "flex-start" }}>
                        <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: "1px" }} />
                        <span>{moderationBanner}</span>
                      </div>
                    )}

                    {pendingPayments.length > 0 && onVerifyPayment && (
                      <div className="mgr-inq-alert-box">
                        <strong style={{ fontSize: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
                          <Coins size={14} aria-hidden="true" />
                          Customer Transfers Awaiting Verification ({pendingPayments.length})
                        </strong>
                        {pendingPayments.map((p) => (
                          <div key={p.id} className="mgr-inq-payment-item">
                            <div>
                              <strong className="mgr-tabular">
                                {formatEtbAmount(p.amountEtb)}
                              </strong>{" "}
                              ({String(p.provider).toUpperCase()}) · Ref:{" "}
                              <code>{p.referenceCode}</code>
                              {p.agreedTotalEtb ? ` · Agreed: ${formatEtbAmount(p.agreedTotalEtb)}` : ""}
                              {p.receiptImageUrl && (
                                <>
                                  {" · "}
                                  <ReceiptPreviewLink url={p.receiptImageUrl} label="Receipt" />
                                </>
                              )}
                            </div>
                            {canEdit && (
                              <div style={{ display: "flex", gap: "6px" }}>
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  disabled={busyPaymentId === p.id}
                                  onClick={() => onVerifyPayment(p.id, "approve")}
                                  style={{ fontSize: "11px", padding: "4px 9px" }}
                                >
                                  <CheckCircle2 size={12} aria-hidden="true" /> Confirm Paid
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary mgr-btn-danger"
                                  disabled={busyPaymentId === p.id}
                                  onClick={() => onVerifyPayment(p.id, "reject")}
                                  style={{ fontSize: "11px", padding: "4px 9px" }}
                                >
                                  <XCircle size={12} aria-hidden="true" /> Reject
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Messages */}
                    <div
                      ref={messagesContainerRef}
                      onScroll={handleMessagesScroll}
                      className="mgr-inq-messages"
                    >
                      {loadingMessages && inquiryMessages.length === 0 && (
                        <p style={{ margin: "16px 0", fontSize: "13px", color: "var(--muted)", textAlign: "center" }}>
                          Loading messages…
                        </p>
                      )}
                      {inquiryMessages.map((msg) => {
                        const isManagerSender = msg.senderId !== selectedInquiry.customerId;
                        return (
                          <div
                            key={msg.id}
                            className={`mgr-inq-bubble ${isManagerSender ? "is-manager" : "is-customer"} ${msg.moderationFlagged ? "is-flagged" : ""}`}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                              <span
                                style={{
                                  fontSize: "10.5px",
                                  fontWeight: 700,
                                  color: isManagerSender ? "var(--teal-dark)" : "var(--muted)",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "6px",
                                }}
                              >
                                {isManagerSender ? "You (Venue)" : selectedInquiry.customer?.name || "Customer"}
                                {msg.isAutoReply && <AutoReplyBadge />}
                              </span>
                              <span className="mgr-tabular" style={{ fontSize: "10px", color: "var(--muted)" }}>
                                {formatAddisTime(msg.createdAt)}
                              </span>
                            </div>
                            <p style={{ margin: 0, fontSize: "13px", whiteSpace: "pre-wrap" }}>
                              {msg.content}
                            </p>
                            {msg.quotedTotalEtb && (
                              <div className="mgr-inq-quote-card mgr-tabular">
                                <strong>Quote:</strong> Total {formatEtbAmount(msg.quotedTotalEtb)}
                                {msg.quotedDepositEtb
                                  ? ` · Deposit ${formatEtbAmount(msg.quotedDepositEtb)}`
                                  : ""}
                              </div>
                            )}
                            {msg.attachmentUrl && (
                              <ReceiptPreviewLink
                                url={msg.attachmentUrl}
                                label="View Attachment"
                                icon="paperclip"
                                style={{ fontSize: "11px" }}
                              />
                            )}
                            {msg.moderationFlagged && !hasConfirmedBooking && (
                              <div className="mgr-inq-mod-warn">
                                Partner Agreement Reminder: Sharing off-platform contact details
                                before booking confirmation violates your Addis Gathering Partner
                                Agreement.
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {otherPartyTyping && (
                      <p style={{ margin: 0, fontSize: "12px", color: "var(--teal)", fontStyle: "italic" }}>
                        Customer is typing…
                      </p>
                    )}

                    {/* Reply & Quick Quote Composer */}
                    <form
                      className="mgr-inq-composer"
                      onSubmit={(e) => {
                        scrollToBottom("smooth");
                        onSendReply(e);
                      }}
                    >
                      {showQuoteFields && setQuotedTotalEtb && setQuotedDepositEtb && (
                        <div className="mgr-inq-quote-composer">
                          {activePackages.length > 0 && (
                            <div style={{ gridColumn: "1 / -1" }}>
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
                          )}
                          <div>
                            <label className="label" htmlFor="inq-quote-total" style={{ fontSize: "11px" }}>
                              Total Quote (ETB)
                            </label>
                            <input
                              id="inq-quote-total"
                              type="number"
                              className="field"
                              value={quotedTotalEtb}
                              onChange={(e) => setQuotedTotalEtb(e.target.value)}
                              placeholder="e.g. 200000"
                            />
                          </div>
                          <div>
                            <label className="label" htmlFor="inq-quote-deposit" style={{ fontSize: "11px" }}>
                              Deposit Needed (ETB)
                            </label>
                            <input
                              id="inq-quote-deposit"
                              type="number"
                              className="field"
                              value={quotedDepositEtb}
                              onChange={(e) => setQuotedDepositEtb(e.target.value)}
                              placeholder="e.g. 50000"
                            />
                          </div>
                        </div>
                      )}

                      <div className="mgr-inq-composer-row">
                        <div style={{ flex: 1, minWidth: "200px" }}>
                          <input
                            className="field"
                            value={replyContent}
                            onChange={(e) => {
                              setReplyContent(e.target.value);
                              onTypingChange?.(Boolean(e.target.value.trim()));
                            }}
                            onBlur={() => onTypingChange?.(false)}
                            placeholder="Write a reply…"
                            required
                          />
                        </div>
                        {setQuotedTotalEtb && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => setShowQuoteFields((v) => !v)}
                            style={{ padding: "8px 10px", fontSize: "12px" }}
                          >
                            <Tag size={13} aria-hidden="true" />
                            {showQuoteFields ? "Hide Quote" : "Add Quote"}
                          </button>
                        )}
                        {onUploadAttachment && (
                          <label
                            className="btn btn-secondary"
                            style={{ padding: "8px 10px", fontSize: "12px", cursor: "pointer" }}
                          >
                            <Paperclip size={13} aria-hidden="true" />
                            {uploadingAttachment
                              ? "Uploading…"
                              : attachmentUrl
                                ? "Attached"
                                : "Attach"}
                            <input
                              type="file"
                              accept="image/*,application/pdf"
                              hidden
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) onUploadAttachment(f);
                              }}
                            />
                          </label>
                        )}
                        <button
                          type="submit"
                          className="btn btn-primary"
                          disabled={sendingReply || uploadingAttachment || !replyContent.trim()}
                          style={{ padding: "8px 14px", fontSize: "12px" }}
                        >
                          <Send size={13} aria-hidden="true" />
                          {sendingReply ? "Sending…" : "Send"}
                        </button>
                      </div>
                    </form>
                  </>
                ) : (
                  <div style={{ textAlign: "center", color: "var(--muted)", padding: "60px 16px", fontSize: "13px" }}>
                    Select a conversation on the left to read messages.
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
