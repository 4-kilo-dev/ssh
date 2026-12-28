"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavBase } from "@/lib/nav";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import { ArrowRight, CalendarDays, CheckCircle2, Clock3, Heart, Wallet } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatDate, formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { StatusBadge } from "@/components/StatusBadge";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { venueImage } from "@/lib/images";
import { PageHeading } from "./shared";
import { inquiryHref, venueInquiryThreadId } from "@/lib/inquiry-links";
import { venueRequestStage } from "@/lib/venue-request-stage";

interface CustomerEventKpis {
  countdown: {
    nextEventDays: number | null;
    nextEventDate: string | null;
    nextVenueName: string | null;
    plannedGuests: number;
    bookedHallCapacity: number;
  };
  budget: {
    totalCommittedSpendEtb: number;
    totalDepositsPaidEtb: number;
    remainingBalanceDueEtb: number;
    pendingVerificationCount: number;
    pendingVerificationEtb: number;
  };
  planning: {
    totalBookingsCount: number;
    confirmedBookingsCount: number;
    requestedBookingsCount: number;
    expiringHoldsCount: number;
    totalInquiriesCount: number;
    unreadRepliesCount: number;
  };
}

const emptyKpis: CustomerEventKpis = {
  countdown: {
    nextEventDays: null,
    nextEventDate: null,
    nextVenueName: null,
    plannedGuests: 0,
    bookedHallCapacity: 0,
  },
  budget: {
    totalCommittedSpendEtb: 0,
    totalDepositsPaidEtb: 0,
    remainingBalanceDueEtb: 0,
    pendingVerificationCount: 0,
    pendingVerificationEtb: 0,
  },
  planning: {
    totalBookingsCount: 0,
    confirmedBookingsCount: 0,
    requestedBookingsCount: 0,
    expiringHoldsCount: 0,
    totalInquiriesCount: 0,
    unreadRepliesCount: 0,
  },
};

