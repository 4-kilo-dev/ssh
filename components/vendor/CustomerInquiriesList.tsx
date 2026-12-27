"use client";

import React, { useEffect, useState } from "react";
import { Link, useNavBase } from "@/lib/nav";
import { MessageSquare } from "lucide-react";
import { useChatSocket } from "@/lib/useChatSocket";
import { useDemo } from "@/lib/store";
import { formatETB } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { Heading, localCategory } from "./shared";
import { inquiryHref, venueInquiryThreadId } from "@/lib/inquiry-links";

interface CombinedThreadSummary {
  threadId: string;
  kind: "venue" | "vendor";
  title: string;
  subtitle: string;
  status: string;
  agreedTotalEtb?: number;
  amountPaidEtb?: number;
  quotedTotalEtb?: number | null;
  updatedAt: string;
  preview?: string | null;
}

export function CustomerInquiries() {
  const { locale } = useDemo();
  const isWeb = useNavBase() === "";
  const [loading, setLoading] = useState(true);
  const [threads, setThreads] = useState<CombinedThreadSummary[]>([]);
  const [query, setQuery] = useState("");

  const loadThreads = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [venueRes, vendorRes] = await Promise.all([
        fetch("/api/inquiries"),
        fetch("/api/vendor-inquiries?scope=customer"),
      ]);
      const venueData = venueRes.ok ? await venueRes.json() : [];
      const vendorData = vendorRes.ok ? await vendorRes.json() : { inquiries: [] };

      const vList: CombinedThreadSummary[] = (Array.isArray(venueData) ? venueData : []).map((c: any) => ({
        threadId: venueInquiryThreadId(c.id),
        kind: "venue",
        title: c.venue?.name || c.subject || "Venue Inquiry",
        subtitle: c.subject || "Venue Chat",
        status: c.eventCompleted
          ? "completed"
          : c.bookingDecision === "declined"
            ? "declined"
            : c.status || "open",
        updatedAt: c.updatedAt || c.createdAt,
        preview: c.lastMessage?.content || null,
      }));

      const vendList: CombinedThreadSummary[] = (
        Array.isArray(vendorData.inquiries) ? vendorData.inquiries : []
      ).map((vi: any) => ({
        threadId: vi.id,
        kind: "vendor",
        title: vi.vendorName || "Vendor",
        subtitle: `${localCategory(vi.vendorCategory || "", locale)}${vi.eventDate ? ` · ${vi.eventDate}` : ""}`,
        status: vi.status,
        agreedTotalEtb: vi.agreedTotalEtb,
        amountPaidEtb: vi.amountPaidEtb,
        quotedTotalEtb: vi.quotedTotalEtb,
        updatedAt: vi.updatedAt || vi.createdAt,
        preview: vi.lastMessage?.content || vi.detail,
      }));

      const merged = [...vList, ...vendList].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
      setThreads(merged);
    } catch {
      // Keep existing threads on transient refresh failure
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadThreads(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  useChatSocket({
    enabled: isWeb,
    onRefresh: () => {
      loadThreads(true);
    },
  });

  if (loading) {
    return <LoadingSkeleton label="Loading your venue and vendor conversations…" rows={5} />;
  }

  const visibleThreads = threads.filter((item) =>
    `${item.title} ${item.subtitle} ${item.preview || ""} ${item.threadId}`
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  );

  return (
    <div className="page-stack">
      <Heading
        title="My Inquiries & Chats"
        description="Negotiate dates and prices with venues and vendors, then click Proceed to Payment once agreed."
      />

      <label className="customer-inquiries-search">
        <span className="label">Search chats or people</span>
        <input
          className="field"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by venue, vendor, subject, or message"
          aria-label="Search chats or people"
        />
      </label>

      {threads.length === 0 ? (
        <section className="card empty-state">
          <MessageSquare size={28} style={{ opacity: 0.4 }} />
          <h2>No inquiries yet</h2>
          <p>Start an inquiry from any venue or vendor page to plan your event safely on Addis Gathering.</p>
          <div className="form-actions">
            <Link className="btn btn-primary" href="/venues">
              Browse Venues
            </Link>
            <Link className="btn btn-secondary" href="/vendors">
              Browse Vendors
            </Link>
          </div>
        </section>
      ) : (
        <div className="stacked-list">
          {visibleThreads.map((item) => (
            <article className="card inquiry-row customer-inquiry-row" key={item.threadId}>
              <div>
                <p className="eyebrow">
                  {item.kind === "venue" ? "Venue Chat" : "Vendor Chat"} · {item.subtitle}
                </p>
                <h2>{item.title}</h2>
                {item.preview && <p style={{ margin: "4px 0" }}>{item.preview}</p>}
                {item.agreedTotalEtb ? (
                  <p className="small-note">
                    Paid {formatETB(item.amountPaidEtb || 0, locale)} /{" "}
                    {formatETB(item.agreedTotalEtb, locale)}
                  </p>
                ) : item.quotedTotalEtb ? (
                  <p className="small-note">Quoted Total: {formatETB(item.quotedTotalEtb, locale)}</p>
                ) : null}
              </div>
              <div
                className="inquiry-row-side"
                style={{ display: "flex", flexDirection: "column", gap: "8px", alignItems: "flex-end" }}
              >
                <StatusBadge status={item.status} locale={locale} />
                <Link className="btn btn-primary" href={inquiryHref(item.threadId)}>
                  Open Chat
                </Link>
              </div>
            </article>
          ))}
          {visibleThreads.length === 0 && (
            <section className="card empty-state">
              <p className="muted">No chats or people match your search.</p>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
