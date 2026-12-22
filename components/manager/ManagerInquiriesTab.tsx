"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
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
import type { InquiryItem, InquiryMessageItem } from "./types";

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
}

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
}: ManagerInquiriesTabProps) {
  const [showQuoteFields, setShowQuoteFields] = useState(false);
  const [chatQuery, setChatQuery] = useState("");
  const [personQuery, setPersonQuery] = useState("");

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
  const normalizedChatQuery = chatQuery.trim().toLowerCase();
  const normalizedPersonQuery = personQuery.trim().toLowerCase();
  const visibleInquiries = inquiries.filter((inq) => {
    const chatText = `${inq.subject || "Venue Inquiry"} ${inq.id}`.toLowerCase();
    const personText = inq.customerId.toLowerCase();
    return (!normalizedChatQuery || chatText.includes(normalizedChatQuery)) &&
      (!normalizedPersonQuery || personText.includes(normalizedPersonQuery));
  });

  return (
    <div style={{ display: "grid", gap: "16px" }}>
      {venueId && (
        <PartnerFaqManager
          partnerType="venue"
          partnerId={venueId}
          partnerName={venueName}
        />
      )}
      <div className="card" style={{ padding: "24px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "10px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <MessageSquare size={20} style={{ color: "var(--teal)" }} />
          <div>
            <h3 style={{ margin: 0, fontSize: "17px" }}>Customer Inquiries, Quotes &amp; Chat ({inquiries.length})</h3>
            <p style={{ margin: "2px 0 0", fontSize: "13px", color: "var(--muted)" }}>
              Discuss requirements, attach formal price quotes, and Confirm Paid once customer transfers clear.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefreshInquiries}
          className="btn btn-secondary"
          style={{ fontSize: "12px", padding: "6px 12px" }}
        >
          Refresh Inquiries
        </button>
      </div>

      {inquiries.length === 0 ? (
        <div
          style={{
            padding: "30px",
            textAlign: "center",
            background: "var(--paper)",
            borderRadius: "8px",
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
        <div className="manager-inquiry-search" role="search" aria-label="Search inquiries">
          <label>
            <span><Search size={14} aria-hidden="true" /> Search chats</span>
            <input className="field" value={chatQuery} onChange={(e) => setChatQuery(e.target.value)} placeholder="Subject or thread ID" />
          </label>
          <label>
            <span><Search size={14} aria-hidden="true" /> Search people</span>
            <input className="field" value={personQuery} onChange={(e) => setPersonQuery(e.target.value)} placeholder="Customer ID" />
          </label>
        </div>

        <div className="manager-split-layout">
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <h5 style={{ margin: "0 0 6px", fontSize: "12px", fontWeight: 700, color: "var(--muted)" }}>
              Inquiry Threads ({visibleInquiries.length}{visibleInquiries.length !== inquiries.length ? ` of ${inquiries.length}` : ""})
            </h5>
            {visibleInquiries.map((inq) => {
              const isSelected = selectedInquiry?.id === inq.id;
              return (
                <button
                  key={inq.id}
                  type="button"
                  onClick={() => onSelectInquiry(inq)}
                  style={{
                    textAlign: "left",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: `1px solid ${isSelected ? "var(--teal)" : "var(--line)"}`,
                    background: isSelected ? "var(--teal-soft)" : "var(--paper)",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                  }}
                >
                  <strong style={{ fontSize: "13px", color: isSelected ? "var(--teal-dark)" : "var(--ink)" }}>
                    {inq.subject || "Venue Inquiry"}
                  </strong>
                  <span style={{ fontSize: "11px", color: "var(--muted)" }}>
                    From: {inq.customer?.name || inq.customerId.slice(0, 8)} •{" "}
                    {new Date(inq.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </button>
              );
            })}
            {visibleInquiries.length === 0 && (
              <div className="manager-inquiry-empty-search">No chats match these searches.</div>
            )}
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              background: "var(--paper)",
              borderRadius: "8px",
              border: "1px solid var(--line)",
              padding: "16px",
              minHeight: "360px",
              gap: "10px",
            }}
          >
            {selectedInquiry ? (
              <>
                <div style={{ borderBottom: "1px solid var(--line)", paddingBottom: "10px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                  <div>
                    <h4 style={{ margin: 0, fontSize: "14px" }}>{selectedInquiry.subject || "Inquiry Details"}</h4>
                    <span style={{ fontSize: "11px", color: "var(--muted)" }}>
                      Thread #{selectedInquiry.id.slice(0, 8)} • Customer: {selectedInquiry.customer?.name || selectedInquiry.customerId.slice(0, 8)}
                    </span>
                  </div>
                  {hasConfirmedBooking && (
                    <span className="pill" style={{ background: "var(--teal-soft)", color: "var(--teal-dark)", fontSize: "11px" }}>
                      Booking Confirmed — Free Contact Unlocked
                    </span>
                  )}
                </div>

                {(selectedInquiry.eventDate || selectedInquiry.guestCount || selectedInquiry.eventStartTime || selectedInquiry.eventEndTime) && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", padding: "10px 12px", borderRadius: "8px", background: "var(--teal-soft)", border: "1px solid var(--line)", fontSize: "12px" }}>
                    <strong style={{ width: "100%", color: "var(--teal-dark)" }}>Booking request details</strong>
                    {selectedInquiry.eventDate && <span>Date: <b>{selectedInquiry.eventDate}</b></span>}
                    {selectedInquiry.guestCount ? <span>Guests: <b>{selectedInquiry.guestCount.toLocaleString()}</b></span> : null}
                    {(selectedInquiry.eventStartTime || selectedInquiry.eventEndTime) && <span>Time: <b>{selectedInquiry.eventStartTime || "—"} – {selectedInquiry.eventEndTime || "—"}</b></span>}
                  </div>
                )}

                {onDecideInquiry && selectedInquiry.bookingDecision === "pending" && (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap", padding: "10px 12px", borderRadius: "8px", background: "var(--surface)", border: "1px solid var(--line)" }}>
                    <div>
                      <strong style={{ fontSize: "12px" }}>Respond to this booking request</strong>
                      <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "2px" }}>Review the request and send a quote. Accepting lets the customer continue to checkout. A temporary hold begins at checkout.</div>
                    </div>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button type="button" className="btn btn-primary" disabled={decidingInquiry} onClick={() => onDecideInquiry("accepted")} style={{ padding: "7px 12px", fontSize: "12px" }}>
                        <CheckCircle2 size={13} /> Accept request
                      </button>
                      <button type="button" className="btn btn-outline" disabled={decidingInquiry} onClick={() => {
                        const dateAlreadyBooked = window.confirm("Is the decline because this date is already booked? Choose OK to lock the entire date, or Cancel to decline without locking it.");
                        onDecideInquiry("declined", dateAlreadyBooked);
                      }} style={{ padding: "7px 12px", fontSize: "12px", color: "var(--danger)" }}>
                        <XCircle size={13} /> Decline request
                      </button>
                    </div>
                  </div>
                )}

                {selectedInquiry.bookingDecision && selectedInquiry.bookingDecision !== "pending" && (
                  <div style={{ fontSize: "12px", color: selectedInquiry.bookingDecision === "accepted" ? "var(--success)" : "var(--danger)", fontWeight: 700 }}>
                    Request {selectedInquiry.bookingDecision} {selectedInquiry.declineReason === "date_already_booked" ? "— the date was locked as fully booked." : ""}
                  </div>
                )}

                {moderationBanner && !hasConfirmedBooking && (
                  <div style={{ padding: "10px 12px", borderRadius: "8px", background: "#fffbeb", border: "1px solid #f59e0b", fontSize: "12px", color: "#92400e", display: "flex", gap: "8px", alignItems: "flex-start" }}>
                    <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: "2px" }} />
                    <span>{moderationBanner}</span>
                  </div>
                )}

                {pendingPayments.length > 0 && onVerifyPayment && (
                  <div style={{ padding: "10px 12px", borderRadius: "8px", background: "#fffbeb", border: "1px solid #fcd34d", display: "grid", gap: "8px" }}>
                    <strong style={{ fontSize: "12px", color: "#92400e", display: "flex", alignItems: "center", gap: "6px" }}>
                      <Coins size={14} /> Customer Transfers Awaiting Confirm Paid ({pendingPayments.length})
                    </strong>
                    {pendingPayments.map((p) => (
                      <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", background: "#fff", padding: "8px 10px", borderRadius: "6px", border: "1px solid #fde68a", fontSize: "12px" }}>
                        <div>
                          <strong>ETB {Number(p.amountEtb).toLocaleString()}</strong> ({String(p.provider).toUpperCase()}) · Ref:{" "}
                          <code>{p.referenceCode}</code>
                          {p.agreedTotalEtb ? ` · Agreed: ETB ${Number(p.agreedTotalEtb).toLocaleString()}` : ""}
                          {p.receiptImageUrl && (
                            <>
                              {" · "}
                              <ReceiptPreviewLink url={p.receiptImageUrl} label="Receipt" style={{ fontWeight: 500 }} />
                            </>
                          )}
                        </div>
                        <div style={{ display: "flex", gap: "6px" }}>
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={busyPaymentId === p.id}
                            onClick={() => onVerifyPayment(p.id, "approve")}
                            style={{ fontSize: "11px", padding: "4px 9px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                          >
                            <CheckCircle2 size={12} /> Confirm Paid
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={busyPaymentId === p.id}
                            onClick={() => onVerifyPayment(p.id, "reject")}
                            style={{ fontSize: "11px", padding: "4px 9px", color: "#b91c1c" }}
                          >
                            <XCircle size={12} /> Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div
                  ref={messagesContainerRef}
                  onScroll={handleMessagesScroll}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                    maxHeight: "340px",
                    flex: 1,
                    overflowY: "auto",
                    paddingRight: "6px",
                  }}
                >
                  {loadingMessages && inquiryMessages.length === 0 && (
                    <p style={{ margin: "12px 0", fontSize: "13px", color: "var(--muted)", textAlign: "center" }}>
                      Loading messages…
                    </p>
                  )}
                  {inquiryMessages.map((msg) => {
                    const isManagerSender = msg.senderId !== selectedInquiry.customerId;
                    return (
                      <div
                        key={msg.id}
                        style={{
                          alignSelf: isManagerSender ? "flex-end" : "flex-start",
                          maxWidth: "82%",
                          background: isManagerSender ? "var(--teal-soft)" : "var(--surface)",
                          border: `1px solid ${msg.moderationFlagged ? "#f59e0b" : isManagerSender ? "var(--teal)" : "var(--line)"}`,
                          borderRadius: "8px",
                          padding: "8px 12px",
                          display: "grid",
                          gap: "6px",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                          <span
                            style={{
                              fontSize: "10px",
                              fontWeight: 700,
                              color: isManagerSender ? "var(--teal-dark)" : "var(--muted)",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "6px",
                            }}
                          >
                            {isManagerSender ? "You (Venue)" : "Customer"}
                            {msg.isAutoReply && <AutoReplyBadge />}
                          </span>
                          <span style={{ fontSize: "10px", color: "var(--muted)" }}>
                            {new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </div>
                        <p style={{ margin: 0, fontSize: "13px", whiteSpace: "pre-wrap" }}>{msg.content}</p>
                        {msg.quotedTotalEtb && (
                          <div style={{ padding: "6px 8px", borderRadius: "6px", background: "#fff", border: "1px solid var(--teal)", fontSize: "12px" }}>
                            <strong>Price Quote:</strong> Total ETB {Number(msg.quotedTotalEtb).toLocaleString()}
                            {msg.quotedDepositEtb ? ` · Deposit ETB ${Number(msg.quotedDepositEtb).toLocaleString()}` : ""}
                          </div>
                        )}
                        {msg.attachmentUrl && (
                          <ReceiptPreviewLink
                            url={msg.attachmentUrl}
                            label="View Attachment"
                            icon="paperclip"
                            style={{ fontSize: "11px", fontWeight: 500 }}
                          />
                        )}
                        {msg.moderationFlagged && !hasConfirmedBooking && (
                          <div style={{ fontSize: "11px", color: "#92400e", background: "#fffbeb", padding: "4px 6px", borderRadius: "4px", border: "1px solid #fde68a" }}>
                            Partner Agreement Warning: Exchanging off-platform contact details before booking confirmation violates your Yabota Partner Agreement.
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

                <form
                  onSubmit={(e) => {
                    scrollToBottom("smooth");
                    onSendReply(e);
                  }}
                  style={{ display: "grid", gap: "8px", borderTop: "1px solid var(--line)", paddingTop: "10px" }}
                >
                  {showQuoteFields && setQuotedTotalEtb && setQuotedDepositEtb && (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", padding: "8px", borderRadius: "6px", background: "#fff", border: "1px solid var(--line)" }}>
                      <div>
                        <label className="label" style={{ fontSize: "11px" }}>Total Agreed Quote (ETB)</label>
                        <input
                          type="number"
                          className="field"
                          value={quotedTotalEtb}
                          onChange={(e) => setQuotedTotalEtb(e.target.value)}
                          placeholder="e.g. 200000"
                        />
                      </div>
                      <div>
                        <label className="label" style={{ fontSize: "11px" }}>Requested Deposit (ETB)</label>
                        <input
                          type="number"
                          className="field"
                          value={quotedDepositEtb}
                          onChange={(e) => setQuotedDepositEtb(e.target.value)}
                          placeholder="e.g. 50000"
                        />
                      </div>
                    </div>
                  )}

                  <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                    <div style={{ flex: 1, minWidth: "200px" }}>
                      <input
                        className="field"
                        value={replyContent}
                        onChange={(e) => {
                          setReplyContent(e.target.value);
                          onTypingChange?.(Boolean(e.target.value.trim()));
                        }}
                        onBlur={() => onTypingChange?.(false)}
                        placeholder="Type a reply or price proposal..."
                        required
                      />
                    </div>
                    {setQuotedTotalEtb && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setShowQuoteFields((v) => !v)}
                        style={{ padding: "8px 10px", fontSize: "12px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                      >
                        <Tag size={13} /> {showQuoteFields ? "Hide Quote" : "Attach Quote"}
                      </button>
                    )}
                    {onUploadAttachment && (
                      <label className="btn btn-secondary" style={{ padding: "8px 10px", fontSize: "12px", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                        <Paperclip size={13} />
                        {uploadingAttachment ? "Uploading..." : attachmentUrl ? "Attached ✓" : "Attach"}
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
                      {sendingReply ? "Sending..." : "Reply"}
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div style={{ textAlign: "center", color: "var(--muted)", padding: "40px 0" }}>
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