export function MyEventDashboard() {
  const { locale, venues } = useDemo();
  const isWeb = useNavBase() === "";
  const [loading, setLoading] = useState(true);
  const [kpis, setKpis] = useState<CustomerEventKpis>(emptyKpis);
  const [bookings, setBookings] = useState<any[]>([]);
  const [inquiries, setInquiries] = useState<any[]>([]);

  const loadDashboard = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    Promise.all([
      fetch("/api/my-event/kpis"),
      fetch("/api/bookings"),
      fetch("/api/inquiries"),
    ])
      .then(async ([kpiRes, bRes, iRes]) => {
        const kpiData = kpiRes.ok ? await kpiRes.json() : null;
        const bData = bRes.ok ? await bRes.json() : [];
        if (kpiData?.kpis) setKpis(kpiData.kpis);
        setBookings(Array.isArray(bData) ? bData : []);
        if (iRes.ok) {
          const data = await iRes.json();
          setInquiries(Array.isArray(data) ? data : []);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!silent) setLoading(false);
      });
  }, []);

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  useRealtimeSubscription(
    ["bookings", "payments", "inquiries", "notifications"],
    () => loadDashboard(true),
    { enabled: isWeb }
  );

  const latest = bookings[0] ?? null;
  const latestVenue = latest
    ? latest.venue || venues.find((v) => v.id === latest.venueId) || null
    : null;

  const overCapacity =
    kpis.countdown.bookedHallCapacity > 0 &&
    kpis.countdown.plannedGuests > kpis.countdown.bookedHallCapacity;

  if (loading) {
    return (
      <div className="page-stack">
        <PageHeading title={t("myEventTitle", locale)} description={t("customerDashboard", locale)} />
        <LoadingSkeleton label="Loading your event summary…" rows={6} />
      </div>
    );
  }

  return (
    <div className="page-stack">
      <PageHeading title={t("myEventTitle", locale)} description={t("customerDashboard", locale)} />
      {inquiries.filter((inq) => inq.bookingDecision !== "declined" && !bookings.some((b) => b.inquiryConversationId === inq.id && b.status === "confirmed")).map((inq) => {
        const booking = bookings.find((b) => b.inquiryConversationId === inq.id && b.status !== "cancelled");
        const stage = venueRequestStage(inq.bookingDecision, booking, inq.hasQuote === true);
        return <section className="card" key={inq.id} style={{ padding: "16px" }}>
          <p className="eyebrow">Venue request</p>
          <h2>{inq.venue?.name || inq.subject || "Venue inquiry"}</h2>
          <p><strong>{stage.label}</strong> · {stage.next}</p>
          <Link className="btn btn-secondary" href={inquiryHref(venueInquiryThreadId(inq.id))}>Open conversation <ArrowRight size={15} /></Link>
        </section>;
      })}

      <div className="my-event-actions" aria-label="Event planning actions">
        <Link className="btn btn-primary" href="/my-bookings">
          <CalendarDays size={16} aria-hidden="true" />
          {t("myBookings", locale)}
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
        <Link className="btn btn-secondary" href="/my-inquiries">
          <CheckCircle2 size={16} aria-hidden="true" />
          {t("myInquiries", locale)}
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
        <Link className="btn btn-secondary" href="/saved">
          <Heart size={16} aria-hidden="true" />
          {t("saved", locale)}
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
        <Link className="btn btn-secondary" href="/my-payments">
          <Wallet size={16} aria-hidden="true" />
          {t("payments", locale)}
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>

      <section className="kpi-band-stack" aria-label="Event Planner KPIs">
        <div className="kpi-grid-3">
          <article className="kpi-metric-card accent-teal">
            <div className="kpi-metric-label">
              <span>Event Countdown &amp; Fit</span>
              <CalendarDays size={14} aria-hidden="true" />
            </div>
            <div className="kpi-metric-value">
              {kpis.countdown.nextEventDays !== null
                ? `${formatNumber(kpis.countdown.nextEventDays, locale)} days`
                : "No upcoming event"}
            </div>
            <div className="kpi-metric-sub">
              {kpis.countdown.nextVenueName ? (
                <>
                  <strong>{kpis.countdown.nextVenueName}</strong>
                  {kpis.countdown.nextEventDate
                    ? ` · ${formatDate(kpis.countdown.nextEventDate.slice(0, 10), locale)}`
                    : ""}
                  <br />
                </>
              ) : null}
              Guests: <strong>{formatNumber(kpis.countdown.plannedGuests, locale)}</strong> / Hall cap:{" "}
              <strong>
                {kpis.countdown.bookedHallCapacity > 0
                  ? formatNumber(kpis.countdown.bookedHallCapacity, locale)
                  : "—"}
              </strong>
              {overCapacity && (
                <span style={{ color: "#b91c1c", fontWeight: 700, marginLeft: "6px" }}>
                  (Over capacity)
                </span>
              )}
            </div>
          </article>

          <article className="kpi-metric-card accent-gold">
            <div className="kpi-metric-label">
              <span>Budget &amp; Payment Tracker</span>
              <Wallet size={14} aria-hidden="true" />
            </div>
            <div className="kpi-metric-value">
              {formatETB(kpis.budget.totalDepositsPaidEtb, locale)} paid
            </div>
            <div className="kpi-metric-sub">
              Committed: <strong>{formatETB(kpis.budget.totalCommittedSpendEtb, locale)}</strong> · Remaining due:{" "}
              <strong>{formatETB(kpis.budget.remainingBalanceDueEtb, locale)}</strong>
              {kpis.budget.pendingVerificationCount > 0 && (
                <>
                  <br />
                  <span style={{ color: "#b45309", fontWeight: 600 }}>
                    {kpis.budget.pendingVerificationCount} pending verify (
                    {formatETB(kpis.budget.pendingVerificationEtb, locale)})
                  </span>
                </>
              )}
            </div>
          </article>

          <article className="kpi-metric-card accent-teal">
            <div className="kpi-metric-label">
              <span>Planning &amp; Inquiry Readiness</span>
              <CheckCircle2 size={14} aria-hidden="true" />
            </div>
            <div className="kpi-metric-value">
              {formatNumber(kpis.planning.confirmedBookingsCount, locale)} confirmed
            </div>
            <div className="kpi-metric-sub">
              Bookings: <strong>{formatNumber(kpis.planning.totalBookingsCount, locale)}</strong> total ·{" "}
              {formatNumber(kpis.planning.requestedBookingsCount, locale)} pending
              {kpis.planning.expiringHoldsCount > 0 && (
                <>
                  {" "}·{" "}
                  <span style={{ color: "#b45309", fontWeight: 600 }}>
                    <Clock3 size={11} style={{ display: "inline", verticalAlign: "-1px" }} />{" "}
                    {kpis.planning.expiringHoldsCount} hold{kpis.planning.expiringHoldsCount === 1 ? "" : "s"} awaiting
                    action
                  </span>
                </>
              )}
              <br />
              Inquiries: <strong>{formatNumber(kpis.planning.totalInquiriesCount, locale)}</strong> · Replies to
              review: <strong>{formatNumber(kpis.planning.unreadRepliesCount, locale)}</strong>
            </div>
          </article>
        </div>
      </section>

      {latest ? (
        <section className="card my-event-feature">
          <div>
            <p className="eyebrow">{t("recentActivity", locale)}</p>
            <h2>{latestVenue?.name || "Venue Reservation"}</h2>
            <p>
              <CalendarDays size={16} aria-hidden="true" />
              {formatDate(latest.startTime.slice(0, 10), locale)} · {formatNumber(latest.guestCount, locale)}{" "}
              {t("guests", locale)}
            </p>
            <StatusBadge
              status={
                latest.status === "confirmed"
                  ? "Confirmed"
                  : latest.status === "cancelled"
                  ? "Canceled"
                  : "Requested"
              }
              locale={locale}
            />
            <div className="form-actions">
              <Link className="btn btn-primary" href={`/my-bookings/${latest.id}`}>
                {t("bookingDetail", locale)}
              </Link>
            </div>
          </div>
          <img
            src={latestVenue?.photo || latestVenue?.photos?.[0] || venueImage({ type: latestVenue?.type })}
            alt={latestVenue?.name || "Event venue"}
          />
        </section>
      ) : (
        <div className="card my-event-empty">
          <div>
            <p className="eyebrow">{t("recentActivity", locale)}</p>
            <h2>{t("noBookings", locale)}</h2>
            <p className="muted">Start planning by choosing a venue or finding the right event team.</p>
          </div>
          <div className="form-actions">
            <Link className="btn btn-primary" href="/venues">
              {t("exploreVenues", locale)}
            </Link>
            <Link className="btn btn-secondary" href="/vendors">
              {t("exploreVendors", locale)}
            </Link>
          </div>
        </div>
      )}

    </div>
  );
}
