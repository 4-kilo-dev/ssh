"use client";

import React, { useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import { useSearchParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatETB } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { PageHeading } from "./shared";

export function PaymentScreen({ receiptOnly = false }: { receiptOnly?: boolean }) {
  const { locale } = useDemo();
  const params = useSearchParams();
  const bookingParam = params.get("booking") || "";
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");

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

  if (!checkoutLoaded) {
    return (
      <div className="page-stack narrow-form">
        <section className="card" style={{ padding: "32px", textAlign: "center" }}>
          <p className="muted">Loading checkout details...</p>
        </section>
      </div>
    );
  }

  if (!checkoutInfo) {
    return (
      <div className="page-stack narrow-form">
        <PageHeading title="Booking Deposit Checkout" description="Select a booking to complete payment." />
        <section className="card">
          <p className="muted">Booking checkout details could not be found.</p>
          <div className="form-actions">
            <Link className="btn btn-primary" href="/my-bookings">
              {t("myBookings", locale)}
            </Link>
            <Link className="btn btn-secondary" href="/my-payments">
              Payment History
            </Link>
          </div>
        </section>
      </div>
    );
  }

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
  const showReceiptView = receiptOnly && Boolean(latestServerPayment);

  return (
    <div className="page-stack narrow-form">
      <PageHeading
        title={createdServerPayment || showReceiptView ? t("receipt", locale) : "Booking Deposit Checkout"}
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

          {!showReceiptView && mode === "platform_collected" && settlement.receivingAccounts?.type === "platform" && (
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

          {!showReceiptView && mode === "direct_to_venue" && (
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

          {!showReceiptView && mode === "gateway_split" && (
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

          {createdServerPayment || showReceiptView ? (
            <div className="outcome-message pending-message" role="status" style={{ textAlign: "left", display: "grid", gap: "6px" }}>
              <strong>
                Reference Recorded: <code>{latestServerPayment.referenceCode}</code>
              </strong>
              <span>
                Amount: {formatETB(latestServerPayment.amountEtb, locale)} ·{" "}
                <StatusBadge
                  status={
                    latestServerPayment.status === "succeeded"
                      ? "Confirmed"
                      : latestServerPayment.status === "rejected"
                      ? "Declined"
                      : "Pending"
                  }
                  locale={locale}
                />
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

          {latestServerPayment && !createdServerPayment && !showReceiptView && (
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
