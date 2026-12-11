"use client";

import React, { useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Coins,
  MessageSquare,
  Paperclip,
  Send,
  Tag,
  XCircle,
} from "lucide-react";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";
import { AutoReplyBadge } from "@/components/ChatFaqChips";
import { PartnerFaqManager } from "@/components/PartnerFaqManager";
import { useChatSocket } from "@/lib/useChatSocket";
import { useChatAutoScroll } from "@/lib/useChatAutoScroll";
import { useDemo } from "@/lib/store";
import { formatETB } from "@/lib/format";
import { t } from "@/lib/i18n";
import { StatusBadge } from "@/components/StatusBadge";
import { Heading } from "./shared";

export function VendorInquiries() {
  const { locale } = useDemo();
  const [loading, setLoading] = useState(true);
  const [inquiries, setInquiries] = useState<any[]>([]);
  const [vendor, setVendor] = useState<{ id: string; name: string } | null>(null);

  const load = (silent = false) => {
    if (!silent) setLoading(true);
    Promise.all([
      fetch("/api/vendor-inquiries?role=vendor").then((res) =>
        res.ok ? res.json() : { inquiries: [] }
      ),
      fetch("/api/vendors?mine=true").then((res) =>
        res.ok ? res.json() : { vendors: [] }
      ),
    ])
      .then(([inqData, vendorData]) => {
        setInquiries(Array.isArray(inqData.inquiries) ? inqData.inquiries : []);
        const owned = Array.isArray(vendorData.vendors) ? vendorData.vendors[0] : null;
        setVendor(owned ? { id: owned.id, name: owned.name } : null);
      })
      .catch(() => {})
      .finally(() => {
        if (!silent) setLoading(false);
      });
  };

  useEffect(() => {
    load(false);
  }, []);

  useChatSocket({
    enabled: true,
    onRefresh: () => load(true),
  });

  if (loading) {
    return (
      <section className="card" style={{ padding: "32px", textAlign: "center" }}>
        <p className="muted">Loading vendor inquiries &amp; chats...</p>
      </section>
    );
  }

  return (
    <div className="page-stack vendor-content-page vendor-inquiries-page">
      <Heading
        title={t("inquiries", locale)}
        description="Chat with event hosts, send formal price quotes, and Confirm Paid on customer transfers."
      />

      {vendor?.id && (
        <div id="faq-auto-replies">
          <PartnerFaqManager
            partnerType="vendor"
            partnerId={vendor.id}
            partnerName={vendor.name}
          />
        </div>
      )}

      {inquiries.length === 0 ? (
        <section className="card" style={{ padding: "32px", textAlign: "center" }}>
          <MessageSquare size={28} style={{ margin: "0 auto 8px", opacity: 0.4 }} />
          <p className="muted">No customer inquiries received yet.</p>
        </section>
      ) : (
        <div className="stacked-list">
          {inquiries.map((inq) => (
            <article className="card" key={inq.id} style={{ display: "grid", gap: "10px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px", flexWrap: "wrap" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <h2 style={{ margin: 0, fontSize: "17px" }}>{inq.customerName || "Customer"}</h2>
                    <StatusBadge status={inq.status} locale={locale} />
                    {inq.unreadCount > 0 && (
                      <span className="pill" style={{ background: "var(--teal)", color: "#fff", fontSize: "11px" }}>
                        {inq.unreadCount} unread
                      </span>
                    )}
                  </div>
                  <p className="small-note" style={{ margin: "4px 0 0" }}>
                    <CalendarDays size={13} style={{ display: "inline", marginRight: "4px" }} />
                    {inq.eventDate || "Flexible date"} · Lead #{inq.id.slice(0, 8)}
                    {inq.customerPhone ? ` · Customer Phone: ${inq.customerPhone}` : ""}
                  </p>
                </div>

                <div style={{ textAlign: "right" }}>
                  {inq.agreedTotalEtb ? (
                    <div style={{ fontSize: "13px", fontWeight: 700 }}>
                      Paid {formatETB(inq.amountPaidEtb || 0, locale)} / {formatETB(inq.agreedTotalEtb, locale)}
                    </div>
                  ) : inq.quotedTotalEtb ? (
                    <div style={{ fontSize: "13px", fontWeight: 700, color: "var(--teal-dark)" }}>
                      Quoted: {formatETB(inq.quotedTotalEtb, locale)}
                    </div>
                  ) : null}
                  <Link className="btn btn-primary" href={`/vendor/inquiries/${inq.id}`} style={{ marginTop: "6px" }}>
                    Open Chat &amp; Quotes
                  </Link>
                </div>
              </div>

              <p style={{ margin: 0, fontSize: "13px", color: "var(--muted)" }}>
                {inq.lastMessage ? inq.lastMessage.content : inq.detail}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function VendorInquiryDetail({ inquiryId }: { inquiryId: string }) {
  const { locale } = useDemo();
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<any | null>(null);
  const [replyContent, setReplyContent] = useState("");
  const [quotedTotal, setQuotedTotal] = useState("");
  const [quotedDeposit, setQuotedDeposit] = useState("");
  const [showQuote, setShowQuote] = useState(false);
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [sending, setSending] = useState(false);
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [moderationBanner, setModerationBanner] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadDetail = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`/api/vendor-inquiries/${encodeURIComponent(inquiryId)}`);
      if (!res.ok) {
        if (!silent) setDetail(null);
      } else {
        const data = await res.json();
        setDetail(data);
      }
    } catch {
      if (!silent) setDetail(null);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inquiryId]);

  const { otherPartyTyping, sendTyping } = useChatSocket({
    enabled: true,
    threadKind: "vendor",
    threadId: inquiryId,
    onRefresh: () => loadDetail(true),
  });

  const detailMessages = Array.isArray(detail?.messages) ? detail.messages : [];
  const {
    containerRef: messagesContainerRef,
    onScroll: handleMessagesScroll,
    scrollToBottom,
  } = useChatAutoScroll({
    threadId: inquiryId,
    messageCount: detailMessages.length,
    lastMessageKey: detailMessages[detailMessages.length - 1]?.id ?? null,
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
      const res = await fetch(`/api/vendor-inquiries/${encodeURIComponent(inquiryId)}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: replyContent.trim(),
          attachmentUrl,
          quotedTotalEtb: quotedTotal ? Number(quotedTotal) : null,
          quotedDepositEtb: quotedDeposit ? Number(quotedDeposit) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send message");
      setReplyContent("");
      setAttachmentUrl(null);
      setQuotedTotal("");
      setQuotedDeposit("");
      setShowQuote(false);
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

  const handleVerifyPayment = async (paymentId: string, action: "approve" | "reject") => {
    setBusyPaymentId(paymentId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/payments/${paymentId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          rejectionReason: action === "reject" ? "Transfer not received" : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Verification failed");
      setFeedback({
        type: "success",
        text:
          action === "approve"
            ? "Confirmed Paid! Deal is confirmed and commission deducted from your wallet."
            : "Transfer reference rejected.",
      });
      await loadDetail();
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleDeclineInquiry = async () => {
    setFeedback(null);
    try {
      const res = await fetch(`/api/vendor-inquiries/${encodeURIComponent(inquiryId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "declined" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to decline");
      setFeedback({ type: "success", text: "Inquiry marked as declined." });
      await loadDetail();
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    }
  };

  if (loading) {
    return (
      <section className="card" style={{ padding: "32px", textAlign: "center" }}>
        <p className="muted">Loading inquiry thread...</p>
      </section>
    );
  }

  if (!detail?.inquiry) {
    return (
      <section className="card">
        <h1>Inquiry not found</h1>
        <Link className="btn btn-secondary" href="/vendor/inquiries">
          <ArrowLeft size={15} /> Back to Inquiries
        </Link>
      </section>
    );
  }

  const inq = detail.inquiry;
  const messages = Array.isArray(detail.messages) ? detail.messages : [];
  const payments = Array.isArray(detail.payments) ? detail.payments : [];
  const pendingPayments = payments.filter((p: any) => p.status === "pending_verification");
  const isConfirmed = inq.status === "confirmed";
  const priceFloor = detail.priceFloor;

  return (
    <div className="page-stack vendor-content-page vendor-inquiry-detail-page">
      <div className="breadcrumbs">
        <Link href="/vendor/inquiries">{t("inquiries", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{inq.customerName || inq.id.slice(0, 8)}</span>
      </div>

      {feedback && (
        <div className={feedback.type === "error" ? "error-message" : "success-message"}>
          {feedback.text}
        </div>
      )}

      <section className="card" style={{ display: "grid", gap: "12px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <h1 style={{ margin: 0, fontSize: "20px" }}>{inq.customerName}</h1>
              <StatusBadge status={inq.status} locale={locale} />
            </div>
            <p className="small-note" style={{ margin: "4px 0 0" }}>
              Event Date: <strong>{inq.eventDate || "TBD"}</strong>
              {inq.customerPhone ? ` · Phone: ${inq.customerPhone}` : " · Direct phone unlocks after Confirm Paid"}
            </p>
          </div>

          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            {inq.agreedTotalEtb ? (
              <span className="pill" style={{ background: "var(--teal-soft)", color: "var(--teal-dark)", fontWeight: 700 }}>
                Paid {formatETB(inq.amountPaidEtb || 0, locale)} / {formatETB(inq.agreedTotalEtb, locale)}
              </span>
            ) : null}
            {!isConfirmed && inq.status !== "declined" && (
              <button type="button" className="btn btn-secondary" onClick={handleDeclineInquiry}>
                Decline Lead
              </button>
            )}
          </div>
        </div>

        {priceFloor && priceFloor.referencePriceEtb > 0 && (
          <p className="small-note" style={{ margin: 0 }}>
            Listed / Quoted Reference: {formatETB(priceFloor.referencePriceEtb, locale)} · Minimum Customer
            Agreed Price ({priceFloor.minPriceFloorPct}% floor):{" "}
            <strong>{formatETB(priceFloor.minAgreedTotalEtb, locale)}</strong>
          </p>
        )}
      </section>

      {moderationBanner && !isConfirmed && (
        <div className="card" style={{ background: "#fffbeb", borderColor: "#f59e0b", display: "flex", gap: "8px", alignItems: "flex-start" }}>
          <AlertTriangle size={16} style={{ color: "#b45309", flexShrink: 0, marginTop: "2px" }} />
          <span style={{ fontSize: "13px", color: "#92400e" }}>{moderationBanner}</span>
        </div>
      )}

      {pendingPayments.length > 0 && (
        <section className="card" style={{ background: "#fffbeb", borderColor: "#fde68a", display: "grid", gap: "10px" }}>
          <h2 style={{ display: "flex", alignItems: "center", gap: "6px", margin: 0 }}>
            <Coins size={18} /> Pending Customer Transfers ({pendingPayments.length})
          </h2>
          {pendingPayments.map((p: any) => (
            <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", padding: "10px", background: "#fff", borderRadius: "8px", border: "1px solid #fcd34d" }}>
              <div>
                <strong>{formatETB(p.amountEtb, locale)}</strong> ({String(p.provider).toUpperCase()}) · Ref:{" "}
                <code>{p.referenceCode}</code> · Agreed Total: {formatETB(p.agreedTotalEtb ?? p.amountEtb, locale)}
                {p.receiptImageUrl && (
                  <>
                    {" · "}
                    <ReceiptPreviewLink url={p.receiptImageUrl} label="Receipt" />
                  </>
                )}
              </div>
              <div style={{ display: "flex", gap: "6px" }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busyPaymentId === p.id}
                  onClick={() => handleVerifyPayment(p.id, "approve")}
                >
                  <CheckCircle2 size={14} /> Confirm Paid
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busyPaymentId === p.id}
                  onClick={() => handleVerifyPayment(p.id, "reject")}
                >
                  <XCircle size={14} /> Reject
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="card" style={{ display: "grid", gap: "14px" }}>
        <h2 style={{ margin: 0 }}>Conversation History ({messages.length})</h2>
        <div
          ref={messagesContainerRef}
          onScroll={handleMessagesScroll}
          style={{ display: "flex", flexDirection: "column", gap: "10px", maxHeight: "420px", overflowY: "auto" }}
        >
          {messages.map((m: any) => {
            const isCustomerMsg = m.senderId === inq.customerId;
            return (
              <div
                key={m.id}
                style={{
                  alignSelf: isCustomerMsg ? "flex-start" : "flex-end",
                  maxWidth: "82%",
                  background: isCustomerMsg ? "var(--paper)" : "var(--teal-soft)",
                  border: `1px solid ${m.moderationFlagged ? "#f59e0b" : isCustomerMsg ? "var(--line)" : "var(--teal)"}`,
                  borderRadius: "10px",
                  padding: "10px 14px",
                  display: "grid",
                  gap: "6px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", fontSize: "11px", color: "var(--muted)" }}>
                  <strong style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                    {isCustomerMsg ? inq.customerName : "You (Vendor)"}
                    {m.isAutoReply && <AutoReplyBadge />}
                  </strong>
                  <span>{new Date(m.createdAt).toLocaleString()}</span>
                </div>
                <p style={{ margin: 0, fontSize: "14px", whiteSpace: "pre-wrap" }}>{m.content}</p>
                {m.quotedTotalEtb && (
                  <div style={{ padding: "6px 10px", borderRadius: "6px", background: "#fff", border: "1px solid var(--teal)", fontSize: "12px" }}>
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
                  <div style={{ fontSize: "11px", color: "#92400e", background: "#fffbeb", padding: "4px 8px", borderRadius: "4px", border: "1px solid #fde68a" }}>
                    Partner Agreement Warning: Exchanging off-platform contact details before payment violates your Yabota Partner Agreement.
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {otherPartyTyping && (
          <p style={{ margin: 0, fontSize: "12px", color: "var(--teal)", fontStyle: "italic" }}>
            {inq.customerName || "Customer"} is typing…
          </p>
        )}

        <form onSubmit={handleSendMessage} style={{ display: "grid", gap: "10px", borderTop: "1px solid var(--line)", paddingTop: "12px" }}>
          {showQuote && (
            <div className="form-grid-2col" style={{ padding: "10px", borderRadius: "8px", background: "var(--paper)", border: "1px solid var(--line)" }}>
              <div>
                <label className="label">Total Agreed Quote (ETB)</label>
                <input
                  type="number"
                  className="field"
                  value={quotedTotal}
                  onChange={(e) => setQuotedTotal(e.target.value)}
                  placeholder="e.g. 50000"
                />
              </div>
              <div>
                <label className="label">Requested Deposit (ETB)</label>
                <input
                  type="number"
                  className="field"
                  value={quotedDeposit}
                  onChange={(e) => setQuotedDeposit(e.target.value)}
                  placeholder="e.g. 15000"
                />
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            <input
              className="field"
              style={{ flex: 1, minWidth: "220px" }}
              value={replyContent}
              onChange={(e) => {
                setReplyContent(e.target.value);
                sendTyping(Boolean(e.target.value.trim()));
              }}
              onBlur={() => sendTyping(false)}
              placeholder="Write a message or package proposal..."
              required
            />
            <button type="button" className="btn btn-secondary" onClick={() => setShowQuote((v) => !v)}>
              <Tag size={14} /> {showQuote ? "Hide Quote" : "Attach Quote"}
            </button>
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
          </div>
        </form>
      </section>
    </div>
  );
}
