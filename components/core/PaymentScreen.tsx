"use client";

import React, { useEffect, useState } from "react";
import { Link, useRouter } from "@/lib/nav";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Check, Clock3, ShieldAlert, X } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatDate, formatETB } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { PageHeading } from "./shared";

export function PaymentScreen({ receiptOnly = false }: { receiptOnly?: boolean }) {
  const demo = useDemo();
  const { locale, bookings, payments, venues } = demo;
  const params = useSearchParams();
  const router = useRouter();
  const bookingParam = params.get("booking") || "";
  const booking = bookings.find((b) => b.id === bookingParam);
  const payment = payments.find((p) => p.bookingId === booking?.id);
  const outcomeParam = params.get("outcome");
  const outcome =
    outcomeParam ||
    (payment?.status === "Success"
      ? "success"
      : payment?.status === "Pending"
      ? "pending"
      : payment?.status === "Failure"
      ? "failure"
      : null);
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const venue = venues.find((v) => v.id === booking?.venueId);

  const [checkoutInfo, setCheckoutInfo] = useState<any>(null);
  const [checkoutLoaded, setCheckoutLoaded] = useState(false);
  const [provider, setProvider] = useState<"telebirr" | "cbe" | "bank_transfer">("telebirr");
  const [referenceCode, setReferenceCode] = useState("");
  const [receiptNote, setReceiptNote] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [createdServerPayment, setCreatedServerPayment] = useState<any>(null);
  const [splitCheckoutSession, setSplitCheckoutSession] = useState<any>(null);

  useEffect(() => {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookingParam);
    if (!isUuid) {
      setCheckoutLoaded(true);
      return;
    }
    fetch(`/api/payments/checkout-info?bookingId=${encodeURIComponent(bookingParam)}`)
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.booking && data?.settlement) {
          setCheckoutInfo(data);
          const suggested =
            data.booking.depositRemainingEtb > 0
              ? data.booking.depositRemainingEtb
              : data.booking.totalRemainingEtb || data.booking.depositRequiredEtb || data.booking.subtotalEtb;
          if (suggested > 0) setAmountInput(String(suggested));
        }
      })
      .catch(() => {})
      .finally(() => setCheckoutLoaded(true));
  }, [bookingParam]);

  async function submitRealPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!checkoutInfo) return;
    const mode = checkoutInfo.settlement.effectiveSettlementMode as
      | "platform_collected"
      | "direct_to_venue"
      | "gateway_split";
    const parsedAmount = Number(amountInput);
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      setStatus("error");
      setMessage("Enter a valid whole-Birr ETB amount.");
      return;
    }
    if (mode !== "gateway_split" && !referenceCode.trim()) {
      setStatus("error");
      setMessage("Enter the Telebirr or CBE transfer reference / FT code.");
      return;
    }

    setStatus("loading");
    setMessage("");
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "booking_deposit",
          bookingId: checkoutInfo.booking.id,
          provider: mode === "gateway_split" ? "gateway_split" : provider,
          amountEtb: parsedAmount,
          referenceCode: referenceCode.trim() || undefined,
          receiptNote: receiptNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to record payment");
      setCreatedServerPayment(data.payment);
      setSplitCheckoutSession(data.checkoutSession || null);
      setStatus("success");
      setMessage(
        mode === "gateway_split"
          ? "Split payment intent created and awaiting gateway confirmation."
          : mode === "direct_to_venue"
          ? "Transfer reference submitted directly to the venue for verification."
          : "Transfer reference submitted to Yabota operations for verification."
      );
    } catch (err: unknown) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Payment submission failed");
    }
  }

  function simulate() {
    if (!booking) {
      setStatus("error");
      setMessage(t("loadError", locale));
      return;
    }
    setStatus("loading");
    setMessage("");
    window.setTimeout(() => {
      const result = demo.simulatePayment(booking.id);
      const outcomePath = result.outcome === "success" ? "/payments/success" : "/payments/failed";
      setStatus("success");
      setMessage(
        result.outcome === "success"
          ? t("paymentSuccessText", locale)
          : result.outcome === "pending"
          ? t("paymentPendingText", locale)
          : t("paymentFailedText", locale)
      );
      window.setTimeout(
        () => router.push(`${outcomePath}?booking=${booking.id}&payment=${result.payment.id}&outcome=${result.outcome}`),
        450
      );
    }, 300);
  }

  if (checkoutLoaded && checkoutInfo) {
    const { booking: sb, settlement } = checkoutInfo;
    const mode = settlement.effectiveSettlementMode as
      | "platform_collected"
      | "direct_to_venue"
      | "gateway_split";
    const modeLabel =
      mode === "gateway_split"
        ? "Gateway Split Checkout"
        : mode === "direct_to_venue"
        ? "Direct to Venue Account"
        : "Yabota Collected & Routed";
    const latestServerPayment = createdServerPayment || checkoutInfo.existingPayments?.[0] || null;

    return (
      <div className="page-stack narrow-form">
        <PageHeading
          title={createdServerPayment ? t("receipt", locale) : "Booking Deposit Checkout"}
          description={modeLabel}
        />
        <FormState status={status} locale={locale} message={message}>
          <section className="card payment-card">
            <div className="payment-heading">
              <span className="payment-symbol">ETB</span>
              <div>
                <p className="eyebrow">{modeLabel}</p>
                <h2>{sb.packageName || "Hall Reservation"}</h2>
              </div>
            </div>

            <dl className="summary-dl">
              <div>
                <dt>Booking Total</dt>
                <dd>{formatETB(sb.subtotalEtb, locale)}</dd>
              </div>
              <div>
                <dt>Deposit Required</dt>
                <dd>{formatETB(sb.depositRequiredEtb, locale)}</dd>
              </div>
              <div>
                <dt>Paid So Far</dt>
                <dd>{formatETB(sb.amountPaidEtb, locale)}</dd>
              </div>
              <div>
                <dt>Remaining Due</dt>
                <dd>
                  <strong>{formatETB(sb.depositRemainingEtb || sb.totalRemainingEtb, locale)}</strong>
                </dd>
              </div>
            </dl>

            {mode === "platform_collected" && settlement.receivingAccounts?.type === "platform" && (
              <div className="inline-notice" style={{ textAlign: "left", display: "grid", gap: "4px" }}>
                <strong>Pay to Yabota Escrow / Collection Account</strong>
                <span>
                  Telebirr Merchant: <code>{settlement.receivingAccounts.telebirrMerchantCode}</code> (
                  {settlement.receivingAccounts.telebirrPhone})
                </span>
                <span>
                  CBE Account: <code>{settlement.receivingAccounts.cbeAccountNumber}</code> ·{" "}
                  {settlement.receivingAccounts.cbeAccountHolder}
                </span>
                <small>
                  After verification by Yabota operations, net venue payout (after commission) is routed to the venue.
                </small>
              </div>
            )}

            {mode === "direct_to_venue" && (
              <div className="inline-notice" style={{ textAlign: "left", display: "grid", gap: "4px" }}>
                <strong>Pay Directly to {settlement.receivingAccounts?.venueName || "Venue"}</strong>
                {settlement.receivingAccounts?.accounts?.length > 0 ? (
                  settlement.receivingAccounts.accounts.map((acct: any) => (
                    <span key={acct.id}>
                      {acct.provider.toUpperCase()}: <code>{acct.accountNumber}</code> ({acct.accountHolderName})
                      {acct.merchantCode ? ` · Merchant ${acct.merchantCode}` : ""}
                    </span>
                  ))
                ) : (
                  <span>Venue payout account verification pending — contact Yabota concierge before transferring.</span>
                )}
              </div>
            )}

            {mode === "gateway_split" && (
              <div className="inline-notice" style={{ textAlign: "left", display: "grid", gap: "4px" }}>
                <strong>Automated Gateway Subaccount Split</strong>
                <span>
                  Subaccount: <code>{settlement.splitAccount?.gatewaySubaccountId || "Not configured"}</code> (
                  {settlement.splitAccount?.gatewayProvider || "Gateway"})
                </span>
                <span>
                  Estimated Split: Venue Share {formatETB(settlement.splitPreview?.netVenueAmountEtb ?? 0, locale)} ·
                  Platform Fee {formatETB(settlement.splitPreview?.platformFeeEtb ?? 0, locale)}
                </span>
              </div>
            )}

            {createdServerPayment ? (
              <div className="outcome-message pending-message" role="status" style={{ textAlign: "left", display: "grid", gap: "6px" }}>
                <strong>
                  Reference Recorded: <code>{createdServerPayment.referenceCode}</code>
                </strong>
                <span>
                  Amount: {formatETB(createdServerPayment.amountEtb, locale)} · Status: {createdServerPayment.status}
                </span>
                {splitCheckoutSession && (
                  <span>
                    Split Breakdown: Subaccount {splitCheckoutSession.subaccountId} receives{" "}
                    {formatETB(splitCheckoutSession.splitNetVenueEtb, locale)} · Platform Fee{" "}
                    {formatETB(splitCheckoutSession.splitCommissionEtb, locale)}
                  </span>
                )}
                <div className="form-actions" style={{ marginTop: "8px" }}>
                  <Link className="btn btn-primary" href="/my-payments">
                    View Payment Status
                  </Link>
                  <Link className="btn btn-secondary" href={`/my-bookings/${sb.id}`}>
                    Back to Booking
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={submitRealPayment} style={{ display: "grid", gap: "10px", marginTop: "12px" }}>
                <label className="label" htmlFor="pay-amount-etb">
                  Amount (ETB)
                </label>
                <input
                  id="pay-amount-etb"
                  className="field"
                  type="number"
                  min={1}
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  required
                />

                {mode !== "gateway_split" && (
                  <>
                    <label className="label" htmlFor="pay-provider">
                      Payment Method
                    </label>
                    <select
                      id="pay-provider"
                      className="field"
                      value={provider}
                      onChange={(e) => setProvider(e.target.value as "telebirr" | "cbe" | "bank_transfer")}
                    >
                      <option value="telebirr">Telebirr</option>
                      <option value="cbe">CBE Bank / Mobile Transfer</option>
                      <option value="bank_transfer">Other Bank Transfer</option>
                    </select>

                    <label className="label" htmlFor="pay-ref">
                      Transfer Reference / CBE FT Code *
                    </label>
                    <input
                      id="pay-ref"
                      className="field"
                      value={referenceCode}
                      onChange={(e) => setReferenceCode(e.target.value)}
                      placeholder="e.g. FT26330ABC12 or Telebirr Txn ID"
                      required
                    />
                  </>
                )}

                <label className="label" htmlFor="pay-note">
                  Note (optional)
                </label>
                <input
                  id="pay-note"
                  className="field"
                  value={receiptNote}
                  onChange={(e) => setReceiptNote(e.target.value)}
                  placeholder="Sender name or transfer time"
                />

                <div className="form-actions">
                  <Link className="btn btn-secondary" href="/my-bookings">
                    Back
                  </Link>
                  <button type="submit" className="btn btn-primary" data-tg-primary disabled={status === "loading"}>
                    {status === "loading"
                      ? t("saving", locale)
                      : mode === "gateway_split"
                      ? "Create Split Checkout Intent"
                      : "Submit Transfer Reference"}{" "}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </form>
            )}

            {latestServerPayment && !createdServerPayment && (
              <p className="small-note" style={{ marginTop: "8px" }}>
                Latest recorded attempt: <code>{latestServerPayment.referenceCode}</code> ·{" "}
                {formatETB(latestServerPayment.amountEtb, locale)} · {latestServerPayment.status}
              </p>
            )}
          </section>
        </FormState>
      </div>
    );
  }

  const isResult = receiptOnly || Boolean(outcomeParam);
  const resultCopy =
    outcome === "success"
      ? t("paymentSuccessText", locale)
      : outcome === "pending"
      ? t("paymentPendingText", locale)
      : outcome === "failure"
      ? t("paymentFailedText", locale)
      : "";
  const resolvedPayment = params.get("payment")
    ? payments.find((p) => p.id === params.get("payment"))
    : payment;

  return (
    <div className="page-stack narrow-form">
      <PageHeading title={isResult ? t("receipt", locale) : t("paymentMethod", locale)} description={t("demoNotice", locale)} />
      <div className="persistent-demo-notice" role="note">
        <ShieldAlert size={18} aria-hidden="true" />
        <strong>{t("demoNotice", locale)}</strong>
        <span>{t("noTransactions", locale)}</span>
      </div>
      <FormState status={status} locale={locale} message={message}>
        <section className="card payment-card">
          <div className="payment-heading">
            <span className="payment-symbol">ETB</span>
            <div>
              <p className="eyebrow">{t("simulationOnly", locale)}</p>
              <h2>
                {isResult
                  ? outcome === "success"
                    ? t("success", locale)
                    : outcome === "pending"
                    ? t("pending", locale)
                    : outcome === "failure"
                    ? t("failure", locale)
                    : t("receipt", locale)
                  : t("telebirr", locale)}
              </h2>
            </div>
          </div>
          {booking ? (
            <dl className="summary-dl">
              <div>
                <dt>{t("venue", locale)}</dt>
                <dd>{venue?.name || "—"}</dd>
              </div>
              <div>
                <dt>{t("date", locale)}</dt>
                <dd>{formatDate(booking.eventDate, locale)}</dd>
              </div>
              <div>
                <dt>{t("bookingStatus", locale)}</dt>
                <dd>
                  <StatusBadge status={booking.status} locale={locale} />
                </dd>
              </div>
              <div>
                <dt>{t("depositDue", locale)}</dt>
                <dd>{formatETB(booking.deposit, locale)}</dd>
              </div>
            </dl>
          ) : (
            <p>{t("loadError", locale)}</p>
          )}
          {isResult && (
            <div
              className={`outcome-message ${
                outcome === "success" ? "success-message" : outcome === "failure" ? "error-message" : "pending-message"
              }`}
              role="status"
            >
              {outcome === "success" ? (
                <Check size={18} aria-hidden="true" />
              ) : outcome === "failure" ? (
                <X size={18} aria-hidden="true" />
              ) : (
                <Clock3 size={18} aria-hidden="true" />
              )}
              <p>{resultCopy || t("noTransactions", locale)}</p>
            </div>
          )}
          {isResult && (
            <p className="sample-stamp">
              {t("sampleReceipt", locale)} · {t("sample", locale)}
            </p>
          )}
          {!isResult && (
            <>
              <p className="field-help">
                {t("paymentSelect", locale)}:{" "}
                <StatusBadge
                  status={
                    demo.paymentOutcome === "success"
                      ? "Success"
                      : demo.paymentOutcome === "pending"
                      ? "Pending"
                      : "Failure"
                  }
                  locale={locale}
                />
              </p>
              <p className="muted">
                {t("noCredentials", locale)} {t("noTransactions", locale)}
              </p>
              <div className="form-actions">
                <Link className="btn btn-secondary" href={`/bookings/submitted?booking=${booking?.id || ""}`}>
                  {t("back", locale)}
                </Link>
                <button
                  type="button"
                  className="btn btn-primary"
                  data-tg-primary
                  onClick={simulate}
                  disabled={status === "loading" || !booking}
                >
                  {status === "loading" ? t("saving", locale) : t("payDeposit", locale)}{" "}
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </>
          )}
          {isResult && (
            <div className="form-actions">
              {outcome !== "success" && booking && (
                <button
                  className="btn btn-primary"
                  type="button"
                  data-tg-primary
                  onClick={() => router.push(`/payments/deposit?booking=${booking.id}`)}
                >
                  {t("retryPayment", locale)}
                </button>
              )}
              <Link className="btn btn-secondary" href="/my-event">
                {t("myEvent", locale)}
              </Link>
              <Link className="btn btn-secondary" href="/venues">
                {t("venues", locale)}
              </Link>
            </div>
          )}
        </section>
      </FormState>
      {isResult && resolvedPayment && (
        <section className="card receipt-card">
          <div className="receipt-header">
            <h2>{t("sampleReceipt", locale)}</h2>
            <span className="sample-stamp">{t("sample", locale)}</span>
          </div>
          <p>{t("demoNotice", locale)}</p>
          <dl className="summary-dl">
            <div>
              <dt>{t("booking", locale)}</dt>
              <dd>{booking?.id}</dd>
            </div>
            <div>
              <dt>{t("date", locale)}</dt>
              <dd>{booking ? formatDate(booking.eventDate, locale) : "—"}</dd>
            </div>
            <div>
              <dt>{t("paymentDate", locale)}</dt>
              <dd>{formatDate(resolvedPayment.date, locale)}</dd>
            </div>
            <div>
              <dt>{t("paymentStatus", locale)}</dt>
              <dd>
                <StatusBadge status={resolvedPayment.status} locale={locale} />
              </dd>
            </div>
            <div>
              <dt>{t("amount", locale)}</dt>
              <dd>{formatETB(resolvedPayment.amount, locale)}</dd>
            </div>
          </dl>
          <p className="small-note">{t("noTransactions", locale)}</p>
        </section>
      )}
    </div>
  );
}
