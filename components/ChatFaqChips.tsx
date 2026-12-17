"use client";

import React from "react";
import { Sparkles } from "lucide-react";

export interface PublicFaqItem {
  id: string;
  question: string;
  answer: string;
  isActive?: boolean;
}

export function AutoReplyBadge() {
  return (
    <span
      style={{
        fontSize: "10px",
        fontWeight: 600,
        padding: "1px 6px",
        borderRadius: "999px",
        background: "var(--surface)",
        border: "1px solid var(--line)",
        color: "var(--ink)",
      }}
    >
      Auto-reply
    </span>
  );
}

export function ChatFaqChips({
  faqs,
  label,
  disabled = false,
  loadingId = null,
  onSelect,
}: {
  faqs: Array<{ id: string; question: string }>;
  label: string;
  disabled?: boolean;
  loadingId?: string | null;
  onSelect: (faq: { id: string; question: string }) => void;
}) {
  if (faqs.length === 0) return null;

  return (
    <div style={{ display: "grid", gap: "8px" }}>
      <span
        style={{
          fontSize: "12px",
          fontWeight: 700,
          color: "var(--muted)",
          display: "inline-flex",
          alignItems: "center",
          gap: "5px",
        }}
      >
        <Sparkles size={13} style={{ color: "var(--teal)" }} aria-hidden="true" />
        {label}
      </span>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
        {faqs.map((faq) => (
          <button
            key={faq.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(faq)}
            style={{
              padding: "7px 12px",
              borderRadius: "999px",
              border: "1px solid var(--teal)",
              background: "var(--teal-soft)",
              color: "var(--ink)",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
              textAlign: "left",
            }}
          >
            {loadingId === faq.id ? "Opening chat..." : faq.question}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Sends a tapped FAQ question into an existing conversation with the partner
 * (if one exists) or starts a new inquiry thread, then returns the chat route.
 */
export async function openPartnerFaqChat(input: {
  partnerType: "venue" | "vendor";
  partnerId: string;
  faq: { id: string; question: string };
  eventDate?: string | null;
}): Promise<string> {
  const { partnerType, partnerId, faq, eventDate } = input;

  if (partnerType === "venue") {
    const existingRes = await fetch(
      `/api/inquiries?venueId=${encodeURIComponent(partnerId)}`
    );
    const existingList = existingRes.ok
      ? await existingRes.json().catch(() => [])
      : [];
    const activeThread = Array.isArray(existingList)
      ? existingList.find(
          (c: any) => c?.id && c?.bookingDecision !== "declined" && !c?.eventCompleted
        )
      : null;
    const existingThreadId = activeThread?.id ? String(activeThread.id) : null;

    if (existingThreadId) {
      const msgRes = await fetch(
        `/api/inquiries/${encodeURIComponent(existingThreadId)}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: faq.question,
            faqId: faq.id,
          }),
        }
      );
      const msgData = await msgRes.json().catch(() => ({}));
      if (!msgRes.ok) {
        throw new Error(msgData.error || "Unable to send question");
      }
      return `/my-inquiries/venue-${existingThreadId}`;
    }

    const createRes = await fetch("/api/inquiries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        venueId: partnerId,
        subject: faq.question,
        initialMessage: faq.question,
        faqId: faq.id,
      }),
    });
    const created = await createRes.json().catch(() => ({}));
    if (!createRes.ok || !created.id) {
      throw new Error(created.error || "Unable to start chat");
    }
    return `/my-inquiries/venue-${created.id}`;
  }

  const existingRes = await fetch(
    `/api/vendor-inquiries?scope=customer&vendorId=${encodeURIComponent(partnerId)}`
  );
  const existingData = existingRes.ok
    ? await existingRes.json().catch(() => ({ inquiries: [] }))
    : { inquiries: [] };
  const existingId = Array.isArray(existingData.inquiries)
    ? existingData.inquiries[0]?.id
    : null;

  if (existingId) {
    const msgRes = await fetch(
      `/api/vendor-inquiries/${encodeURIComponent(existingId)}/messages`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: faq.question,
          faqId: faq.id,
        }),
      }
    );
    const msgData = await msgRes.json().catch(() => ({}));
    if (!msgRes.ok) {
      throw new Error(msgData.error || "Unable to send question");
    }
    return `/my-inquiries/${existingId}`;
  }

  const createRes = await fetch("/api/vendor-inquiries", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      vendorId: partnerId,
      ...(eventDate ? { eventDate } : {}),
      detail: faq.question,
      faqId: faq.id,
    }),
  });
  const created = await createRes.json().catch(() => ({}));
  if (!createRes.ok || !created.inquiry?.id) {
    throw new Error(created.error || "Unable to start chat");
  }
  return `/my-inquiries/${created.inquiry.id}`;
}
