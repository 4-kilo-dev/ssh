"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useChatSocket } from "@/lib/useChatSocket";
import { useDemo } from "@/lib/store";
import { formatETB } from "@/lib/format";
import { uploadReceiptFile, verifyPaymentTransfer } from "@/lib/client-payments";
import { t } from "@/lib/i18n";
import { fetchOwnedVendor } from "./shared";
import { PartnerMessenger } from "@/components/messenger/PartnerMessenger";
import type {
  MessengerFilterTab,
  MessengerInfoRow,
  MessengerMessage,
  MessengerPendingPayment,
  MessengerStatusTone,
  MessengerThread,
} from "@/components/messenger/types";

type StatusFilter = "all" | "new" | "responded" | "confirmed" | "declined";

const VENDOR_QUICK_REPLIES = [
  "We're available for your date!",
  "Happy to share a custom quote.",
  "Could you share your guest count & venue?",
];

const STATUS_LABELS: Record<StatusFilter, string> = {
  all: "All",
  new: "New",
  responded: "Responded",
  confirmed: "Confirmed",
  declined: "Declined",
};

function toStatusTone(status?: string | null): MessengerStatusTone {
  if (status === "confirmed") return "confirmed";
  if (status === "declined") return "declined";
  if (status === "responded") return "responded";
  return "new";
}

