"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavBase, useRouter } from "@/lib/nav";
import { uploadReceiptFile } from "@/lib/client-payments";
import { useChatSocket } from "@/lib/useChatSocket";
import { useDemo } from "@/lib/store";
import { inquiryHref, parseInquiryThreadId, venueInquiryThreadId } from "@/lib/inquiry-links";
import { parseVenueBookingPrefill } from "@/lib/inquiry-booking-prefill";
import { todayInAddis } from "@/components/manager/manager-dates";
import { venueRequestStage } from "@/lib/venue-request-stage";
import type {
  MessengerFilterTab,
  MessengerMessage,
  MessengerPendingPayment,
  MessengerStatusTone,
  MessengerThread,
} from "@/components/messenger/types";
import { localCategory } from "./shared";

export type CustomerFilter = "all" | "venue" | "vendor" | "confirmed" | "declined";

interface CombinedThreadSummary {
  threadId: string;
  rawId: string;
  kind: "venue" | "vendor";
  title: string;
  subtitle: string;
  status: string;
  eventDate?: string | null;
  agreedTotalEtb?: number;
  amountPaidEtb?: number;
  quotedTotalEtb?: number | null;
  updatedAt: string;
  preview?: string | null;
  lastFromPartner?: boolean;
}

export function toCustomerStatus(status?: string | null): {
  tone: MessengerStatusTone;
  label: string;
} {
  const s = String(status || "open").toLowerCase();
  if (s === "confirmed" || s === "accepted" || s === "completed") {
    return {
      tone: "confirmed",
      label: s === "completed" ? "Completed" : s === "accepted" ? "Accepted" : "Confirmed",
    };
  }
  if (s === "declined" || s === "cancelled") {
    return { tone: "declined", label: s === "cancelled" ? "Cancelled" : "Declined" };
  }
  if (s === "responded") {
    return { tone: "responded", label: "Responded" };
  }
  return { tone: "new", label: "Open" };
}

