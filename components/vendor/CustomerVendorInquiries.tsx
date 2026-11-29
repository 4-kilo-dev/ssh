"use client";

import React, { useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import { ArrowLeft, CalendarDays, Mail, Phone, Send } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { ListState } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { Heading, localCategory } from "./shared";

interface VendorInquiryRow {
  id: string;
  vendorId: string;
  vendorName: string;
  vendorCategory: string;
  vendorArea: string | null;
  vendorPhone: string | null;
  vendorEmail: string | null;
  eventDate: string | null;
  detail: string;
  status: "new" | "responded" | "confirmed" | "declined";
  response: string | null;
  createdAt: string;
}

interface VenueConversationRow {
  id: string;
  venueId: string;
  subject: string | null;
  updatedAt: string;
  venue?: { id: string; name: string; area: string; type: string } | null;
  lastMessage?: { content: string; createdAt: string } | null;
  unreadCount?: number;
}

function toDisplayStatus(status: string): "New" | "Responded" | "Confirmed" | "Declined" {
  switch (status) {
    case "responded":
      return "Responded";
    case "confirmed":
      return "Confirmed";
    case "declined":
      return "Declined";
    default:
      return "New";
  }
}

export function CustomerInquiries() {
  const { locale } = useDemo();
  const [loading, setLoading] = useState(true);
  const [vendorInquiries, setVendorInquiries] = useState<VendorInquiryRow[]>([]);
  const [venueConversations, setVenueConversations] = useState<VenueConversationRow[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([fetch("/api/vendor-inquiries?scope=customer"), fetch("/api/inquiries")])
      .then(async ([vRes, convRes]) => {
        if (cancelled) return;
        const vData = vRes.ok ? await vRes.json() : { inquiries: [] };
        const convData = convRes.ok ? await convRes.json() : [];
        setVendorInquiries(Array.isArray(vData.inquiries) ? vData.inquiries : []);
        setVenueConversations(Array.isArray(convData) ? convData : []);
      })
      .catch(() => {
        if (!cancelled) setErrorMsg("Unable to load inquiries right now.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const combined = [
    ...vendorInquiries.map((inq) => ({
      kind: "vendor" as const,
      id: inq.id,
      href: `/my-inquiries/${inq.id}`,
      eyebrow: localCategory(inq.vendorCategory, locale) || t("vendor", locale),
      title: inq.vendorName,
      detail: inq.detail,
      dateText: inq.eventDate ? formatDate(inq.eventDate, locale) : formatDate(inq.createdAt.slice(0, 10), locale),
      status: toDisplayStatus(inq.status),
      sortAt: inq.createdAt,
    })),
    ...venueConversations.map((conv) => ({
      kind: "venue" as const,
      id: conv.id,
      href: `/my-inquiries/venue-${conv.id}`,
      eyebrow: t("venue", locale),
      title: conv.venue?.name || conv.subject || "Venue Inquiry",
      detail: conv.lastMessage?.content || conv.subject || "Venue message thread",
      dateText: formatDate((conv.updatedAt || "").slice(0, 10) || new Date().toISOString().slice(0, 10), locale),
      status: conv.unreadCount && conv.unreadCount > 0 ? ("Responded" as const) : ("New" as const),
      sortAt: conv.updatedAt,
    })),
  ].sort((a, b) => (b.sortAt || "").localeCompare(a.sortAt || ""));

  const filtered = combined.filter((item) =>
    `${item.title} ${item.detail} ${item.status} ${item.eyebrow}`.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="page-stack">
      <Heading title={t("myInquiries", locale)} description={t("inquiryListHelp", locale)} />
      {errorMsg && <div className="conflict-alert">{errorMsg}</div>}
      <label className="label" htmlFor="my-inquiry-search">
        {t("search", locale)}
      </label>
      <input
        id="my-inquiry-search"
        className="field"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("searchInquiriesPlaceholder", locale)}
      />
      <ListState
        locale={locale}
        items={filtered.length}
        loading={loading}
        noResults={Boolean(query)}
        emptyKey="noInquiries"
      >
        <div className="stacked-list">
          {filtered.map((item) => (
            <article className="card inquiry-row" key={`${item.kind}-${item.id}`}>
              <div>
                <p className="eyebrow">{item.eyebrow}</p>
                <h2>{item.title}</h2>
                <p className="muted line-clamp-2">{item.detail}</p>
                <p className="small-note">
                  <CalendarDays size={14} aria-hidden="true" />
                  {item.dateText}
                </p>
              </div>
              <div className="inquiry-row-side">
                <StatusBadge status={item.status} locale={locale} />
                <Link className="btn btn-secondary" href={item.href}>
                  {t("viewDetails", locale)}
                </Link>
              </div>
            </article>
          ))}
        </div>
      </ListState>
    </div>
  );
}

export function CustomerInquiryDetail({ inquiryId }: { inquiryId: string }) {
  const { locale } = useDemo();
  const isVenueThread = inquiryId.startsWith("venue-");
  const cleanId = isVenueThread ? inquiryId.slice("venue-".length) : inquiryId;

  const [loading, setLoading] = useState(true);
  const [vendorInquiry, setVendorInquiry] = useState<VendorInquiryRow | null>(null);
  const [venueConv, setVenueConv] = useState<any>(null);
  const [venueMessages, setVenueMessages] = useState<any[]>([]);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const loadDetail = async () => {
    setLoading(true);
    try {
      if (isVenueThread) {
        const res = await fetch(`/api/inquiries/${encodeURIComponent(cleanId)}`);
        if (res.ok) {
          const data = await res.json();
          setVenueConv(data.conversation || null);
          setVenueMessages(Array.isArray(data.messages) ? data.messages : []);
        }
      } else {
        const res = await fetch(`/api/vendor-inquiries/${encodeURIComponent(cleanId)}`);
        if (res.ok) {
          const data = await res.json();
          setVendorInquiry(data.inquiry || null);
        } else {
          // Fallback: if someone navigated directly with a venue conversation UUID
          const convRes = await fetch(`/api/inquiries/${encodeURIComponent(cleanId)}`);
          if (convRes.ok) {
            const data = await convRes.json();
            setVenueConv(data.conversation || null);
            setVenueMessages(Array.isArray(data.messages) ? data.messages : []);
          }
        }
      }
    } catch {
      // Handled by not-found view
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inquiryId]);

  const sendVenueReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || !venueConv) return;
    setSendingReply(true);
    setReplyError(null);
    try {
      const res = await fetch(`/api/inquiries/${encodeURIComponent(venueConv.id)}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: replyText.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to send reply");
      setReplyText("");
      await loadDetail();
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : "Unable to send reply");
    } finally {
      setSendingReply(false);
    }
  };

  if (loading) {
    return (
      <section className="card" style={{ padding: "32px", textAlign: "center" }}>
        <p className="muted">Loading inquiry...</p>
      </section>
    );
  }

  if (venueConv) {
    return (
      <div className="page-stack">
        <div className="breadcrumbs">
          <Link href="/my-inquiries">{t("myInquiries", locale)}</Link>
          <span aria-hidden="true">/</span>
          <span>{venueConv.venue?.name || venueConv.subject || "Venue Inquiry"}</span>
        </div>
        <section className="card inquiry-detail-card">
          <div className="card-title-row">
            <div>
              <p className="eyebrow">{t("venue", locale)}</p>
              <h1>{venueConv.venue?.name || venueConv.subject || "Venue Inquiry"}</h1>
              {venueConv.subject && <p className="muted">{venueConv.subject}</p>}
            </div>
          </div>

          <div style={{ display: "grid", gap: "10px", margin: "16px 0" }}>
            {venueMessages.map((msg) => {
              const isMine = msg.senderId === venueConv.customerId;
              return (
                <div
                  key={msg.id}
                  style={{
                    padding: "12px 14px",
                    borderRadius: "8px",
                    border: "1px solid var(--line)",
                    background: isMine ? "rgba(13, 148, 136, 0.06)" : "var(--paper)",
                  }}
                >
                  <div style={{ fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>
                    {isMine ? "You" : venueConv.venue?.name || "Venue Team"}{" "}
                    <span className="muted" style={{ fontWeight: 400 }}>
                      · {new Date(msg.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p style={{ margin: 0 }}>{msg.content}</p>
                </div>
              );
            })}
          </div>

          {replyError && <div className="conflict-alert">{replyError}</div>}

          <form onSubmit={sendVenueReply} style={{ display: "grid", gap: "10px", marginTop: "12px" }}>
            <label className="label" htmlFor="venue-thread-reply">
              Reply to venue
            </label>
            <textarea
              id="venue-thread-reply"
              className="field textarea"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Write a follow-up question..."
            />
            <div className="form-actions">
              <Link className="btn btn-secondary" href="/my-inquiries">
                <ArrowLeft size={15} aria-hidden="true" />
                {t("back", locale)}
              </Link>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={sendingReply || !replyText.trim()}
              >
                <Send size={15} aria-hidden="true" />
                {sendingReply ? "Sending..." : "Send Reply"}
              </button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  if (!vendorInquiry) {
    return (
      <section className="card">
        <h1>{t("inquiryNotFound", locale)}</h1>
        <Link className="btn btn-secondary" href="/my-inquiries">
          {t("myInquiries", locale)}
        </Link>
      </section>
    );
  }

  return (
    <div className="page-stack">
      <div className="breadcrumbs">
        <Link href="/my-inquiries">{t("myInquiries", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{vendorInquiry.vendorName}</span>
      </div>
      <section className="card inquiry-detail-card">
        <div className="card-title-row">
          <div>
            <p className="eyebrow">
              {t("inquiryDetail", locale)} · {localCategory(vendorInquiry.vendorCategory, locale)}
            </p>
            <h1>{vendorInquiry.vendorName}</h1>
          </div>
          <StatusBadge status={toDisplayStatus(vendorInquiry.status)} locale={locale} />
        </div>
        <p>{vendorInquiry.detail}</p>
        {vendorInquiry.eventDate && (
          <p>
            <CalendarDays size={15} aria-hidden="true" />
            {t("eventDateLabel", locale)} · {formatDate(vendorInquiry.eventDate, locale)}
          </p>
        )}
        <section className="response-box">
          <h2>{t("vendorResponse", locale)}</h2>
          {vendorInquiry.response ? (
            <p>{vendorInquiry.response}</p>
          ) : (
            <p className="muted">{t("noResponseYet", locale)}</p>
          )}
        </section>
        {(vendorInquiry.vendorPhone || vendorInquiry.vendorEmail) && (
          <section className="response-box">
            <h2>{t("contactInfo", locale)}</h2>
            {vendorInquiry.vendorPhone && (
              <p style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <Phone size={14} aria-hidden="true" /> {vendorInquiry.vendorPhone}
              </p>
            )}
            {vendorInquiry.vendorEmail && (
              <p style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <Mail size={14} aria-hidden="true" /> {vendorInquiry.vendorEmail}
              </p>
            )}
          </section>
        )}
        <Link className="btn btn-secondary" href="/my-inquiries">
          <ArrowLeft size={15} aria-hidden="true" />
          {t("back", locale)}
        </Link>
      </section>
    </div>
  );
}
