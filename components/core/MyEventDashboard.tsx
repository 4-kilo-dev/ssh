"use client";

import React, { useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import { ArrowRight, CalendarDays, CheckCircle2, Clock3, Wallet } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatDate, formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { StatusBadge } from "@/components/StatusBadge";
import { venueImage } from "@/lib/images";
import { PageHeading } from "./shared";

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

export function MyEventDashboard() {
  const { locale, bookings, payments, venues, customers, inquiries } = useDemo();
  const [liveKpis, setLiveKpis] = useState<CustomerEventKpis | null>(null);

  useEffect(() => {
    fetch("/api/my-event/kpis")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.kpis) setLiveKpis(data.kpis);
      })
      .catch(() => {});
  }, []);

  const customerName = customers.find((item) => item.id === "customer-1")?.name || "Hana Bekele";
  const myBookings = bookings.filter((b) => b.customer === customerName);
  const myInquiries = inquiries.filter((item) => item.customer === customerName);
  const myPayments = payments.filter((p) => myBookings.some((b) => b.id === p.bookingId));
  const latest = [...myBookings].sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)
  )[0];
  const venue = venues.find((v) => v.id === latest?.venueId);

  // Graceful fallback computed from demo state when unauthenticated or in offline demo mode
  const todayStr = new Date().toISOString().slice(0, 10);
  const upcomingDemoBookings = myBookings
    .filter((b) => b.eventDate >= todayStr && b.status !== "Canceled")
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
  const nextDemoBooking = upcomingDemoBookings[0] || latest || null;
  const nextDemoVenue = venues.find((v) => v.id === nextDemoBooking?.venueId);
  const demoDays =
    nextDemoBooking && nextDemoBooking.eventDate >= todayStr
      ? Math.max(
          0,
          Math.ceil(
            (new Date(`${nextDemoBooking.eventDate}T12:00:00`).getTime() - Date.now()) / 86_400_000
          )
        )
      : null;

  const fallbackTotalCommitted = myBookings
    .filter((b) => b.status !== "Canceled")
    .reduce((sum, b) => sum + b.total, 0);
  const fallbackPaid = myPayments
    .filter((p) => p.status === "Success")
    .reduce((sum, p) => sum + p.amount, 0);
  const fallbackPending = myPayments
    .filter((p) => p.status === "Pending")
    .reduce((sum, p) => sum + p.amount, 0);

  const kpis: CustomerEventKpis = liveKpis ?? {
    countdown: {
      nextEventDays: demoDays,
      nextEventDate: nextDemoBooking?.eventDate ?? null,
      nextVenueName: nextDemoVenue?.name ?? null,
      plannedGuests: nextDemoBooking?.guests ?? 0,
      bookedHallCapacity: nextDemoVenue?.capacity ?? 0,
    },
    budget: {
      totalCommittedSpendEtb: fallbackTotalCommitted,
      totalDepositsPaidEtb: fallbackPaid,
      remainingBalanceDueEtb: Math.max(0, fallbackTotalCommitted - fallbackPaid),
      pendingVerificationCount: myPayments.filter((p) => p.status === "Pending").length,
      pendingVerificationEtb: fallbackPending,
    },
    planning: {
      totalBookingsCount: myBookings.length,
      confirmedBookingsCount: myBookings.filter((b) => b.status === "Confirmed" || b.status === "Completed").length,
      requestedBookingsCount: myBookings.filter((b) => b.status === "Requested" || b.status === "Reserved").length,
      expiringHoldsCount: myBookings.filter((b) => b.status === "Requested").length,
      totalInquiriesCount: myInquiries.length,
      unreadRepliesCount: myInquiries.filter((i) => i.status === "Responded").length,
    },
  };

  const overCapacity =
    kpis.countdown.bookedHallCapacity > 0 &&
    kpis.countdown.plannedGuests > kpis.countdown.bookedHallCapacity;

  return (
    <div className="page-stack">
      <PageHeading title={t("myEventTitle", locale)} description={t("customerDashboard", locale)} />

      {/* Customer Event KPIs */}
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
                  {kpis.countdown.nextEventDate ? ` · ${formatDate(kpis.countdown.nextEventDate, locale)}` : ""}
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
              Vendor inquiries: <strong>{formatNumber(kpis.planning.totalInquiriesCount, locale)}</strong> · Replies to
              review: <strong>{formatNumber(kpis.planning.unreadRepliesCount, locale)}</strong>
            </div>
          </article>
        </div>
      </section>

      <div className="stats-grid">
        <div className="stat-card">
          <span>{t("myBookings", locale)}</span>
          <strong>{formatNumber(myBookings.length, locale)}</strong>
        </div>
        <div className="stat-card">
          <span>{t("inquiries", locale)}</span>
          <strong>{formatNumber(myInquiries.length, locale)}</strong>
        </div>
        <div className="stat-card">
          <span>{t("payments", locale)}</span>
          <strong>{formatNumber(myPayments.length, locale)}</strong>
        </div>
      </div>

      {latest ? (
        <section className="card my-event-feature">
          <div>
            <p className="eyebrow">{t("recentActivity", locale)}</p>
            <h2>{venue?.name || "—"}</h2>
            <p>
              <CalendarDays size={16} aria-hidden="true" />
              {formatDate(latest.eventDate, locale)} · {formatNumber(latest.guests, locale)}{" "}
              {t("guests", locale)}
            </p>
            <StatusBadge status={latest.status} locale={locale} />
            <div className="form-actions">
              <Link className="btn btn-primary" href={`/my-bookings/${latest.id}`}>
                {t("bookingDetail", locale)}
              </Link>
              <Link className="btn btn-secondary" href="/my-bookings">
                {t("myBookings", locale)}
              </Link>
            </div>
          </div>
          <img src={venueImage(venue)} alt={venue?.name || "Event venue"} />
        </section>
      ) : (
        <div className="card">
          <h2>{t("noBookings", locale)}</h2>
          <Link className="btn btn-primary" href="/venues">
            {t("exploreVenues", locale)}
          </Link>
        </div>
      )}

      <div className="link-card-grid">
        <Link className="card link-card" href="/my-inquiries">
          <strong>{t("myInquiries", locale)}</strong>
          <ArrowRight size={17} aria-hidden="true" />
        </Link>
        <Link className="card link-card" href="/my-payments">
          <strong>{t("payments", locale)}</strong>
          <ArrowRight size={17} aria-hidden="true" />
        </Link>
        <Link className="card link-card" href="/saved">
          <strong>{t("saved", locale)}</strong>
          <ArrowRight size={17} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
