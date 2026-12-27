"use client";

import React, { useEffect, useState } from "react";
import { Link, useNavBase, useRouter } from "@/lib/nav";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CreditCard,
  Paperclip,
  Send,
} from "lucide-react";
import { AutoReplyBadge, ChatFaqChips } from "@/components/ChatFaqChips";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";
import { useChatSocket } from "@/lib/useChatSocket";
import { useChatAutoScroll } from "@/lib/useChatAutoScroll";
import { useDemo } from "@/lib/store";
import { formatETB } from "@/lib/format";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { inquiryHref, parseInquiryThreadId, venueInquiryThreadId } from "@/lib/inquiry-links";
import { venueRequestStage } from "@/lib/venue-request-stage";

export function CustomerInquiryDetail({ inquiryId }: { inquiryId: string }) {
  const { locale } = useDemo();
  const isWeb = useNavBase() === "";
  const router = useRouter();
  const { kind, id: rawId } = parseInquiryThreadId(inquiryId);
  const isVenue = kind === "venue";

  const [loading, setLoading] = useState(true);
  const [threadData, setThreadData] = useState<any | null>(null);
  const [venueCatalog, setVenueCatalog] = useState<{ halls: any[]; packages: any[] }>({
    halls: [],
    packages: [],
  });
  const [showSlotPicker, setShowSlotPicker] = useState(false);
  const [slotHallId, setSlotHallId] = useState("");
  const [slotPackageId, setSlotPackageId] = useState("");
  const [slotDate, setSlotDate] = useState(() =>
    new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10)
  );
  const [slotStartHour, setSlotStartHour] = useState("10");
  const [slotEndHour, setSlotEndHour] = useState("18");
  const [slotGuests, setSlotGuests] = useState("150");

  const [replyContent, setReplyContent] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [sending, setSending] = useState(false);
  const [holdingCheckout, setHoldingCheckout] = useState(false);
  const [disputingId, setDisputingId] = useState<string | null>(null);
  const [moderationBanner, setModerationBanner] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(null);

  const threadMessages: any[] = Array.isArray(threadData?.messages) ? threadData.messages : [];
  const {
    containerRef: messagesContainerRef,
    onScroll: handleMessagesScroll,
    scrollToBottom,
  } = useChatAutoScroll({
    threadId: rawId,
    messageCount: threadMessages.length,
    lastMessageKey: threadMessages[threadMessages.length - 1]?.id ?? null,
  });

  const loadDetail = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const endpoint = isVenue
        ? `/api/inquiries/${encodeURIComponent(rawId)}`
        : `/api/vendor-inquiries/${encodeURIComponent(rawId)}`;
      const res = await fetch(endpoint);
      if (!isVenue && res.status === 404 && !silent) {
        const venueResponse = await fetch(`/api/inquiries/${encodeURIComponent(rawId)}`);
        if (venueResponse.ok) {
          router.replace(inquiryHref(venueInquiryThreadId(rawId)));
          return;
        }
      }
      if (!res.ok) {
        if (!silent) setThreadData(null);
        return;
      }
      const data = await res.json();
      setThreadData(data);

      if (!silent && isVenue && data?.conversation?.venueId) {
        const vRes = await fetch(`/api/venues/${encodeURIComponent(data.conversation.venueId)}`);
        if (vRes.ok) {
          const vData = await vRes.json();
          const hList = Array.isArray(vData.halls) ? vData.halls : [];
          setVenueCatalog({
            halls: hList,
            packages: Array.isArray(vData.packages) ? vData.packages : [],
          });
          if (hList.length > 0 && !slotHallId) {
            setSlotHallId(hList[0].id);
          }
        }
      }
    } catch {
      if (!silent) setThreadData(null);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inquiryId]);

  const { otherPartyTyping, sendTyping } = useChatSocket({
    enabled: isWeb,
    threadKind: isVenue ? "venue" : "vendor",
    threadId: rawId,
    onRefresh: () => {
      loadDetail(true);
    },
  });

  const handleUploadAttachment = async (file: File) => {
    setUploadingAttachment(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/uploads/receipt", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setAttachmentUrl(data.url);
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyContent.trim()) return;
    setSending(true);
    setFeedback(null);
    setModerationBanner(null);
    try {
      const postUrl = isVenue
        ? `/api/inquiries/${encodeURIComponent(rawId)}/messages`
        : `/api/vendor-inquiries/${encodeURIComponent(rawId)}/messages`;
      const res = await fetch(postUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: replyContent.trim(),
          attachmentUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send message");
      setReplyContent("");
      setAttachmentUrl(null);
      sendTyping(false);
      if (data.moderationWarning) {
        setModerationBanner(data.moderationWarning);
      }
      await loadDetail(true);
      scrollToBottom("smooth");
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setSending(false);
    }
  };

  const handleTapFaq = async (faq: { id: string; question: string }) => {
    if (sending) return;
    setSending(true);
    setFeedback(null);
    setModerationBanner(null);
    try {
      const postUrl = isVenue
        ? `/api/inquiries/${encodeURIComponent(rawId)}/messages`
        : `/api/vendor-inquiries/${encodeURIComponent(rawId)}/messages`;
      const res = await fetch(postUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: faq.question,
          faqId: faq.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send question");
      if (data.moderationWarning) {
        setModerationBanner(data.moderationWarning);
      }
      await loadDetail(true);
      scrollToBottom("smooth");
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setSending(false);
    }
  };

  const handleVendorProceedToPayment = async () => {
    setHoldingCheckout(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/payments/checkout-hold", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partnerType: "vendor", vendorInquiryId: rawId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not start checkout hold");
      router.push(`/payments/deposit?vendorInquiry=${encodeURIComponent(rawId)}`);
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setHoldingCheckout(false);
    }
  };

  const handleVenueProceedToPayment = async (existingBookingId?: string) => {
    setHoldingCheckout(true);
    setFeedback(null);
    try {
      let bodyPayload: any;
      if (existingBookingId) {
        bodyPayload = { partnerType: "venue", bookingId: existingBookingId };
      } else {
        if (!slotHallId || !slotDate) {
          throw new Error("Select a hall and date first");
        }
        const startIso = `${slotDate}T${String(slotStartHour).padStart(2, "0")}:00:00Z`;
        const endIso = `${slotDate}T${String(slotEndHour).padStart(2, "0")}:00:00Z`;
        bodyPayload = {
          partnerType: "venue",
          venueId: threadData.conversation.venueId,
          hallIds: [slotHallId],
          startTime: startIso,
          endTime: endIso,
          guestCount: Number(slotGuests || 100),
          packageId: slotPackageId || null,
          inquiryConversationId: rawId,
        };
      }

      const res = await fetch("/api/payments/checkout-hold", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not lock slot for checkout");
      router.push(`/payments/deposit?booking=${encodeURIComponent(data.booking.id)}`);
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setHoldingCheckout(false);
    }
  };

  const handleDispute = async (paymentId: string) => {
    const reason = window.prompt("Explain why you are disputing this pending transfer:");
    if (!reason || !reason.trim()) return;
    setDisputingId(paymentId);
    try {
      const res = await fetch(`/api/payments/${paymentId}/dispute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to escalate dispute");
      setFeedback({ type: "success", text: "Dispute escalated to Operations Admin." });
      await loadDetail();
      scrollToBottom("smooth");
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setDisputingId(null);
    }
  };

  if (loading) {
    return <LoadingSkeleton label="Loading conversation…" rows={6} />;
  }

  if (!threadData || (!threadData.conversation && !threadData.inquiry)) {
    return (
      <section className="card">
        <h1>Conversation not found</h1>
        <Link className="btn btn-secondary" href="/my-inquiries">
          <ArrowLeft size={15} /> Back to My Inquiries
        </Link>
      </section>
    );
  }

  const messages: any[] = Array.isArray(threadData.messages) ? threadData.messages : [];
  const activeFaqs: Array<{ id: string; question: string; answer: string; isActive?: boolean }> =
    isWeb && Array.isArray(threadData.faqs)
      ? threadData.faqs.filter((f: any) => f.isActive !== false)
      : [];
  const payments: any[] = isVenue
    ? Array.isArray(threadData.linkedPayments)
      ? threadData.linkedPayments
      : []
    : Array.isArray(threadData.payments)
    ? threadData.payments
    : [];
  const pendingPayments = payments.filter((p) => p.status === "pending_verification");

  const eventCompleted = Boolean(isVenue && threadData.eventCompleted);
  const activeBooking =
    isVenue && !eventCompleted
      ? (Array.isArray(threadData.linkedBookings) ? threadData.linkedBookings : []).find(
          (b: any) => b.status !== "cancelled"
        ) ?? null
      : null;

  const isConfirmed = isVenue
    ? Boolean(
        activeBooking?.status === "confirmed" &&
          new Date(activeBooking.endTime).getTime() >= Date.now()
      )
    : Boolean(
        threadData.inquiry?.status === "confirmed" &&
          (!threadData.inquiry?.eventDate ||
            threadData.inquiry.eventDate >= new Date().toISOString().slice(0, 10))
      );

  const title = isVenue
    ? threadData.conversation.venue?.name || threadData.conversation.subject || "Venue Chat"
    : threadData.inquiry.vendorName;
  const agreedTotal = isVenue
    ? Number(activeBooking?.agreedTotalEtb || activeBooking?.subtotalEtb || 0)
    : Number(threadData.inquiry?.agreedTotalEtb || 0);
  const amountPaid = isVenue
    ? Number(activeBooking?.amountPaidEtb || 0)
    : Number(threadData.inquiry?.amountPaidEtb || 0);
  const requestStage = isVenue
    ? venueRequestStage(
        threadData.conversation.bookingDecision,
        activeBooking,
        threadMessages.some((message) => Number(message.quotedTotalEtb) > 0)
      )
    : null;
  const directContact = isVenue
    ? threadData.venueContact
    : threadData.inquiry?.vendorPhone || threadData.inquiry?.vendorEmail
    ? { contactPhone: threadData.inquiry.vendorPhone, contactEmail: threadData.inquiry.vendorEmail }
    : null;

  return (
    <div className="page-stack">
      <div className="breadcrumbs">
        <Link href="/my-inquiries">My Inquiries</Link>
        <span aria-hidden="true">/</span>
        <span>{title}</span>
      </div>

      {feedback && (
        <div className={feedback.type === "error" ? "conflict-alert" : "success-message"}>
          {feedback.text}
        </div>
      )}

      <section className="card" style={{ display: "grid", gap: "12px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px" }}>
          <div>
            <p className="eyebrow">{isVenue ? "Venue Conversation" : "Vendor Conversation"}</p>
            <h1 style={{ margin: 0 }}>{title}</h1>
            {requestStage && (
              <p className="small-note">
                <strong>{requestStage.label}</strong> · {requestStage.next}
              </p>
            )}
            {!isVenue && threadData.inquiry?.eventDate && (
              <p className="small-note" style={{ margin: "4px 0 0" }}>
                <CalendarDays size={13} style={{ display: "inline", marginRight: "4px" }} />
                Event Date: {threadData.inquiry.eventDate}
              </p>
            )}
            {directContact && (directContact.contactPhone || directContact.contactEmail) && (
              <p className="small-note" style={{ margin: "4px 0 0", color: "var(--teal-dark)", fontWeight: 600 }}>
                Direct Contact Unlocked: {directContact.contactPhone || ""}{" "}
                {directContact.contactEmail ? `· ${directContact.contactEmail}` : ""}
              </p>
            )}
          </div>

          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            {agreedTotal > 0 && (
              <span className="pill" style={{ background: "var(--teal-soft)", color: "var(--teal-dark)", fontWeight: 700 }}>
                Paid {formatETB(amountPaid, locale)} / Agreed {formatETB(agreedTotal, locale)}
              </span>
            )}
            {!isVenue ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={holdingCheckout}
                onClick={handleVendorProceedToPayment}
              >
                <CreditCard size={15} /> {holdingCheckout ? "Preparing..." : "Proceed to Payment"}
              </button>
            ) : eventCompleted ? (
              <Link
                className="btn btn-primary"
                href={`/venues/${threadData.conversation.venueId}#venue-inquiry-box`}
              >
                Start New Event Inquiry
              </Link>
            ) : activeBooking ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={holdingCheckout}
                onClick={() => handleVenueProceedToPayment(activeBooking.id)}
              >
                <CreditCard size={15} /> {holdingCheckout ? "Locking 30m Hold..." : "Proceed to Payment"}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setShowSlotPicker((v) => !v)}
              >
                <CreditCard size={15} /> {showSlotPicker ? "Hide Slot Selector" : "Proceed to Payment"}
              </button>
            )}
          </div>
        </div>

        {isVenue && showSlotPicker && !activeBooking && (
          <div style={{ padding: "14px", borderRadius: "8px", background: "var(--paper)", border: "1px solid var(--teal)", display: "grid", gap: "10px" }}>
            <strong style={{ fontSize: "13px" }}>
              Select Hall &amp; Time Slot to Lock 30-Minute Checkout Hold
            </strong>
            <div className="form-grid-2col">
              <div>
                <label className="label">Hall *</label>
                <select className="field" value={slotHallId} onChange={(e) => setSlotHallId(e.target.value)}>
                  {venueCatalog.halls.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} (Cap {h.capacity} · {formatETB(h.pricePerDayEtb, locale)})
                    </option>
                  ))}
                </select>
              </div>
              {venueCatalog.packages.length > 0 && (
                <div>
                  <label className="label">Package (optional)</label>
                  <select className="field" value={slotPackageId} onChange={(e) => setSlotPackageId(e.target.value)}>
                    <option value="">Hall Only</option>
                    {venueCatalog.packages.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatETB(p.priceEtb, locale)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="label">Event Date *</label>
                <input type="date" className="field" value={slotDate} onChange={(e) => setSlotDate(e.target.value)} />
              </div>
              <div>
                <label className="label">Guests</label>
                <input type="number" min={1} className="field" value={slotGuests} onChange={(e) => setSlotGuests(e.target.value)} />
              </div>
              <div>
                <label className="label">Start Hour (UTC)</label>
                <input type="number" min={6} max={22} className="field" value={slotStartHour} onChange={(e) => setSlotStartHour(e.target.value)} />
              </div>
              <div>
                <label className="label">End Hour (UTC)</label>
                <input type="number" min={7} max={23} className="field" value={slotEndHour} onChange={(e) => setSlotEndHour(e.target.value)} />
              </div>
            </div>
            <div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={holdingCheckout || !slotHallId}
                onClick={() => handleVenueProceedToPayment()}
              >
                {holdingCheckout ? "Locking 30m Hold..." : "Lock 30-Min Hold & Proceed to Payment"}
              </button>
            </div>
          </div>
        )}
      </section>

      {eventCompleted && isVenue && (
        <div
          className="card"
          style={{
            background: "var(--teal-soft)",
            borderColor: "var(--teal)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "10px",
          }}
        >
          <span style={{ fontSize: "13px", color: "var(--teal-dark)" }}>
            <strong>Event completed.</strong> Planning another event with {title}? Start a fresh
            inquiry thread so dates, quotes, and payment protection stay separate.
          </span>
          <Link
            className="btn btn-secondary"
            href={`/venues/${threadData.conversation.venueId}#venue-inquiry-box`}
          >
            New Event Inquiry
          </Link>
        </div>
      )}

      {moderationBanner && !isConfirmed && (
        <div
          className="card"
          style={{
            background: "var(--warning-bg)",
            borderColor: "var(--warning)",
            display: "flex",
            gap: "8px",
            alignItems: "flex-start",
          }}
        >
          <AlertTriangle size={16} style={{ color: "var(--warning)", flexShrink: 0, marginTop: "2px" }} />
          <span style={{ fontSize: "13px", color: "var(--warning)" }}>{moderationBanner}</span>
        </div>
      )}

      {pendingPayments.length > 0 && (
        <section
          className="card"
          style={{ display: "grid", gap: "8px", background: "var(--warning-bg)", borderColor: "var(--warning)" }}
        >
          <strong>Pending Verification Transfers ({pendingPayments.length})</strong>
          {pendingPayments.map((p) => (
            <div
              key={p.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                background: "var(--surface)",
                padding: "8px 10px",
                borderRadius: "6px",
                border: "1px solid var(--line)",
              }}
            >
              <span style={{ fontSize: "13px" }}>
                <strong>{formatETB(p.amountEtb, locale)}</strong> ({String(p.provider).toUpperCase()}) · Ref:{" "}
                <code>{p.referenceCode}</code>
                {p.customerDisputedAt ? " · DISPUTED / ESCALATED TO OPS" : ""}
                {p.receiptImageUrl && (
                  <>
                    {" · "}
                    <ReceiptPreviewLink url={p.receiptImageUrl} label="Receipt" />
                  </>
                )}
              </span>
              {!p.customerDisputedAt && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={disputingId === p.id}
                  onClick={() => handleDispute(p.id)}
                  style={{ fontSize: "12px" }}
                >
                  {disputingId === p.id ? "Escalating..." : "Dispute / Provider Hasn't Confirmed"}
                </button>
              )}
            </div>
          ))}
        </section>
      )}

      <section className="card" style={{ display: "grid", gap: "14px" }}>
        <h2 style={{ margin: 0 }}>Messages ({messages.length})</h2>
        <div
          ref={messagesContainerRef}
          onScroll={handleMessagesScroll}
          style={{ display: "flex", flexDirection: "column", gap: "10px", maxHeight: "420px", overflowY: "auto" }}
        >
          {messages.map((m) => {
            const customerId = isVenue ? threadData.conversation.customerId : threadData.inquiry.customerId;
            const isMine = m.senderId === customerId;
            return (
              <div
                key={m.id}
                style={{
                  alignSelf: isMine ? "flex-end" : "flex-start",
                  maxWidth: "82%",
                  background: isMine ? "var(--teal-soft)" : "var(--paper)",
                  border: `1px solid ${m.moderationFlagged ? "var(--warning)" : isMine ? "var(--teal)" : "var(--line)"}`,
                  borderRadius: "10px",
                  padding: "10px 14px",
                  display: "grid",
                  gap: "6px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", fontSize: "11px", color: "var(--muted)" }}>
                  <strong style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                    {isMine ? "You" : isVenue ? "Venue" : threadData.inquiry.vendorName}
                    {isWeb && !isMine && m.isAutoReply && <AutoReplyBadge />}
                  </strong>
                  <span>{new Date(m.createdAt).toLocaleString()}</span>
                </div>
                <p style={{ margin: 0, fontSize: "14px", whiteSpace: "pre-wrap" }}>{m.content}</p>
                {m.quotedTotalEtb && (
                  <div
                    style={{
                      padding: "6px 10px",
                      borderRadius: "6px",
                      background: "var(--surface)",
                      border: "1px solid var(--teal)",
                      fontSize: "12px",
                    }}
                  >
                    <strong>Official Price Quote:</strong> Total {formatETB(m.quotedTotalEtb, locale)}
                    {m.quotedDepositEtb ? ` · Deposit ${formatETB(m.quotedDepositEtb, locale)}` : ""}
                  </div>
                )}
                {m.attachmentUrl && (
                  <ReceiptPreviewLink
                    url={m.attachmentUrl}
                    label="View Attachment"
                    icon="paperclip"
                    style={{ fontSize: "12px", fontWeight: 500 }}
                  />
                )}
                {m.moderationFlagged && !isConfirmed && (
                  <div
                    style={{
                      fontSize: "11px",
                      color: "var(--warning)",
                      background: "var(--warning-bg)",
                      padding: "4px 8px",
                      borderRadius: "4px",
                      border: "1px solid var(--warning)",
                    }}
                  >
                    Safety Notice: Addis Gathering is NOT liable for any financial loss that occurs from
                    off-platform communication or direct external payments made outside Checkout.
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {activeFaqs.length > 0 && (
          <div style={{ borderTop: "1px solid var(--line)", paddingTop: "12px" }}>
            <ChatFaqChips
              faqs={activeFaqs}
              label="Quick Questions (Instant Answer)"
              disabled={sending}
              onSelect={handleTapFaq}
            />
          </div>
        )}

        {isWeb && otherPartyTyping && (
          <p style={{ margin: 0, fontSize: "12px", color: "var(--teal)", fontStyle: "italic" }}>
            {isVenue ? "Venue" : threadData.inquiry.vendorName} is typing…
          </p>
        )}

        <form
          onSubmit={handleSendMessage}
          style={{
            display: "flex",
            gap: "8px",
            flexWrap: "wrap",
            alignItems: "center",
            borderTop: "1px solid var(--line)",
            paddingTop: "12px",
          }}
        >
          <label className="label" htmlFor="inquiry-reply-message" style={{ width: "100%" }}>
            Message
          </label>
          <input
            id="inquiry-reply-message"
            className="field"
            style={{ flex: 1, minWidth: "220px" }}
            aria-label="Message about dates, packages, or pricing"
            value={replyContent}
            onChange={(e) => {
              setReplyContent(e.target.value);
              if (isWeb) sendTyping(Boolean(e.target.value.trim()));
            }}
            onBlur={() => {
              if (isWeb) sendTyping(false);
            }}
            placeholder="Write a message about dates, packages, or pricing..."
            required
          />
          <label className="btn btn-secondary" style={{ cursor: "pointer" }}>
            <Paperclip size={14} /> {uploadingAttachment ? "Uploading..." : attachmentUrl ? "Attached ✓" : "Attach"}
            <input
              type="file"
              accept="image/*,application/pdf"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadAttachment(f);
              }}
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={sending || uploadingAttachment}>
            <Send size={14} /> {sending ? "Sending..." : "Send"}
          </button>
        </form>
      </section>
    </div>
  );
}
