"use client";

import React, { useState } from "react";
import { Link, useRouter } from "@/lib/nav";
import { MessageSquare } from "lucide-react";
import { ChatFaqChips, openPartnerFaqChat } from "@/components/ChatFaqChips";
import type { ListingFaqItem } from "./listing-helpers";

interface ListingInquirySectionProps {
  id: string;
  venueId: string;
  heading: string;
  subtitle: string;
  defaultSubject: string;
  subjectPlaceholder: string;
  messagePlaceholder: string;
  guestPlaceholder: string;
  redirectPath: string;
  faqs: ListingFaqItem[];
  selectedDate: string;
  bookingGuests: string;
  isWeb: boolean;
  sessionStatus: string;
}

export function ListingInquirySection({
  id,
  venueId,
  heading,
  subtitle,
  defaultSubject,
  subjectPlaceholder,
  messagePlaceholder,
  guestPlaceholder,
  redirectPath,
  faqs,
  selectedDate,
  bookingGuests,
  isWeb,
  sessionStatus,
}: ListingInquirySectionProps) {
  const router = useRouter();
  const [faqSendingId, setFaqSendingId] = useState<string | null>(null);
  const [inquirySubject, setInquirySubject] = useState("");
  const [inquiryBody, setInquiryBody] = useState("");
  const [inquiryEventDate, setInquiryEventDate] = useState("");
  const [inquiryStartTime, setInquiryStartTime] = useState("");
  const [inquiryEndTime, setInquiryEndTime] = useState("");
  const [inquiryGuestCount, setInquiryGuestCount] = useState("");
  const [inquirySending, setInquirySending] = useState(false);
  const [inquiryFeedback, setInquiryFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const guestNum = Number(bookingGuests) || 0;

  async function handleFaqTap(faq: { id: string; question: string }) {
    if (faqSendingId) return;
    if (sessionStatus !== "authenticated") {
      router.push(`/login?redirect=${redirectPath}`);
      return;
    }

    setFaqSendingId(faq.id);
    setInquiryFeedback(null);
    try {
      const targetHref = await openPartnerFaqChat({
        partnerType: "venue",
        partnerId: venueId,
        faq,
      });
      router.push(targetHref);
    } catch (err) {
      setInquiryFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Unable to send question",
      });
    } finally {
      setFaqSendingId(null);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!inquiryBody.trim()) return;
    setInquirySending(true);
    setInquiryFeedback(null);
    try {
      const res = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venueId,
          subject: inquirySubject.trim() || defaultSubject,
          initialMessage: inquiryBody.trim(),
          eventDate: inquiryEventDate || selectedDate || null,
          eventStartTime: inquiryStartTime || null,
          eventEndTime: inquiryEndTime || null,
          guestCount: inquiryGuestCount ? Number(inquiryGuestCount) : guestNum || 0,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to send inquiry");
      setInquirySubject("");
      setInquiryBody("");
      setInquiryEventDate("");
      setInquiryStartTime("");
      setInquiryEndTime("");
      setInquiryGuestCount("");
      setInquiryFeedback({
        type: "success",
        text: "Message sent! View replies in My Inquiries.",
      });
    } catch (err) {
      setInquiryFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Unable to send inquiry",
      });
    } finally {
      setInquirySending(false);
    }
  }

  return (
    <section id={id} className="vd-section">
      <div>
        <h2>{heading}</h2>
        <p className="vd-section-sub">{subtitle}</p>
      </div>

      {isWeb && faqs.length > 0 && (
        <ChatFaqChips
          faqs={faqs}
          label="Quick answers — tap for an instant reply in chat"
          disabled={Boolean(faqSendingId)}
          loadingId={faqSendingId}
          onSelect={handleFaqTap}
        />
      )}

      {sessionStatus !== "authenticated" ? (
        <div>
          <Link className="btn btn-secondary" href={`/login?redirect=${redirectPath}`}>
            <MessageSquare size={15} aria-hidden="true" />
            Sign in to message venue
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} style={{ display: "grid", gap: "10px", maxWidth: "620px" }}>
          {inquiryFeedback && (
            <div className={inquiryFeedback.type === "error" ? "conflict-alert" : "success-message"}>
              {inquiryFeedback.text}{" "}
              {inquiryFeedback.type === "success" && (
                <Link className="text-link" href="/my-inquiries">
                  Go to My Inquiries
                </Link>
              )}
            </div>
          )}
          <input
            className="field"
            value={inquirySubject}
            onChange={(e) => setInquirySubject(e.target.value)}
            placeholder={subjectPlaceholder}
          />
          <div className="form-grid-2col">
            <div>
              <label className="label" htmlFor={`${id}-event-date`}>Event date</label>
              <input
                id={`${id}-event-date`}
                type="date"
                className="field"
                value={inquiryEventDate || selectedDate}
                onChange={(e) => setInquiryEventDate(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor={`${id}-guests`}>Guests</label>
              <input
                id={`${id}-guests`}
                type="number"
                min="1"
                className="field"
                value={inquiryGuestCount || bookingGuests}
                onChange={(e) => setInquiryGuestCount(e.target.value)}
                placeholder={guestPlaceholder}
              />
            </div>
            <div>
              <label className="label" htmlFor={`${id}-start-time`}>Start time</label>
              <input
                id={`${id}-start-time`}
                type="time"
                className="field"
                value={inquiryStartTime}
                onChange={(e) => setInquiryStartTime(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor={`${id}-end-time`}>End time</label>
              <input
                id={`${id}-end-time`}
                type="time"
                className="field"
                value={inquiryEndTime}
                onChange={(e) => setInquiryEndTime(e.target.value)}
              />
            </div>
          </div>
          <textarea
            className="field textarea"
            value={inquiryBody}
            onChange={(e) => setInquiryBody(e.target.value)}
            placeholder={messagePlaceholder}
            required
          />
          <button
            type="submit"
            className="btn btn-secondary"
            style={{ width: "fit-content" }}
            disabled={inquirySending || !inquiryBody.trim()}
          >
            {inquirySending ? "Sending…" : "Send Message"}
          </button>
        </form>
      )}
    </section>
  );
}
