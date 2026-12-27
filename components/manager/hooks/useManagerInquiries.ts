"use client";

import React, { useEffect, useRef, useState } from "react";
import { useChatSocket } from "@/lib/useChatSocket";
import type { InquiryItem, InquiryMessageItem, ManagerSectionKey } from "../types";
import type { ManagerStatusMessage } from "../useManagerWorkspace";

interface UseManagerInquiriesParams {
  venueId: string | null;
  activeSection: ManagerSectionKey;
  monthCursor: string;
  setStatusMessage: React.Dispatch<React.SetStateAction<ManagerStatusMessage>>;
  loadKpis: (venueId: string) => Promise<void>;
  loadBookings: (targetVenueId?: string) => Promise<void>;
  loadMonthAvailability: (month: string, targetVenueId?: string) => Promise<void>;
}

export function useManagerInquiries({
  venueId,
  activeSection,
  monthCursor,
  setStatusMessage,
  loadKpis,
  loadBookings,
  loadMonthAvailability,
}: UseManagerInquiriesParams) {
  const [inquiries, setInquiries] = useState<InquiryItem[]>([]);
  const [selectedInquiry, setSelectedInquiry] = useState<InquiryItem | null>(null);
  const [inquiryMessages, setInquiryMessages] = useState<InquiryMessageItem[]>([]);
  const [loadingInquiryMessages, setLoadingInquiryMessages] = useState(false);
  const activeInquiryIdRef = useRef<string | null>(null);
  const inquiryFetchAbortRef = useRef<AbortController | null>(null);
  const inquiryThreadCacheRef = useRef<
    Map<
      string,
      {
        messages: InquiryMessageItem[];
        linkedPayments: any[];
        hasConfirmed: boolean;
      }
    >
  >(new Map());
  const [inquiryLinkedPayments, setInquiryLinkedPayments] = useState<any[]>([]);
  const [inquiryHasConfirmed, setInquiryHasConfirmed] = useState(false);
  const [inquiryAttachmentUrl, setInquiryAttachmentUrl] = useState<string | null>(null);
  const [uploadingInquiryAttachment, setUploadingInquiryAttachment] = useState(false);
  const [inquiryQuotedTotal, setInquiryQuotedTotal] = useState("");
  const [inquiryQuotedDeposit, setInquiryQuotedDeposit] = useState("");
  const [inquiryModerationBanner, setInquiryModerationBanner] = useState<string | null>(null);
  const [inquiryBusyPaymentId, setInquiryBusyPaymentId] = useState<string | null>(null);
  const [replyContent, setReplyContent] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [decidingInquiry, setDecidingInquiry] = useState(false);
  const inquiryAvailCacheRef = useRef<
    Map<
      string,
      {
        status: "open" | "partial" | "booked" | "unknown";
        freeHallsCount: number;
        totalHallsCount: number;
      }
    >
  >(new Map());
  const [selectedInquiryAvailability, setSelectedInquiryAvailability] = useState<{
    status: "open" | "partial" | "booked" | "unknown";
    freeHallsCount: number;
    totalHallsCount: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      inquiryFetchAbortRef.current?.abort();
    };
  }, []);

  const loadInquiryMessages = async (convId: string, silent = false) => {
    activeInquiryIdRef.current = convId;
    inquiryFetchAbortRef.current?.abort();
    const controller = new AbortController();
    inquiryFetchAbortRef.current = controller;
    if (!silent && !inquiryThreadCacheRef.current.has(convId)) {
      setLoadingInquiryMessages(true);
    }
    try {
      const res = await fetch(`/api/inquiries/${convId}`, { signal: controller.signal });
      if (res.ok) {
        const data = await res.json();
        if (controller.signal.aborted || activeInquiryIdRef.current !== convId) return;
        const messages = data.messages || [];
        const linkedPayments = Array.isArray(data.linkedPayments) ? data.linkedPayments : [];
        const confirmed = Array.isArray(data.linkedBookings)
          ? data.linkedBookings.some(
              (b: any) =>
                b.status === "confirmed" &&
                (!b.endTime || new Date(b.endTime).getTime() >= Date.now())
            )
          : false;
        inquiryThreadCacheRef.current.set(convId, {
          messages,
          linkedPayments,
          hasConfirmed: confirmed,
        });
        setInquiryMessages(messages);
        setInquiryLinkedPayments(linkedPayments);
        setInquiryHasConfirmed(confirmed);
      }
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return;
      console.error(err);
    } finally {
      if (!controller.signal.aborted && activeInquiryIdRef.current === convId) {
        setLoadingInquiryMessages(false);
      }
    }
  };

  const loadInquiries = async (targetVenueId?: string) => {
    try {
      const vid = typeof targetVenueId === "string" ? targetVenueId : venueId;
      const url = vid ? `/api/inquiries?venueId=${encodeURIComponent(vid)}` : "/api/inquiries";
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setInquiries(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    const rawDate = selectedInquiry?.eventDate;
    if (!venueId || !rawDate) {
      setSelectedInquiryAvailability(null);
      return;
    }
    const dateKey = rawDate.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      setSelectedInquiryAvailability(null);
      return;
    }
    const cacheKey = `${venueId}:${dateKey}`;
    const cached = inquiryAvailCacheRef.current.get(cacheKey);
    if (cached) {
      setSelectedInquiryAvailability(cached);
      return;
    }
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch(
          `/api/venues/${encodeURIComponent(venueId)}/availability?from=${dateKey}&to=${dateKey}`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (controller.signal.aborted) return;
        const day = Array.isArray(data.days) ? data.days[0] : null;
        const dayHalls = Array.isArray(day?.halls) ? day.halls : [];
        const totalHallsCount = dayHalls.length;
        const freeHallsCount = dayHalls.filter(
          (h: any) => h.free?.morning || h.free?.evening || h.free?.fullDay
        ).length;
        const status: "open" | "partial" | "booked" | "unknown" =
          totalHallsCount === 0
            ? "unknown"
            : freeHallsCount === totalHallsCount
              ? "open"
              : freeHallsCount > 0
                ? "partial"
                : "booked";
        const result = { status, freeHallsCount, totalHallsCount };
        inquiryAvailCacheRef.current.set(cacheKey, result);
        setSelectedInquiryAvailability(result);
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        setSelectedInquiryAvailability(null);
      }
    })();
    return () => controller.abort();
  }, [venueId, selectedInquiry?.eventDate]);

  const handleSelectInquiry = (inq: InquiryItem) => {
    activeInquiryIdRef.current = inq.id;
    setSelectedInquiry(inq);
    const cached = inquiryThreadCacheRef.current.get(inq.id);
    if (cached) {
      setInquiryMessages(cached.messages);
      setInquiryLinkedPayments(cached.linkedPayments);
      setInquiryHasConfirmed(cached.hasConfirmed);
      setLoadingInquiryMessages(false);
      void loadInquiryMessages(inq.id, true);
    } else {
      setInquiryMessages([]);
      setInquiryLinkedPayments([]);
      setInquiryHasConfirmed(false);
      setLoadingInquiryMessages(true);
      void loadInquiryMessages(inq.id, false);
    }
  };

  const handleUploadInquiryAttachment = async (file: File) => {
    setUploadingInquiryAttachment(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/uploads/receipt", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setInquiryAttachmentUrl(data.url);
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Attachment upload failed" });
    } finally {
      setUploadingInquiryAttachment(false);
    }
  };

  const handleVerifyInquiryPayment = async (paymentId: string, action: "approve" | "reject") => {
    setInquiryBusyPaymentId(paymentId);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/payments/${paymentId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          rejectionReason:
            action === "reject" ? "Transfer not confirmed in venue account" : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to verify payment");
      setStatusMessage({
        type: "success",
        text:
          action === "approve"
            ? "Payment confirmed. Booking is held and credit deducted."
            : "Customer payment rejected.",
      });
      const tasks: Promise<unknown>[] = [loadBookings(venueId || undefined)];
      if (selectedInquiry) tasks.push(loadInquiryMessages(selectedInquiry.id));
      if (venueId) tasks.push(loadKpis(venueId));
      await Promise.all(tasks);
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Failed to verify payment" });
    } finally {
      setInquiryBusyPaymentId(null);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInquiry || !replyContent.trim()) return;
    setSendingReply(true);
    setStatusMessage(null);
    setInquiryModerationBanner(null);
    try {
      const res = await fetch(`/api/inquiries/${selectedInquiry.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: replyContent,
          attachmentUrl: inquiryAttachmentUrl,
          quotedTotalEtb: inquiryQuotedTotal ? Number(inquiryQuotedTotal) : null,
          quotedDepositEtb: inquiryQuotedDeposit ? Number(inquiryQuotedDeposit) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send message");
      setReplyContent("");
      setInquiryAttachmentUrl(null);
      setInquiryQuotedTotal("");
      setInquiryQuotedDeposit("");
      sendTyping(false);
      if (data.moderationWarning) {
        setInquiryModerationBanner(data.moderationWarning);
      }
      await Promise.all([loadInquiryMessages(selectedInquiry.id), loadInquiries(venueId || undefined)]);
      setStatusMessage({ type: "success", text: "Reply sent to customer." });
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Error sending reply" });
    } finally {
      setSendingReply(false);
    }
  };

  const handleDecideInquiry = async (
    decision: "accepted" | "declined",
    dateAlreadyBooked = false
  ) => {
    if (!selectedInquiry) return;
    setDecidingInquiry(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/inquiries/${selectedInquiry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, dateAlreadyBooked }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update inquiry");
      setSelectedInquiry((current) => (current ? { ...current, ...data } : current));
      const tasks: Promise<unknown>[] = [
        loadInquiries(venueId || undefined),
        loadInquiryMessages(selectedInquiry.id),
      ];
      if (venueId) tasks.push(loadKpis(venueId));
      if (decision === "declined" && dateAlreadyBooked) {
        tasks.push(loadMonthAvailability(monthCursor));
      }
      await Promise.all(tasks);
      setStatusMessage({
        type: "success",
        text:
          decision === "accepted"
            ? "Booking request accepted. The chat can continue."
            : dateAlreadyBooked
              ? "Request declined and the entire date was locked."
              : "Booking request declined.",
      });
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Failed to update inquiry" });
    } finally {
      setDecidingInquiry(false);
    }
  };

  const { otherPartyTyping, sendTyping } = useChatSocket({
    enabled: Boolean(venueId) && activeSection === "inquiries",
    threadKind: selectedInquiry ? "venue" : undefined,
    threadId: selectedInquiry?.id ?? null,
    onRefresh: () => {
      if (venueId) void loadInquiries(venueId);
      if (selectedInquiry?.id) void loadInquiryMessages(selectedInquiry.id);
    },
  });

  const resetInquiriesState = () => {
    inquiryThreadCacheRef.current.clear();
    inquiryAvailCacheRef.current.clear();
    setSelectedInquiryAvailability(null);
    setInquiries([]);
    setSelectedInquiry(null);
    setInquiryMessages([]);
  };

  return {
    inquiries,
    selectedInquiry,
    inquiryMessages,
    loadingInquiryMessages,
    inquiryLinkedPayments,
    inquiryHasConfirmed,
    inquiryAttachmentUrl,
    uploadingInquiryAttachment,
    inquiryQuotedTotal,
    setInquiryQuotedTotal,
    inquiryQuotedDeposit,
    setInquiryQuotedDeposit,
    inquiryModerationBanner,
    inquiryBusyPaymentId,
    replyContent,
    setReplyContent,
    sendingReply,
    decidingInquiry,
    selectedInquiryAvailability,
    otherPartyTyping,
    sendTyping,
    loadInquiries,
    loadInquiryMessages,
    handleSelectInquiry,
    handleUploadInquiryAttachment,
    handleVerifyInquiryPayment,
    handleSendReply,
    handleDecideInquiry,
    resetInquiriesState,
  };
}
