"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavBase, useRouter } from "@/lib/nav";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import { ArrowLeft, ArrowRight, CalendarDays } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatDate, formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { inquiryHref, venueInquiryThreadId } from "@/lib/inquiry-links";
import { venueRequestStage } from "@/lib/venue-request-stage";
import { FormState, ListState, type FormStatus } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PageHeading } from "./shared";

function toDisplayStatus(serverStatus: string): "Requested" | "Confirmed" | "Canceled" | "Completed" {
  switch (serverStatus) {
    case "confirmed":
      return "Confirmed";
    case "cancelled":
      return "Canceled";
    case "completed":
      return "Completed";
    default:
      return "Requested";
  }
}

export function CustomerBookings() {
  const { locale } = useDemo();
  const isWeb = useNavBase() === "";
  const [loading, setLoading] = useState(true);
  const [bookings, setBookings] = useState<any[]>([]);
  const [inquiries, setInquiries] = useState<any[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const loadBookings = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    Promise.all([fetch("/api/bookings"), fetch("/api/inquiries")])
      .then(async ([bRes, iRes]) => {
        if (bRes.ok) {
          const data = await bRes.json();
          setBookings(Array.isArray(data) ? data : []);
        }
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
    loadBookings(false);
  }, [loadBookings]);

  useRealtimeSubscription(
    ["bookings", "payments", "availability", "inquiries"],
    () => loadBookings(true),
    { enabled: isWeb }
  );

  const qLower = query.toLowerCase();
  const filtered = bookings.filter((booking) => {
    const displayStatus = toDisplayStatus(booking.status);
    const eventDate = (booking.startTime || "").slice(0, 10);
    const venueName = booking.venue?.name || "";
    return (
      (!statusFilter || displayStatus === statusFilter) &&
      `${booking.id} ${venueName} ${eventDate}`.toLowerCase().includes(qLower)
    );
  });

  const pendingInquiries =
    !statusFilter || statusFilter === "Requested"
      ? inquiries.filter((inq) => {
          if (inq.bookingDecision === "declined") return false;
          // Inquiries that already produced a booking (active or cancelled) belong to that booking record.
          const hasLinkedBooking = bookings.some(
            (b) => b.inquiryConversationId === inq.id
          );
          if (hasLinkedBooking) return false;
          if (!qLower) return true;
          return `${inq.id} ${inq.venue?.name || ""} ${inq.subject || ""} ${inq.eventDate || ""}`
            .toLowerCase()
            .includes(qLower);
        })
      : [];

  return (
    <div className="page-stack">
      <PageHeading title={t("myBookings", locale)} description={t("myBookingsHelp", locale)} />
      <div className="list-filters customer-bookings-filters">
        <div>
          <label className="label" htmlFor="customer-bookings-search">{t("search", locale)}</label>
          <input id="customer-bookings-search" className="field" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("searchPlaceholder", locale)} />
        </div>
        <div>
          <label className="label" htmlFor="customer-booking-status">{t("status", locale)}</label>
          <select id="customer-booking-status" className="field" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="">{t("allStatuses", locale)}</option>
            {["Requested", "Confirmed", "Completed", "Canceled"].map((value) => <option value={value} key={value}>{t(value.toLowerCase(), locale)}</option>)}
          </select>
        </div>
      </div>
      {pendingInquiries.length > 0 && (
        <section className="stacked-list" aria-label="Pending venue requests">
          <h2 style={{ margin: "0 0 2px", fontSize: "1.05rem" }}>
            Pending venue requests ({pendingInquiries.length})
          </h2>
          {pendingInquiries.map((inq) => {
            const linkedBooking = bookings.find(
              (b) => b.inquiryConversationId === inq.id && b.status !== "cancelled"
            );
            const stage = venueRequestStage(
              inq.bookingDecision,
              linkedBooking,
              inq.hasQuote === true
            );
            return (
              <article className="card inquiry-row booking-row" key={`req-${inq.id}`}>
                <div>
                  <p className="eyebrow">Request · {stage.label}</p>
                  <h2>{inq.venue?.name || inq.subject || t("venue", locale)}</h2>
                  <p>
                    <CalendarDays size={15} aria-hidden="true" />
                    {inq.eventDate ? formatDate(inq.eventDate, locale) : "Date TBD"}
                    {inq.guestCount > 0
                      ? ` · ${formatNumber(inq.guestCount, locale)} ${t("guests", locale)}`
                      : ""}
                  </p>
                  <p className="muted" style={{ fontSize: "13px" }}>{stage.next}</p>
                </div>
                <div className="inquiry-row-side">
                  <StatusBadge status="Requested" locale={locale} />
                  <Link
                    className="btn btn-secondary"
                    href={inquiryHref(venueInquiryThreadId(inq.id))}
                  >
                    Open conversation <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              </article>
            );
          })}
        </section>
      )}
      <ListState
        locale={locale}
        items={filtered.length + pendingInquiries.length}
        loading={loading}
        noResults={Boolean(query || statusFilter)}
        emptyKey="noBookings"
      >
        <div className="stacked-list">
          {filtered.map((booking) => {
            const displayStatus = toDisplayStatus(booking.status);
            const eventDate = (booking.startTime || "").slice(0, 10);
            return (
              <article className="card inquiry-row booking-row" key={booking.id}>
                <div>
                  <p className="eyebrow">
                    {booking.id.slice(0, 8)}
                    {Array.isArray(booking.hallNames) && booking.hallNames.length > 0
                      ? ` · ${booking.hallNames.join(", ")}`
                      : ""}
                  </p>
                  <h2>{booking.venue?.name || t("venue", locale)}</h2>
                  <p>
                    <CalendarDays size={15} aria-hidden="true" />
                    {eventDate ? formatDate(eventDate, locale) : "—"} ·{" "}
                    {formatNumber(booking.guestCount ?? 0, locale)} {t("guests", locale)}
                  </p>
                  <p>{formatETB(Number(booking.agreedTotalEtb || booking.subtotalEtb || 0), locale)}</p>
                  {booking.holdStage === "confirmed_unpaid" && (
                    <p style={{ fontSize: "12px", color: "var(--warning)", marginTop: "2px" }}>
                      Confirmed · Deposit pending
                    </p>
                  )}
                  {booking.paymentIssueFlag === "balance_payment_rejected" && (
                    <p style={{ fontSize: "12px", color: "var(--danger)", marginTop: "2px" }}>
                      Balance payment rejected — action needed
                    </p>
                  )}
                  {booking.cancelledLate && (
                    <p style={{ fontSize: "12px", color: "var(--danger)", marginTop: "2px" }}>
                      Late cancellation
                      {Number(booking.depositRetainedEtb ?? 0) > 0
                        ? ` · Deposit retained: ${formatETB(Number(booking.depositRetainedEtb), locale)}`
                        : ""}
                    </p>
                  )}
                </div>
                <div className="inquiry-row-side">
                  <StatusBadge status={displayStatus} locale={locale} />
                  <Link className="btn btn-secondary" href={`/my-bookings/${booking.id}`}>
                    {t("viewDetails", locale)}
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </ListState>
    </div>
  );
}

export function CustomerBookingDetail({ bookingId }: { bookingId: string }) {
  const { locale } = useDemo();
  const isWeb = useNavBase() === "";
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [booking, setBooking] = useState<any>(null);
  const [checkoutInfo, setCheckoutInfo] = useState<any>(null);
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [holdingCheckout, setHoldingCheckout] = useState(false);
  const [disputing, setDisputing] = useState(false);

  const loadBooking = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [bRes, cRes] = await Promise.all([
        fetch(`/api/bookings/${encodeURIComponent(bookingId)}`),
        fetch(`/api/payments/checkout-info?bookingId=${encodeURIComponent(bookingId)}`),
      ]);
      if (bRes.ok) {
        setBooking(await bRes.json());
      } else if (!silent) {
        setBooking(null);
      }
      if (cRes.ok) {
        setCheckoutInfo(await cRes.json());
      }
    } catch {
      if (!silent) setBooking(null);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    loadBooking(false);
  }, [loadBooking]);

  useRealtimeSubscription(
    ["bookings", "payments", "availability"],
    () => {
      loadBooking(true);
    },
    { enabled: isWeb }
  );

  if (loading) {
    return <LoadingSkeleton label="Loading booking details…" rows={6} />;
  }

  if (!booking) {
    return (
      <section className="card">
        <PageHeading title={t("notFound", locale)} />
        <Link className="btn btn-secondary" href="/my-bookings">
          {t("myBookings", locale)}
        </Link>
      </section>
    );
  }

  const displayStatus = toDisplayStatus(booking.status);
  const latestPayment = checkoutInfo?.existingPayments?.[0] || null;
  const effectiveTotal = Math.max(
    Number(checkoutInfo?.booking?.agreedTotalEtb ?? 0),
    Number(booking.agreedTotalEtb ?? 0),
    Number(booking.subtotalEtb ?? 0)
  );
  const amountPaid = Number(booking.amountPaidEtb ?? 0);
  const remainingTotal = Math.max(0, effectiveTotal - amountPaid);
  const depositRemaining =
    checkoutInfo?.booking?.depositRemainingEtb ??
    Math.max(0, Number(booking.depositRequiredEtb ?? 0) - amountPaid);
  const amountStillDue = remainingTotal > 0 ? remainingTotal : depositRemaining;
  const eventDate = (booking.startTime || "").slice(0, 10);
  const createdDate = (booking.createdAt || "").slice(0, 10);

  async function proceedToPayment() {
    setHoldingCheckout(true);
    setStatus("idle");
    setMessage("");
    try {
      const res = await fetch("/api/payments/checkout-hold", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partnerType: "venue", bookingId: booking.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to place 30-minute checkout hold");
      }
      router.push(`/payments/deposit?booking=${encodeURIComponent(booking.id)}`);
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Unable to proceed to payment");
    } finally {
      setHoldingCheckout(false);
    }
  }

  async function disputeLatestPayment(paymentId: string) {
    const reason = window.prompt("Describe why this transfer needs Yabota Ops escalation:");
    if (!reason || !reason.trim()) return;
    setDisputing(true);
    try {
      const res = await fetch(`/api/payments/${paymentId}/dispute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to escalate dispute");
      setStatus("success");
      setMessage("Transfer disputed and escalated to Operations Admin.");
      await loadBooking();
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Unable to dispute transfer");
    } finally {
      setDisputing(false);
    }
  }

  async function cancel() {
    setStatus("loading");
    setMessage("");
    try {
      const res = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to cancel booking");
      setStatus("success");
      setMessage("Booking canceled and date released.");
      await loadBooking();
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Unable to cancel booking");
    }
  }

  return (
    <div className="page-stack">
      <div className="breadcrumbs">
        <Link href="/my-bookings">{t("myBookings", locale)}</Link>
        <span aria-hidden="true">/</span>
        <span>{booking.id.slice(0, 8)}</span>
      </div>
      <FormState status={status} locale={locale} message={message}>
        <section className="card detail-record">
          <div className="card-title-row">
            <div>
              <p className="eyebrow">{booking.id.slice(0, 8)}</p>
              <h1>{booking.venue?.name || t("venue", locale)}</h1>
              <p>{eventDate ? formatDate(eventDate, locale) : "—"}</p>
            </div>
            <StatusBadge status={displayStatus} locale={locale} />
          </div>
          <dl className="summary-dl">
            <div>
              <dt>{t("guestLabel", locale)}</dt>
              <dd>{formatNumber(booking.guestCount ?? 0, locale)}</dd>
            </div>
            {Array.isArray(booking.hallNames) && booking.hallNames.length > 0 && (
              <div>
                <dt>Halls</dt>
                <dd>{booking.hallNames.join(", ")}</dd>
              </div>
            )}
            <div>
              <dt>{t("package", locale)}</dt>
              <dd>{booking.packageName || "Hall Reservation"}</dd>
            </div>
            <div>
              <dt>Agreed Total</dt>
              <dd>{formatETB(effectiveTotal, locale)}</dd>
            </div>
            <div>
              <dt>{t("deposit", locale)}</dt>
              <dd>{formatETB(Number(booking.depositRequiredEtb ?? 0), locale)}</dd>
            </div>
            <div>
              <dt>Paid So Far</dt>
              <dd>{formatETB(amountPaid, locale)}</dd>
            </div>
            <div>
              <dt>Remaining Balance</dt>
              <dd><strong>{formatETB(amountStillDue, locale)}</strong></dd>
            </div>
          </dl>
          {booking.notes && (
            <section className="booking-notes">
              <h2>{t("notes", locale)}</h2>
              <p>{booking.notes}</p>
            </section>
          )}
          <h2>{t("statusTimeline", locale)}</h2>
          <div className="timeline">
            {createdDate && (
              <span>
                <i />
                {t("requested", locale)} · {formatDate(createdDate, locale)}
              </span>
            )}
            {latestPayment && (
              <span>
                <i />
                {t("paymentStatus", locale)} ·{" "}
                <StatusBadge
                  status={
                    latestPayment.status === "succeeded"
                      ? "Confirmed"
                      : latestPayment.status === "rejected"
                      ? "Declined"
                      : "Pending"
                  }
                  locale={locale}
                />
              </span>
            )}
            {eventDate && (
              <span>
                <i />
                {t(displayStatus.toLowerCase(), locale)} · {formatDate(eventDate, locale)}
              </span>
            )}
          </div>
          <div className="form-actions">
            <Link className="btn btn-secondary" href="/my-bookings">
              <ArrowLeft size={15} aria-hidden="true" />
              {t("back", locale)}
            </Link>
            {booking.status !== "cancelled" && amountStillDue > 0 && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={holdingCheckout}
                onClick={proceedToPayment}
              >
                {holdingCheckout
                  ? "Locking 30m Hold..."
                  : amountPaid > 0
                  ? `Pay Remaining (${formatETB(amountStillDue, locale)})`
                  : `Proceed to Payment (${formatETB(depositRemaining || amountStillDue, locale)})`}
              </button>
            )}
            {latestPayment && latestPayment.status === "pending_verification" && !latestPayment.customerDisputedAt && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={disputing}
                onClick={() => disputeLatestPayment(latestPayment.id)}
              >
                {disputing ? "Escalating..." : "Dispute / Provider Hasn't Confirmed"}
              </button>
            )}
            {latestPayment && (
              <Link className="btn btn-secondary" href={`/payments/receipt?booking=${booking.id}`}>
                View Receipt
              </Link>
            )}
            {!(["Canceled", "Completed"] as string[]).includes(displayStatus) && (
              <button
                className="btn btn-danger"
                type="button"
                disabled={status === "loading"}
                onClick={cancel}
              >
                {t("cancelBookingRequest", locale)}
              </button>
            )}
          </div>
        </section>
      </FormState>
    </div>
  );
}