export function VendorInquiries({
  initialSelectedId,
}: {
  initialSelectedId?: string;
} = {}) {
  const { locale } = useDemo();
  const [loadingList, setLoadingList] = useState(true);
  const [inquiries, setInquiries] = useState<any[]>([]);
  const [vendor, setVendor] = useState<{
    id: string;
    name: string;
    priceRange?: string | null;
  } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId ?? null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [initialFaqOpen, setInitialFaqOpen] = useState(false);

  // Active thread state
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detail, setDetail] = useState<any | null>(null);
  const [replyContent, setReplyContent] = useState("");
  const [quotedTotal, setQuotedTotal] = useState("");
  const [quotedDeposit, setQuotedDeposit] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [sending, setSending] = useState(false);
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [moderationBanner, setModerationBanner] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  const loadList = useCallback(
    (silent = false) => {
      if (!silent) setLoadingList(true);
      Promise.all([
        fetch("/api/vendor-inquiries?role=vendor").then((res) =>
          res.ok ? res.json() : { inquiries: [] }
        ),
        fetchOwnedVendor(),
      ])
        .then(([inqData, owned]) => {
          const list = Array.isArray(inqData.inquiries) ? inqData.inquiries : [];
          setInquiries(list);
          setSelectedId((prev) => {
            if (prev && list.some((i: any) => i.id === prev)) return prev;
            if (initialSelectedId && list.some((i: any) => i.id === initialSelectedId)) {
              return initialSelectedId;
            }
            return list[0]?.id ?? initialSelectedId ?? null;
          });
          setVendor(owned ? { id: owned.id, name: owned.name, priceRange: owned.priceRange } : null);
        })
        .catch(() => {})
        .finally(() => {
          if (!silent) setLoadingList(false);
        });
    },
    [initialSelectedId]
  );

  const loadDetail = useCallback(async (id: string, silent = false) => {
    if (!silent) setLoadingDetail(true);
    try {
      const res = await fetch(`/api/vendor-inquiries/${encodeURIComponent(id)}`);
      if (!res.ok) {
        if (!silent) setDetail(null);
      } else {
        setDetail(await res.json());
      }
    } catch {
      if (!silent) setDetail(null);
    } finally {
      if (!silent) setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    loadList(false);
    if (typeof window !== "undefined" && window.location.hash === "#faq-auto-replies") {
      setInitialFaqOpen(true);
    }
  }, [loadList]);

  useEffect(() => {
    if (initialSelectedId) setSelectedId(initialSelectedId);
  }, [initialSelectedId]);

  const filters = useMemo<ReadonlyArray<MessengerFilterTab<StatusFilter>>>(() => {
    const counts: Record<StatusFilter, number> = {
      all: inquiries.length,
      new: 0,
      responded: 0,
      confirmed: 0,
      declined: 0,
    };
    for (const item of inquiries) {
      const s = item?.status as StatusFilter;
      if (s in counts && s !== "all") counts[s] += 1;
    }
    return (["all", "new", "responded", "confirmed", "declined"] as const).map((key) => ({
      key,
      label: STATUS_LABELS[key],
      count: counts[key],
    }));
  }, [inquiries]);

  const filteredThreads = useMemo<MessengerThread[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return inquiries
      .filter((inq) => {
        if (statusFilter !== "all" && inq.status !== statusFilter) return false;
        if (!q) return true;
        const hay = [
          inq.customerName,
          inq.eventDate,
          inq.id,
          inq.lastMessage?.content,
          inq.detail,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      })
      .map((inq) => {
        const tone = toStatusTone(inq.status);
        const unread = typeof inq.unreadCount === "number" ? inq.unreadCount : 0;
        return {
          id: inq.id,
          customerName: inq.customerName || "Customer",
          customerPhone: inq.customerPhone || null,
          preview: inq.lastMessage?.content || inq.detail || "No messages yet",
          timestamp: inq.lastMessage?.createdAt || inq.updatedAt || inq.createdAt,
          statusKey: String(inq.status || "new"),
          statusTone: tone,
          statusLabel: STATUS_LABELS[tone],
          unreadCount: unread,
          needsAttention: unread > 0 || tone === "new",
          lastFromPartner: Boolean(
            inq.lastMessage?.senderId &&
              inq.customerId &&
              inq.lastMessage.senderId !== inq.customerId
          ),
          eventDate: inq.eventDate || null,
        };
      });
  }, [inquiries, statusFilter, searchQuery]);

  const activeThread = useMemo<MessengerThread | null>(() => {
    if (selectedId) {
      const match = filteredThreads.find((th) => th.id === selectedId);
      if (match) return match;
      if (statusFilter === "all" && !searchQuery.trim() && detail?.inquiry?.id === selectedId) {
        const inq = detail.inquiry;
        const tone = toStatusTone(inq.status);
        return {
          id: inq.id,
          customerName: inq.customerName || "Customer",
          customerPhone: inq.customerPhone || null,
          preview: inq.detail || "",
          timestamp: inq.updatedAt || inq.createdAt,
          statusKey: String(inq.status || "new"),
          statusTone: tone,
          statusLabel: STATUS_LABELS[tone],
          eventDate: inq.eventDate || null,
        };
      }
    }
    return filteredThreads[0] ?? null;
  }, [filteredThreads, selectedId, statusFilter, searchQuery, detail]);

  const activeId = activeThread?.id ?? null;

  useEffect(() => {
    setReplyContent("");
    setQuotedTotal("");
    setQuotedDeposit("");
    setAttachmentUrl(null);
    setModerationBanner(null);
    setFeedback(null);
    if (activeId) {
      void loadDetail(activeId, false);
    } else {
      setDetail(null);
    }
  }, [activeId, loadDetail]);

  const { otherPartyTyping, sendTyping } = useChatSocket({
    enabled: Boolean(activeId),
    threadKind: "vendor",
    threadId: activeId ?? undefined,
    onRefresh: () => {
      loadList(true);
      if (activeId) void loadDetail(activeId, true);
    },
  });

  const handleUploadAttachment = async (file: File) => {
    setUploadingAttachment(true);
    setFeedback(null);
    try {
      const url = await uploadReceiptFile(file);
      setAttachmentUrl(url);
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleSend = async () => {
    if (!activeId || !replyContent.trim()) return;
    setSending(true);
    setFeedback(null);
    setModerationBanner(null);
    try {
      const res = await fetch(`/api/vendor-inquiries/${encodeURIComponent(activeId)}/messages`, {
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
      sendTyping(false);
      if (data.moderationWarning) setModerationBanner(data.moderationWarning);
      await loadDetail(activeId, true);
      loadList(true);
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setSending(false);
    }
  };

  const handleVerifyPayment = async (paymentId: string, action: "approve" | "reject") => {
    if (!activeId) return;
    setBusyPaymentId(paymentId);
    setFeedback(null);
    try {
      await verifyPaymentTransfer({
        paymentId,
        action,
        rejectionReason: action === "reject" ? "Transfer not received" : undefined,
      });
      setFeedback({
        type: "success",
        text:
          action === "approve"
            ? "Confirmed Paid! Deal is confirmed and commission deducted from your wallet."
            : "Transfer reference rejected.",
      });
      await loadDetail(activeId, true);
      loadList(true);
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleDeclineLead = async () => {
    if (!activeId) return;
    setFeedback(null);
    try {
      const res = await fetch(`/api/vendor-inquiries/${encodeURIComponent(activeId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "declined" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to decline");
      setFeedback({ type: "success", text: "Inquiry marked as declined." });
      await loadDetail(activeId, true);
      loadList(true);
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    }
  };

  const activeDetailInq = detail?.inquiry?.id === activeId ? detail.inquiry : null;
  const messages = useMemo<MessengerMessage[]>(() => {
    const raw = activeDetailInq && Array.isArray(detail?.messages) ? detail.messages : [];
    return raw.map((m: any) => {
      const isCustomer = m.senderId === activeDetailInq.customerId;
      return {
        id: m.id,
        isPartnerSender: !isCustomer,
        senderName: isCustomer ? activeDetailInq.customerName || "Customer" : "You",
        content: m.content,
        createdAt: m.createdAt,
        isAutoReply: Boolean(m.isAutoReply),
        quotedTotalEtb: m.quotedTotalEtb ?? null,
        quotedDepositEtb: m.quotedDepositEtb ?? null,
        attachmentUrl: m.attachmentUrl ?? null,
        moderationFlagged: Boolean(m.moderationFlagged),
      };
    });
  }, [activeDetailInq, detail]);

  const pendingPayments = useMemo<MessengerPendingPayment[]>(() => {
    const raw = activeDetailInq && Array.isArray(detail?.payments) ? detail.payments : [];
    return raw
      .filter((p: any) => p.status === "pending_verification")
      .map((p: any) => ({
        id: p.id,
        amountEtb: p.amountEtb,
        provider: p.provider,
        referenceCode: p.referenceCode,
        agreedTotalEtb: p.agreedTotalEtb ?? null,
        receiptImageUrl: p.receiptImageUrl ?? null,
      }));
  }, [activeDetailInq, detail]);

  const isConfirmed = activeDetailInq?.status === "confirmed";
  const remainingEtb = activeDetailInq?.agreedTotalEtb
    ? Math.max(0, activeDetailInq.agreedTotalEtb - (activeDetailInq.amountPaidEtb || 0))
    : 0;

  const infoEventRows: MessengerInfoRow[] = activeDetailInq
    ? [
        { label: "Date", value: activeDetailInq.eventDate || "Flexible", tabular: true },
        {
          label: "Phone",
          value: activeDetailInq.customerPhone ? (
            <a className="vnd-inline-link" href={`tel:${activeDetailInq.customerPhone}`}>
              {activeDetailInq.customerPhone}
            </a>
          ) : (
            <span style={{ color: "var(--muted)" }}>Locked until paid</span>
          ),
        },
      ]
    : [];

  const infoDealContent = activeDetailInq ? (
    activeDetailInq.agreedTotalEtb ? (
      <div className="msg-kv-list">
        <div className="msg-kv-row">
          <span className="msg-kv-label">Agreed Total</span>
          <span className="msg-kv-value msg-tabular">
            {formatETB(activeDetailInq.agreedTotalEtb, locale)}
          </span>
        </div>
        <div className="msg-kv-row">
          <span className="msg-kv-label">Paid</span>
          <span className="msg-kv-value msg-tabular" style={{ color: "var(--success)" }}>
            {formatETB(activeDetailInq.amountPaidEtb || 0, locale)}
          </span>
        </div>
        <div className="msg-kv-row">
          <span className="msg-kv-label">Remaining</span>
          <span className="msg-kv-value msg-tabular">{formatETB(remainingEtb, locale)}</span>
        </div>
      </div>
    ) : activeDetailInq.quotedTotalEtb ? (
      <div className="msg-kv-list">
        <div className="msg-kv-row">
          <span className="msg-kv-label">Latest Quote</span>
          <span className="msg-kv-value msg-tabular">
            {formatETB(activeDetailInq.quotedTotalEtb, locale)}
          </span>
        </div>
      </div>
    ) : (
      <p style={{ margin: 0, fontSize: "12.5px", color: "var(--muted)" }}>
        No official quote sent yet.
      </p>
    )
  ) : null;

  return (
    <PartnerMessenger
      locale={locale}
      title={t("inquiries", locale)}
      partnerName={vendor?.name}
      threads={filteredThreads}
      selectedThreadId={activeId}
      onSelectThread={(id) => setSelectedId(id)}
      filters={filters}
      activeFilter={statusFilter}
      onFilterChange={setStatusFilter}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      loadingList={loadingList}
      emptyTitle="No customer inquiries yet"
      emptyDescription="When event hosts message you from your public listing, conversations will open here."
      faqConfig={
        vendor?.id
          ? {
              partnerType: "vendor",
              partnerId: vendor.id,
              partnerName: vendor.name,
              listingPriceRange: vendor.priceRange,
            }
          : null
      }
      initialFaqOpen={initialFaqOpen}
      initialMobileChatOpen={Boolean(initialSelectedId)}
      activeThread={activeThread}
      messages={messages}
      loadingMessages={loadingDetail}
      feedback={feedback}
      moderationBanner={moderationBanner}
      hideModeration={isConfirmed}
      pendingPayments={pendingPayments}
      canVerifyPayments
      busyPaymentId={busyPaymentId}
      onVerifyPayment={handleVerifyPayment}
      otherPartyTyping={otherPartyTyping}
      quickReplies={VENDOR_QUICK_REPLIES}
      moderationReminderText="Partner Agreement Warning: Exchanging off-platform contact details before payment violates your Addis Gathering Partner Agreement."
      replyContent={replyContent}
      setReplyContent={setReplyContent}
      onTypingChange={sendTyping}
      onSend={handleSend}
      sending={sending}
      canCompose
      allowQuote
      quotedTotalEtb={quotedTotal}
      setQuotedTotalEtb={setQuotedTotal}
      quotedDepositEtb={quotedDeposit}
      setQuotedDepositEtb={setQuotedDeposit}
      attachmentUrl={attachmentUrl}
      onUploadAttachment={handleUploadAttachment}
      onClearAttachment={() => setAttachmentUrl(null)}
      uploadingAttachment={uploadingAttachment}
      infoEventRows={infoEventRows}
      infoBrief={activeDetailInq?.detail || null}
      infoDealContent={infoDealContent}
      infoActionsSlot={
        activeDetailInq && !isConfirmed && activeDetailInq.status !== "declined" ? (
          <button
            type="button"
            className="btn btn-secondary"
            style={{ width: "100%" }}
            onClick={handleDeclineLead}
          >
            Decline Lead
          </button>
        ) : null
      }
    />
  );
}

export function VendorInquiryDetail({ inquiryId }: { inquiryId: string }) {
  return <VendorInquiries initialSelectedId={inquiryId} />;
}