export function useCustomerInquiries(initialSelectedId?: string) {
  const { locale } = useDemo();
  const isWeb = useNavBase() === "";
  const router = useRouter();

  const [loadingList, setLoadingList] = useState(true);
  const [summaries, setSummaries] = useState<CombinedThreadSummary[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(
    initialSelectedId ?? null
  );
  const [filter, setFilter] = useState<CustomerFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [loadingDetail, setLoadingDetail] = useState(false);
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
  const [canAutoStartVenueDeposit, setCanAutoStartVenueDeposit] = useState(false);

  const [replyContent, setReplyContent] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [sending, setSending] = useState(false);
  const [holdingCheckout, setHoldingCheckout] = useState(false);
  const [disputingId, setDisputingId] = useState<string | null>(null);
  const [moderationBanner, setModerationBanner] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(
    null
  );

  const loadList = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingList(true);
      try {
        const [venueRes, vendorRes] = await Promise.all([
          fetch("/api/inquiries"),
          fetch("/api/vendor-inquiries?scope=customer"),
        ]);
        const venueData = venueRes.ok ? await venueRes.json() : [];
        const vendorData = vendorRes.ok ? await vendorRes.json() : { inquiries: [] };

        const vList: CombinedThreadSummary[] = (Array.isArray(venueData) ? venueData : []).map(
          (c: any) => ({
            threadId: venueInquiryThreadId(c.id),
            rawId: c.id,
            kind: "venue",
            title: c.venue?.name || c.subject || "Venue Inquiry",
            subtitle: c.subject || "Venue Chat",
            status: c.eventCompleted
              ? "completed"
              : c.bookingDecision === "declined"
                ? "declined"
                : c.bookingDecision === "accepted"
                  ? "accepted"
                  : c.status || "open",
            eventDate: c.eventDate || null,
            updatedAt: c.updatedAt || c.createdAt,
            preview: c.lastMessage?.content || c.subject || "Venue inquiry",
            lastFromPartner: Boolean(
              c.lastMessage?.senderId && c.customerId && c.lastMessage.senderId !== c.customerId
            ),
          })
        );

        const vendList: CombinedThreadSummary[] = (
          Array.isArray(vendorData.inquiries) ? vendorData.inquiries : []
        ).map((vi: any) => ({
          threadId: vi.id,
          rawId: vi.id,
          kind: "vendor",
          title: vi.vendorName || "Vendor",
          subtitle: `${localCategory(vi.vendorCategory || "", locale)}${
            vi.eventDate ? ` · ${vi.eventDate}` : ""
          }`,
          status: vi.status,
          eventDate: vi.eventDate || null,
          agreedTotalEtb: vi.agreedTotalEtb,
          amountPaidEtb: vi.amountPaidEtb,
          quotedTotalEtb: vi.quotedTotalEtb,
          updatedAt: vi.updatedAt || vi.createdAt,
          preview: vi.lastMessage?.content || vi.detail || "Vendor inquiry",
          lastFromPartner: Boolean(
            vi.lastMessage?.senderId && vi.customerId && vi.lastMessage.senderId !== vi.customerId
          ),
        }));

        const merged = [...vList, ...vendList].sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
        setSummaries(merged);
        setSelectedThreadId((prev) => {
          if (prev && merged.some((m) => m.threadId === prev)) return prev;
          if (initialSelectedId) return initialSelectedId;
          return merged[0]?.threadId ?? null;
        });
      } catch {
        // Keep existing threads on transient failure
      } finally {
        if (!silent) setLoadingList(false);
      }
    },
    [locale, initialSelectedId]
  );

  useEffect(() => {
    void loadList(false);
  }, [loadList]);

  useEffect(() => {
    if (initialSelectedId) setSelectedThreadId(initialSelectedId);
  }, [initialSelectedId]);

  const filters = useMemo<ReadonlyArray<MessengerFilterTab<CustomerFilter>>>(() => {
    let venueCount = 0;
    let vendorCount = 0;
    let confirmedCount = 0;
    let declinedCount = 0;
    for (const s of summaries) {
      if (s.kind === "venue") venueCount += 1;
      else vendorCount += 1;
      const { tone } = toCustomerStatus(s.status);
      if (tone === "confirmed") confirmedCount += 1;
      if (tone === "declined") declinedCount += 1;
    }
    return [
      { key: "all", label: "All", count: summaries.length },
      { key: "venue", label: "Venues", count: venueCount },
      { key: "vendor", label: "Vendors", count: vendorCount },
      { key: "confirmed", label: "Confirmed", count: confirmedCount },
      { key: "declined", label: "Declined", count: declinedCount },
    ];
  }, [summaries]);

  const visibleThreads = useMemo<MessengerThread[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return summaries
      .filter((item) => {
        const { tone } = toCustomerStatus(item.status);
        if (filter === "venue" && item.kind !== "venue") return false;
        if (filter === "vendor" && item.kind !== "vendor") return false;
        if (filter === "confirmed" && tone !== "confirmed") return false;
        if (filter === "declined" && tone !== "declined") return false;
        if (!q) return true;
        return `${item.title} ${item.subtitle} ${item.preview || ""} ${item.threadId}`
          .toLowerCase()
          .includes(q);
      })
      .map((item) => {
        const { tone, label } = toCustomerStatus(item.status);
        return {
          id: item.threadId,
          customerName: item.title,
          preview: item.preview || item.subtitle,
          timestamp: item.updatedAt,
          statusKey: item.status,
          statusTone: tone,
          statusLabel: label,
          needsAttention: Boolean(
            item.quotedTotalEtb && tone !== "confirmed" && tone !== "declined"
          ),
          lastFromPartner: item.lastFromPartner,
          eventDate: item.eventDate || null,
        };
      });
  }, [summaries, filter, searchQuery]);

  const activeThreadId = useMemo(() => {
    if (selectedThreadId && visibleThreads.some((t) => t.id === selectedThreadId)) {
      return selectedThreadId;
    }
    if (selectedThreadId && filter === "all" && !searchQuery.trim()) {
      return selectedThreadId;
    }
    return visibleThreads[0]?.id ?? null;
  }, [visibleThreads, selectedThreadId, filter, searchQuery]);

  const parsedActive = activeThreadId ? parseInquiryThreadId(activeThreadId) : null;
  const isVenue = parsedActive?.kind === "venue";
  const rawId = parsedActive?.id ?? "";

  const loadDetail = useCallback(
    async (threadIdToLoad: string, silent = false) => {
      const parsed = parseInquiryThreadId(threadIdToLoad);
      const loadingVenue = parsed.kind === "venue";
      if (!silent) setLoadingDetail(true);
      try {
        const endpoint = loadingVenue
          ? `/api/inquiries/${encodeURIComponent(parsed.id)}`
          : `/api/vendor-inquiries/${encodeURIComponent(parsed.id)}`;
        const res = await fetch(endpoint);
        if (!loadingVenue && res.status === 404 && !silent) {
          const venueResponse = await fetch(`/api/inquiries/${encodeURIComponent(parsed.id)}`);
          if (venueResponse.ok) {
            router.replace(inquiryHref(venueInquiryThreadId(parsed.id)));
            return;
          }
        }
        if (!res.ok) {
          if (!silent) setThreadData(null);
          return;
        }
        const data = await res.json();
        setThreadData(data);

        if (!silent && loadingVenue && data?.conversation?.venueId) {
          const vRes = await fetch(`/api/venues/${encodeURIComponent(data.conversation.venueId)}`);
          if (vRes.ok) {
            const vData = await vRes.json();
            const hList = Array.isArray(vData.halls) ? vData.halls : [];
            const pList = Array.isArray(vData.packages) ? vData.packages : [];
            setVenueCatalog({
              halls: hList,
              packages: pList,
            });
            const prefill = parseVenueBookingPrefill({
              conversation: data.conversation,
              messages: Array.isArray(data.messages) ? data.messages : [],
              halls: hList,
              packages: pList,
              todayKey: todayInAddis(),
            });
            setSlotHallId(prefill.hallId || hList[0]?.id || "");
            setSlotPackageId(prefill.packageId || "");
            if (prefill.date) setSlotDate(prefill.date);
            setSlotStartHour(prefill.startHour);
            setSlotEndHour(prefill.endHour);
            setSlotGuests(prefill.guests || "150");
            setCanAutoStartVenueDeposit(prefill.canAutoStartDeposit);
          }
        }
      } catch {
        if (!silent) setThreadData(null);
      } finally {
        if (!silent) setLoadingDetail(false);
      }
    },
    [router]
  );

  useEffect(() => {
    setReplyContent("");
    setAttachmentUrl(null);
    setModerationBanner(null);
    setFeedback(null);
    setShowSlotPicker(false);
    setVenueCatalog({ halls: [], packages: [] });
    setSlotHallId("");
    setSlotPackageId("");
    setCanAutoStartVenueDeposit(false);
    if (activeThreadId) {
      void loadDetail(activeThreadId, false);
    } else {
      setThreadData(null);
    }
  }, [activeThreadId, loadDetail]);

  const { otherPartyTyping, sendTyping } = useChatSocket({
    enabled: isWeb && Boolean(rawId),
    threadKind: isVenue ? "venue" : "vendor",
    threadId: rawId || undefined,
    onRefresh: () => {
      void loadList(true);
      if (activeThreadId) void loadDetail(activeThreadId, true);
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

  const handleSendMessage = async () => {
    if (!activeThreadId || !rawId || !replyContent.trim()) return;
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
      if (data.moderationWarning) setModerationBanner(data.moderationWarning);
      await loadDetail(activeThreadId, true);
      void loadList(true);
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setSending(false);
    }
  };

  const handleTapFaq = async (faq: { id: string; question: string }) => {
    if (!activeThreadId || !rawId || sending) return;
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
      if (data.moderationWarning) setModerationBanner(data.moderationWarning);
      await loadDetail(activeThreadId, true);
      void loadList(true);
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setSending(false);
    }
  };

  const handleVendorProceedToPayment = async () => {
    if (!rawId) return;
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

  const handleVenueProceedToPayment = async (
    existingBookingId?: string,
    opts?: { openPickerOnError?: boolean }
  ) => {
    if (!rawId || !threadData?.conversation?.venueId) return;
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
        if (Number(slotEndHour) <= Number(slotStartHour)) {
          throw new Error("End hour must be after start hour");
        }
        bodyPayload = {
          partnerType: "venue",
          venueId: threadData.conversation.venueId,
          hallIds: [slotHallId],
          startTime: `${slotDate}T${String(slotStartHour).padStart(2, "0")}:00:00+03:00`,
          endTime: `${slotDate}T${String(slotEndHour).padStart(2, "0")}:00:00+03:00`,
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
      if (!existingBookingId && opts?.openPickerOnError) {
        setShowSlotPicker(true);
      }
      setFeedback({ type: "error", text: err.message });
    } finally {
      setHoldingCheckout(false);
    }
  };

  const handleDispute = async (paymentId: string) => {
    if (!activeThreadId) return;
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
      await loadDetail(activeThreadId, true);
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setDisputingId(null);
    }
  };

  const hasMatchingDetail = Boolean(
    threadData &&
      ((isVenue && threadData.conversation?.id === rawId) ||
        (!isVenue && threadData.inquiry?.id === rawId))
  );

  const rawMessages: any[] =
    hasMatchingDetail && Array.isArray(threadData.messages) ? threadData.messages : [];
  const activeFaqs: Array<{ id: string; question: string; answer: string; isActive?: boolean }> =
    hasMatchingDetail && isWeb && Array.isArray(threadData.faqs)
      ? threadData.faqs.filter((f: any) => f.isActive !== false)
      : [];

  const payments: any[] = hasMatchingDetail
    ? isVenue
      ? Array.isArray(threadData.linkedPayments)
        ? threadData.linkedPayments
        : []
      : Array.isArray(threadData.payments)
        ? threadData.payments
        : []
    : [];

  const pendingPayments = useMemo<MessengerPendingPayment[]>(
    () =>
      payments
        .filter((p) => p.status === "pending_verification")
        .map((p) => ({
          id: p.id,
          amountEtb: p.amountEtb,
          provider: p.provider,
          referenceCode: p.referenceCode,
          agreedTotalEtb: p.agreedTotalEtb ?? null,
          receiptImageUrl: p.receiptImageUrl ?? null,
          isDisputed: Boolean(p.customerDisputedAt),
        })),
    [payments]
  );

  const eventCompleted = Boolean(hasMatchingDetail && isVenue && threadData.eventCompleted);
  const activeBooking =
    hasMatchingDetail && isVenue && !eventCompleted
      ? (Array.isArray(threadData.linkedBookings) ? threadData.linkedBookings : []).find(
          (b: any) => b.status !== "cancelled"
        ) ?? null
      : null;

  const isConfirmed = hasMatchingDetail
    ? isVenue
      ? Boolean(
          activeBooking?.status === "confirmed" &&
            new Date(activeBooking.endTime).getTime() >= Date.now()
        )
      : Boolean(
          threadData.inquiry?.status === "confirmed" &&
            (!threadData.inquiry?.eventDate ||
              threadData.inquiry.eventDate >= new Date().toISOString().slice(0, 10))
        )
    : false;

  const activeTitle = hasMatchingDetail
    ? isVenue
      ? threadData.conversation.venue?.name || threadData.conversation.subject || "Venue Chat"
      : threadData.inquiry.vendorName || "Vendor"
    : null;

  const activeThread = useMemo<MessengerThread | null>(() => {
    if (!activeThreadId) return null;
    const fromList = visibleThreads.find((t) => t.id === activeThreadId);
    if (fromList) return fromList;
    if (hasMatchingDetail && activeTitle) {
      const statusStr = isVenue
        ? eventCompleted
          ? "completed"
          : threadData.conversation.bookingDecision === "declined"
            ? "declined"
            : threadData.conversation.status || "open"
        : threadData.inquiry.status;
      const { tone, label } = toCustomerStatus(statusStr);
      return {
        id: activeThreadId,
        customerName: activeTitle,
        customerPhone: isVenue
          ? threadData.venueContact?.contactPhone || null
          : threadData.inquiry?.vendorPhone || null,
        preview: "",
        statusKey: String(statusStr || "open"),
        statusTone: tone,
        statusLabel: label,
        eventDate: isVenue
          ? threadData.conversation?.eventDate || null
          : threadData.inquiry?.eventDate || null,
      };
    }
    return null;
  }, [activeThreadId, visibleThreads, hasMatchingDetail, activeTitle, isVenue, eventCompleted, threadData]);

  const messages = useMemo<MessengerMessage[]>(() => {
    if (!hasMatchingDetail) return [];
    const customerId = isVenue
      ? threadData.conversation.customerId
      : threadData.inquiry.customerId;
    const otherName = isVenue
      ? threadData.conversation.venue?.name || "Venue"
      : threadData.inquiry.vendorName || "Vendor";
    return rawMessages.map((m) => {
      const isMine = m.senderId === customerId;
      return {
        id: m.id,
        isPartnerSender: isMine,
        senderName: isMine ? "You" : otherName,
        content: m.content,
        createdAt: m.createdAt,
        isAutoReply: Boolean(isWeb && !isMine && m.isAutoReply),
        quotedTotalEtb: m.quotedTotalEtb ?? null,
        quotedDepositEtb: m.quotedDepositEtb ?? null,
        attachmentUrl: m.attachmentUrl ?? null,
        moderationFlagged: Boolean(m.moderationFlagged),
      };
    });
  }, [hasMatchingDetail, isVenue, threadData, rawMessages, isWeb]);

  const requestStage =
    hasMatchingDetail && isVenue
      ? venueRequestStage(
          threadData.conversation.bookingDecision,
          activeBooking,
          rawMessages.some((m) => Number(m.quotedTotalEtb) > 0)
        )
      : null;

  const latestQuote = useMemo<{
    totalEtb: number;
    depositEtb: number | null;
    messageId: string | null;
  } | null>(() => {
    if (!hasMatchingDetail) return null;
    const customerId = isVenue
      ? threadData.conversation?.customerId
      : threadData.inquiry?.customerId;
    for (let i = rawMessages.length - 1; i >= 0; i -= 1) {
      const m = rawMessages[i];
      if (m.senderId !== customerId && Number(m.quotedTotalEtb) > 0) {
        return {
          totalEtb: Number(m.quotedTotalEtb),
          depositEtb: Number(m.quotedDepositEtb || 0) > 0 ? Number(m.quotedDepositEtb) : null,
          messageId: m.id ?? null,
        };
      }
    }
    if (!isVenue && Number(threadData.inquiry?.quotedTotalEtb || 0) > 0) {
      return {
        totalEtb: Number(threadData.inquiry.quotedTotalEtb),
        depositEtb:
          Number(threadData.inquiry.quotedDepositEtb || 0) > 0
            ? Number(threadData.inquiry.quotedDepositEtb)
            : null,
        messageId: null,
      };
    }
    return null;
  }, [hasMatchingDetail, isVenue, threadData, rawMessages]);

  const handleSendDepositFromQuote = async () => {
    if (!hasMatchingDetail) return;
    if (!isVenue) {
      await handleVendorProceedToPayment();
      return;
    }
    if (activeBooking) {
      await handleVenueProceedToPayment(activeBooking.id);
      return;
    }
    if (canAutoStartVenueDeposit && slotHallId && slotDate) {
      await handleVenueProceedToPayment(undefined, { openPickerOnError: true });
      return;
    }
    setShowSlotPicker(true);
  };

  const hasExplicitVenueQuote = Boolean(
    hasMatchingDetail &&
      isVenue &&
      rawMessages.some((message) => Number(message.quotedTotalEtb) > 0)
  );
  const hasExplicitVendorAgreement = Boolean(
    hasMatchingDetail &&
      !isVenue &&
      threadData.inquiry?.status !== "declined" &&
      (Number(threadData.inquiry?.agreedTotalEtb || 0) > 0 ||
        Number(threadData.inquiry?.quotedTotalEtb || 0) > 0 ||
        rawMessages.some((message) => Number(message.quotedTotalEtb) > 0))
  );
  const canProceedToPayment = Boolean(
    hasMatchingDetail &&
      (isVenue ? activeBooking || hasExplicitVenueQuote : hasExplicitVendorAgreement)
  );

  return {
    locale,
    isWeb,
    loadingList,
    loadingDetail,
    filters,
    filter,
    setFilter,
    searchQuery,
    setSearchQuery,
    visibleThreads,
    activeThreadId,
    setSelectedThreadId,
    activeThread,
    activeTitle,
    isVenue,
    hasMatchingDetail,
    threadData,
    messages,
    activeFaqs,
    pendingPayments,
    eventCompleted,
    activeBooking,
    isConfirmed,
    requestStage,
    canProceedToPayment,
    latestQuote,
    canAutoStartVenueDeposit,
    venueCatalog,
    showSlotPicker,
    setShowSlotPicker,
    slotHallId,
    setSlotHallId,
    slotPackageId,
    setSlotPackageId,
    slotDate,
    setSlotDate,
    slotStartHour,
    setSlotStartHour,
    slotEndHour,
    setSlotEndHour,
    slotGuests,
    setSlotGuests,
    replyContent,
    setReplyContent,
    attachmentUrl,
    setAttachmentUrl,
    uploadingAttachment,
    sending,
    holdingCheckout,
    disputingId,
    moderationBanner,
    feedback,
    otherPartyTyping,
    sendTyping,
    handleUploadAttachment,
    handleSendMessage,
    handleTapFaq,
    handleVendorProceedToPayment,
    handleVenueProceedToPayment,
    handleSendDepositFromQuote,
    handleDispute,
  };
}
