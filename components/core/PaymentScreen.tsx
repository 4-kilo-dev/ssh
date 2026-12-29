"use client";

import "@/app/styles/checkout-flow.css";
import React, { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  RefreshCw,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Link } from "@/lib/nav";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";
import { useDemo } from "@/lib/store";
import { formatETB } from "@/lib/format";
import { PAYMENT_PROVIDERS, uploadReceiptFile } from "@/lib/client-payments";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { StatusBadge } from "@/components/StatusBadge";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function PaymentScreen({ receiptOnly = false }: { receiptOnly?: boolean }) {
  const { locale } = useDemo();
  const params = useSearchParams();
  const bookingParam = params.get("booking") || "";
  const vendorInquiryParam = params.get("vendorInquiry") || "";
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");

  const [checkoutInfo, setCheckoutInfo] = useState<any>(null);
  const [checkoutLoaded, setCheckoutLoaded] = useState(false);

  const [provider, setProvider] = useState("telebirr");
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [agreedTotalInput, setAgreedTotalInput] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [referenceCode, setReferenceCode] = useState("");
  const [receiptImageUrl, setReceiptImageUrl] = useState<string | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [receiptNote, setReceiptNote] = useState("");
  const [createdServerPayment, setCreatedServerPayment] = useState<any>(null);
  const [disputingId, setDisputingId] = useState<string | null>(null);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState("");
  const [refreshingHold, setRefreshingHold] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const loadCheckout = async () => {
    const isBooking = UUID_RE.test(bookingParam);
    const isVendorInq = UUID_RE.test(vendorInquiryParam);
    if (!isBooking && !isVendorInq) {
      setCheckoutLoaded(true);
      return;
    }

    try {
      const url = isVendorInq
        ? `/api/payments/checkout-info?vendorInquiryId=${encodeURIComponent(vendorInquiryParam)}`
        : `/api/payments/checkout-info?bookingId=${encodeURIComponent(bookingParam)}`;
      const res = await fetch(url);
      const data = res.ok ? await res.json() : null;
      if (data && data.settlement && (data.booking || data.vendorInquiry)) {
        setCheckoutInfo(data);
        const deal = data.booking || data.vendorInquiry;
        const accts: any[] = data.settlement.receivingAccounts?.accounts || [];
        const primary = accts.find((a) => a.isPrimary) || accts[0];
        if (primary) {
          setSelectedAccountId(primary.id);
          if (primary.provider) setProvider(primary.provider);
        }

        const minFloorEtb = Number(data.settlement.priceFloor?.minAgreedTotalEtb || 1);
        const quotedTotal = Number(deal.quotedTotalEtb || 0);
        const quotedDeposit = Number(deal.quotedDepositEtb || 0);
        const paid = Number(deal.amountPaidEtb || 0);
        const agreed =
          paid === 0 && quotedTotal >= minFloorEtb
            ? quotedTotal
            : Number(deal.agreedTotalEtb || deal.subtotalEtb || 0);
        if (agreed > 0) setAgreedTotalInput(String(agreed));

        const suggested =
          paid === 0 && quotedDeposit > 0
            ? quotedDeposit
            : deal.depositRemainingEtb > 0
              ? deal.depositRemainingEtb
              : deal.totalRemainingEtb || deal.depositRequiredEtb || agreed;
        if (suggested > 0) setAmountInput(String(suggested));
      }
    } catch {
      // handled cleanly by !checkoutInfo
    } finally {
      setCheckoutLoaded(true);
    }
  };

  useEffect(() => {
    setCheckoutLoaded(false);
    loadCheckout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingParam, vendorInquiryParam]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const copyText = async (text: string, target: "account" | "ref") => {
    try {
      await navigator.clipboard.writeText(text);
      if (target === "account") {
        setCopiedAccount(true);
        window.setTimeout(() => setCopiedAccount(false), 2000);
      } else {
        setCopiedRef(true);
        window.setTimeout(() => setCopiedRef(false), 2000);
      }
    } catch {
      if (target === "account") setCopiedAccount(false);
      else setCopiedRef(false);
    }
  };

  const handleReceiptUpload = async (file: File) => {
    setUploadingReceipt(true);
    setStatus("idle");
    setMessage("");
    try {
      const url = await uploadReceiptFile(file);
      setReceiptImageUrl(url);
    } catch (err: any) {
      setStatus("error");
      setMessage(err.message || "Failed to upload receipt image");
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleRenewCheckoutHold = async () => {
    if (!checkoutInfo) return;
    setRefreshingHold(true);
    setStatus("idle");
    setMessage("");
    try {
      const isVendor = checkoutInfo.partnerType === "vendor";
      const res = await fetch("/api/payments/checkout-hold", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isVendor
            ? { partnerType: "vendor", vendorInquiryId: checkoutInfo.vendorInquiry.id }
            : { partnerType: "venue", bookingId: checkoutInfo.booking.id }
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not place checkout hold");
      await loadCheckout();
      setStatus("success");
      setMessage(`${checkoutInfo.holdMinutes ?? 30}-minute checkout hold refreshed!`);
    } catch (err: any) {
      setStatus("error");
      setMessage(err.message || "Could not refresh hold");
    } finally {
      setRefreshingHold(false);
    }
  };

  const handleDisputeSubmit = async (paymentId: string) => {
    if (!disputeReason.trim()) return;
    setDisputingId(paymentId);
    setStatus("idle");
    setMessage("");
    try {
      const res = await fetch(`/api/payments/${paymentId}/dispute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: disputeReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit dispute");
      setDisputeOpen(false);
      setDisputeReason("");
      setStatus("success");
      setMessage("Dispute submitted and escalated to Addis Gathering Operations.");
      await loadCheckout();
    } catch (err: any) {
      setStatus("error");
      setMessage(err.message || "Failed to submit dispute");
    } finally {
      setDisputingId(null);
    }
  };

  async function submitRealPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!checkoutInfo) return;
    const isVendor = checkoutInfo.partnerType === "vendor";
    const deal = checkoutInfo.booking || checkoutInfo.vendorInquiry;
    const minFloorEtb = checkoutInfo.settlement.priceFloor?.minAgreedTotalEtb ?? 1;
    const parsedAgreed = Number(agreedTotalInput);
    const parsedAmount = Number(amountInput);

    if (!Number.isInteger(parsedAgreed) || parsedAgreed < minFloorEtb) {
      setStatus("error");
      setMessage(
        `Total Agreed Price must be at least ETB ${minFloorEtb.toLocaleString()} (${checkoutInfo.settlement.priceFloor?.minPriceFloorPct ?? (isVendor ? 70 : 80)}% price floor).`
      );
      return;
    }
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      setStatus("error");
      setMessage("Enter a valid whole-Birr amount sent now.");
      return;
    }
    if (!receiptImageUrl) {
      setStatus("error");
      setMessage("Upload a receipt screenshot before submitting your transfer.");
      return;
    }

    setStatus("loading");
    setMessage("");
    try {
      const purpose = isVendor
        ? "vendor_deal_payment"
        : Number(deal.amountPaidEtb || 0) > 0
          ? "booking_balance"
          : "booking_deposit";

      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose,
          provider,
          bookingId: isVendor ? undefined : deal.id,
          vendorInquiryId: isVendor ? deal.id : undefined,
          receivingAccountId: selectedAccountId || undefined,
          agreedTotalEtb: parsedAgreed,
          amountEtb: parsedAmount,
          referenceCode: referenceCode.trim(),
          receiptImageUrl,
          receiptNote: receiptNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit payment report");
      setCreatedServerPayment(data.payment);
      setStatus("success");
      setMessage(
        "Transfer reference submitted to the service provider. They have 24 hours to verify and click Confirm Paid."
      );
      await loadCheckout();
    } catch (err: unknown) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Payment submission failed");
    }
  }

  if (!checkoutLoaded) {
    return <LoadingSkeleton label="Loading checkout details…" rows={6} />;
  }

  if (!checkoutInfo) {
    return (
      <div className="chk-page">
        <section className="chk-receipt-card">
          <div className="chk-receipt-icon is-warning" aria-hidden="true">
            <AlertTriangle size={26} />
          </div>
          <h1>Checkout unavailable</h1>
          <p>Select a booking or inquiry thread to report your bank or Telebirr transfer.</p>
          <div className="chk-receipt-actions">
            <Link className="btn btn-primary" href="/my-bookings">
              {t("myBookings", locale)}
            </Link>
            <Link className="btn btn-secondary" href="/my-inquiries">
              My Inquiries
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const isVendor = checkoutInfo.partnerType === "vendor";
  const deal = checkoutInfo.booking || checkoutInfo.vendorInquiry;
  const holdMinutes = Number(checkoutInfo.holdMinutes ?? 30);
  const agreedTotalEtb = Number(deal.agreedTotalEtb ?? deal.subtotalEtb ?? 0);
  const amountPaidEtb = Number(deal.amountPaidEtb ?? 0);
  const remainingBalanceEtb = Number(
    deal.totalRemainingEtb ?? Math.max(0, agreedTotalEtb - amountPaidEtb)
  );
  const depositRemainingEtb = Number(deal.depositRemainingEtb ?? 0);
  const quotedDepositEtb = Number(deal.quotedDepositEtb ?? 0);
  const effectiveDepositBtn =
    amountPaidEtb === 0 && quotedDepositEtb > 0 ? quotedDepositEtb : depositRemainingEtb;
  const minFloorEtb = Number(checkoutInfo.settlement.priceFloor?.minAgreedTotalEtb || 1);
  const floorPct = checkoutInfo.settlement.priceFloor?.minPriceFloorPct ?? (isVendor ? 70 : 80);

  const { settlement } = checkoutInfo;
  const accountsList: any[] = settlement.receivingAccounts?.accounts || [];
  const selectedAccount = accountsList.find((a) => a.id === selectedAccountId) || accountsList[0] || null;
  const latestServerPayment = createdServerPayment || checkoutInfo.existingPayments?.[0] || null;
  const showReceiptView = receiptOnly && Boolean(latestServerPayment);
  const isSubmitted = Boolean(createdServerPayment || showReceiptView);

  const holdExpiryMs = deal.checkoutHoldExpiresAt ? new Date(deal.checkoutHoldExpiresAt).getTime() : null;
  const holdMsRemaining = holdExpiryMs ? holdExpiryMs - nowMs : null;
  const holdExpired = holdMsRemaining !== null && holdMsRemaining <= 0;
  const backHref = isVendor ? `/my-inquiries/${deal.id}` : `/my-bookings/${deal.id}`;
  const providerDisplayName =
    settlement.receivingAccounts?.vendorName || deal.venueName || deal.vendorName || "Service Provider";
  const dealTitle = isVendor
    ? `${deal.vendorName} (${deal.vendorCategory})`
    : deal.packageName || deal.venueName || "Venue Reservation";

  const enteredAmountNum = Math.max(0, Number(amountInput) || 0);
  const estimatedAfterConfirm = Math.max(0, remainingBalanceEtb - enteredAmountNum);

  const receiptIconTone =
    latestServerPayment?.status === "succeeded"
      ? "is-success"
      : latestServerPayment?.status === "rejected"
        ? "is-danger"
        : "is-warning";

  return (
    <div className="chk-page">
      <div className="chk-breadcrumbs">
        <Link href={backHref}>{isVendor ? "Inquiry Chat" : "Booking Details"}</Link>
        <span aria-hidden="true">/</span>
        <span>{isSubmitted ? t("receipt", locale) : "Direct Payment"}</span>
      </div>

      <header className="chk-head">
        <div className="chk-head-copy">
          <h1>{isSubmitted ? t("receipt", locale) : "Direct Payment"}</h1>
          <p>Direct transfer to {providerDisplayName}</p>
        </div>
      </header>

      <div className="chk-steps" aria-label="Payment progress">
        <span className={`chk-step ${isSubmitted ? "is-done" : "is-active"}`}>
          <span className="chk-step-num">{isSubmitted ? <Check size={13} /> : "1"}</span>
          <span>Transfer Funds</span>
        </span>
        <span className="chk-step-sep" aria-hidden="true" />
        <span className={`chk-step ${isSubmitted ? "is-done" : receiptImageUrl ? "is-active" : ""}`}>
          <span className="chk-step-num">{isSubmitted ? <Check size={13} /> : "2"}</span>
          <span>Submit Receipt</span>
        </span>
        <span className="chk-step-sep" aria-hidden="true" />
        <span className={`chk-step ${isSubmitted ? "is-active" : ""}`}>
          <span className="chk-step-num">3</span>
          <span>Provider Verifies</span>
        </span>
      </div>

      {!isSubmitted && holdExpiryMs && (
        <div className={`chk-hold-banner ${holdExpired ? "is-expired" : "is-active"}`}>
          <span className="chk-hold-copy">
            <Clock size={16} aria-hidden="true" />
            {holdExpired ? (
              <strong>
                Your {holdMinutes}-minute checkout hold has expired. Refresh hold to continue safely.
              </strong>
            ) : (
              <span>
                {holdMinutes}-minute slot hold active — submit your receipt within{" "}
                <strong className="chk-hold-timer">{formatCountdown(holdMsRemaining!)}</strong>
              </span>
            )}
          </span>
          {holdExpired && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={refreshingHold}
              onClick={handleRenewCheckoutHold}
              style={{ fontSize: "12.5px", padding: "6px 12px" }}
            >
              <RefreshCw size={13} aria-hidden="true" />
              {refreshingHold ? "Locking…" : `Refresh ${holdMinutes}m Hold`}
            </button>
          )}
        </div>
      )}

      <div className="chk-layout">
        <div className="chk-main-stack">
          <FormState status={status} locale={locale} message={message}>
            {isSubmitted && latestServerPayment ? (
              <section className="chk-receipt-card is-inline" role="status">
                <div className="chk-receipt-head-inline">
                  <div className={`chk-receipt-icon ${receiptIconTone}`} aria-hidden="true">
                    {latestServerPayment.status === "succeeded" ? (
                      <CheckCircle2 size={26} />
                    ) : latestServerPayment.status === "rejected" ? (
                      <AlertTriangle size={26} />
                    ) : (
                      <Clock size={26} />
                    )}
                  </div>
                  <div>
                    <p className="eyebrow">Transfer receipt</p>
                    <h2>
                      {latestServerPayment.status === "succeeded"
                        ? "Payment confirmed"
                        : latestServerPayment.status === "rejected"
                          ? "Payment declined"
                          : "Awaiting provider verification"}
                    </h2>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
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
                  {latestServerPayment.referenceCode && (
                    <span className="chk-ref-pill">
                      <span>Ref: {latestServerPayment.referenceCode}</span>
                      <button
                        type="button"
                        className="chk-copy-btn"
                        onClick={() => copyText(latestServerPayment.referenceCode, "ref")}
                        aria-label="Copy transfer reference"
                      >
                        {copiedRef ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                        {copiedRef ? "Copied" : "Copy"}
                      </button>
                    </span>
                  )}
                </div>

                <dl className="chk-ledger chk-receipt-ledger">
                  <div className="chk-ledger-row">
                    <dt>Sent now</dt>
                    <dd>{formatETB(latestServerPayment.amountEtb, locale)}</dd>
                  </div>
                  {latestServerPayment.agreedTotalEtb ? (
                    <div className="chk-ledger-row">
                      <dt>Agreed total</dt>
                      <dd>{formatETB(latestServerPayment.agreedTotalEtb, locale)}</dd>
                    </div>
                  ) : null}
                  {latestServerPayment.provider && (
                    <div className="chk-ledger-row is-text">
                      <dt>Method</dt>
                      <dd>{String(latestServerPayment.provider).toUpperCase()}</dd>
                    </div>
                  )}
                  {latestServerPayment.verificationDueAt &&
                    latestServerPayment.status === "pending_verification" && (
                      <div className="chk-ledger-row is-text">
                        <dt>Verification SLA</dt>
                        <dd>
                          By {new Date(latestServerPayment.verificationDueAt).toLocaleString()} (24h)
                        </dd>
                      </div>
                    )}
                </dl>

                {latestServerPayment.receiptImageUrl && (
                  <ReceiptPreviewLink
                    url={latestServerPayment.receiptImageUrl}
                    label="View Uploaded Receipt Image"
                    style={{ fontSize: "13px" }}
                  />
                )}

                <div className="chk-receipt-actions">
                  <Link className="btn btn-primary" href="/my-payments">
                    View Payment History
                  </Link>
                  <Link className="btn btn-secondary" href={backHref}>
                    {isVendor ? "Back to Chat" : "Back to Booking"}
                  </Link>
                  {latestServerPayment.status === "pending_verification" &&
                    !latestServerPayment.customerDisputedAt &&
                    !disputeOpen && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setDisputeOpen(true)}
                      >
                        Report an issue / Dispute
                      </button>
                    )}
                </div>

                {disputeOpen && (
                  <div className="chk-dispute-box">
                    <label htmlFor="chk-dispute-reason">
                      Why are you escalating this payment to Addis Gathering Operations?
                    </label>
                    <textarea
                      id="chk-dispute-reason"
                      className="field textarea"
                      value={disputeReason}
                      onChange={(e) => setDisputeReason(e.target.value)}
                      placeholder="Describe the issue (e.g., transfer sent over 24h ago with no confirmation)…"
                    />
                    <div className="chk-dispute-actions">
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={disputingId === latestServerPayment.id || !disputeReason.trim()}
                        onClick={() => handleDisputeSubmit(latestServerPayment.id)}
                      >
                        {disputingId === latestServerPayment.id ? "Escalating…" : "Submit Dispute"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          setDisputeOpen(false);
                          setDisputeReason("");
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </section>
            ) : (
              <>
                <section className="chk-card">
                  <div className="chk-section-head">
                    <h2>1. Send transfer to service provider</h2>
                    <p>Transfer directly using your bank app or Telebirr, then upload the receipt below.</p>
                  </div>

                  {accountsList.length > 0 ? (
                    <>
                      {accountsList.length > 1 && (
                        <div className="chk-acct-list" role="radiogroup" aria-label="Receiving accounts">
                          {accountsList.map((acct) => {
                            const isSelected = selectedAccount?.id === acct.id;
                            return (
                              <button
                                key={acct.id}
                                type="button"
                                role="radio"
                                aria-checked={isSelected}
                                className={`chk-acct-card ${isSelected ? "is-active" : ""}`}
                                onClick={() => {
                                  setSelectedAccountId(acct.id);
                                  if (acct.provider) setProvider(acct.provider);
                                }}
                              >
                                <span className="chk-acct-card-copy">
                                  <strong>{acct.bankName || String(acct.provider).toUpperCase()}</strong>
                                  <span>{acct.accountHolderName}</span>
                                </span>
                                <span className="chk-pkg-check" aria-hidden="true">
                                  {isSelected && <Check size={12} />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {selectedAccount && (
                        <div className="chk-acct-detail">
                          <div className="chk-acct-detail-row">
                            <div>
                              <span className="chk-acct-label">Bank / Provider</span>
                              <div style={{ fontWeight: 700, fontSize: "15px", color: "var(--ink)" }}>
                                {selectedAccount.bankName || String(selectedAccount.provider).toUpperCase()}
                              </div>
                            </div>
                            <div style={{ textAlign: "right" }}>
                              <span className="chk-acct-label">Account Holder</span>
                              <div style={{ fontWeight: 650, fontSize: "14px", color: "var(--ink)" }}>
                                {selectedAccount.accountHolderName}
                              </div>
                            </div>
                          </div>

                          <div
                            className="chk-acct-detail-row"
                            style={{ paddingTop: "10px", borderTop: "1px solid var(--line)" }}
                          >
                            <div>
                              <span className="chk-acct-label">Account / Phone Number</span>
                              <div className="chk-acct-number">{selectedAccount.accountNumber}</div>
                            </div>
                            <button
                              type="button"
                              className="chk-copy-btn"
                              onClick={() => copyText(selectedAccount.accountNumber, "account")}
                            >
                              {copiedAccount ? (
                                <Check size={13} aria-hidden="true" />
                              ) : (
                                <Copy size={13} aria-hidden="true" />
                              )}
                              {copiedAccount ? "Copied" : "Copy number"}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="chk-acct-missing" role="alert">
                      <AlertTriangle size={16} aria-hidden="true" />
                      <span>No receiving bank or Telebirr account is configured for this provider yet.</span>
                    </div>
                  )}
                </section>

                <form className="chk-card" onSubmit={submitRealPayment} noValidate>
                  <div className="chk-section-head">
                    <h2>2. Report transfer &amp; upload receipt</h2>
                    <p>Your provider verifies the screenshot and confirms your booking within 24 hours.</p>
                  </div>

                  <div className="chk-field-grid">
                    <div className="chk-field-full">
                      <label className="label" htmlFor="pay-provider">
                        Transfer Method
                      </label>
                      <select
                        id="pay-provider"
                        className="field"
                        value={provider}
                        onChange={(e) => setProvider(e.target.value)}
                      >
                        {PAYMENT_PROVIDERS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="label" htmlFor="pay-agreed-total">
                        Total Agreed Price (ETB)
                      </label>
                      <input
                        id="pay-agreed-total"
                        className="field"
                        type="number"
                        min={minFloorEtb}
                        value={agreedTotalInput}
                        onChange={(e) => setAgreedTotalInput(e.target.value)}
                        required
                      />
                      <p className="chk-field-hint">
                        Min allowed: {formatETB(minFloorEtb, locale)} ({floorPct}% floor)
                      </p>
                    </div>

                    <div>
                      <label className="label" htmlFor="pay-amount-etb">
                        Money Sent Now (ETB)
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
                      {(effectiveDepositBtn > 0 || remainingBalanceEtb > 0) && (
                        <div className="chk-quick-amounts">
                          {effectiveDepositBtn > 0 && (
                            <button
                              type="button"
                              className="chk-quick-pill"
                              onClick={() => setAmountInput(String(effectiveDepositBtn))}
                            >
                              Deposit: {formatETB(effectiveDepositBtn, locale)}
                            </button>
                          )}
                          {remainingBalanceEtb > 0 && remainingBalanceEtb !== effectiveDepositBtn && (
                            <button
                              type="button"
                              className="chk-quick-pill"
                              onClick={() => setAmountInput(String(remainingBalanceEtb))}
                            >
                              Full balance: {formatETB(remainingBalanceEtb, locale)}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="label" htmlFor="pay-ref">
                        Transaction Reference (optional)
                      </label>
                      <input
                        id="pay-ref"
                        className="field"
                        value={referenceCode}
                        onChange={(e) => setReferenceCode(e.target.value)}
                        placeholder="e.g. FT26330ABC12 or Telebirr ID"
                      />
                    </div>

                    <div>
                      <label className="label" htmlFor="pay-note">
                        Note (optional)
                      </label>
                      <input
                        id="pay-note"
                        className="field"
                        value={receiptNote}
                        onChange={(e) => setReceiptNote(e.target.value)}
                        placeholder="Sender name or branch"
                      />
                    </div>
                  </div>

                  <div>
                    <span className="label">Receipt Screenshot *</span>
                    <div className={`chk-upload-zone ${receiptImageUrl ? "is-uploaded" : ""}`}>
                      <div className="chk-upload-copy">
                        <span className="chk-upload-icon" aria-hidden="true">
                          {receiptImageUrl ? <CheckCircle2 size={20} /> : <Upload size={20} />}
                        </span>
                        <div>
                          <strong>
                            {uploadingReceipt
                              ? "Uploading receipt…"
                              : receiptImageUrl
                                ? "Receipt uploaded"
                                : "Upload transfer screenshot or PDF"}
                          </strong>
                          <span>
                            {receiptImageUrl
                              ? "Ready to submit with your payment report."
                              : "Accepted: PNG, JPG, or PDF screenshot from your bank app."}
                          </span>
                        </div>
                      </div>
                      <div className="chk-upload-actions">
                        {receiptImageUrl && (
                          <ReceiptPreviewLink
                            url={receiptImageUrl}
                            label="Preview"
                            style={{ fontSize: "12.5px" }}
                          />
                        )}
                        <label className="btn btn-secondary chk-upload-trigger">
                          <Upload size={14} aria-hidden="true" />
                          {uploadingReceipt
                            ? "Uploading…"
                            : receiptImageUrl
                              ? "Replace"
                              : "Choose file"}
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            hidden
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleReceiptUpload(f);
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  <div className="chk-actions">
                    <Link className="btn btn-secondary" href={backHref}>
                      Back
                    </Link>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      data-tg-primary
                      disabled={
                        status === "loading" ||
                        uploadingReceipt ||
                        accountsList.length === 0 ||
                        !receiptImageUrl
                      }
                    >
                      {status === "loading" ? t("saving", locale) : "Submit Transfer Reference"}{" "}
                      <ArrowRight size={16} aria-hidden="true" />
                    </button>
                  </div>
                </form>
              </>
            )}
          </FormState>
        </div>

        <aside className="chk-summary" aria-label="Payment summary">
          <div className="chk-summary-head">
            <span className="chk-summary-pill">
              <ShieldCheck size={12} aria-hidden="true" />
              Direct transfer
            </span>
            <h2>{dealTitle}</h2>
            <p className="chk-summary-loc">{providerDisplayName}</p>
          </div>

          <dl className="chk-ledger">
            <div className="chk-ledger-row">
              <dt>Total agreed price</dt>
              <dd>{formatETB(agreedTotalEtb, locale)}</dd>
            </div>
            <div className="chk-ledger-row">
              <dt>Paid &amp; confirmed</dt>
              <dd>{formatETB(amountPaidEtb, locale)}</dd>
            </div>
            <div className="chk-ledger-row is-total">
              <dt>Remaining balance</dt>
              <dd>{formatETB(remainingBalanceEtb, locale)}</dd>
            </div>
            <div className="chk-ledger-row">
              <dt>Min allowed ({floorPct}%)</dt>
              <dd>{formatETB(minFloorEtb, locale)}</dd>
            </div>
          </dl>

          {!isSubmitted && enteredAmountNum > 0 && (
            <dl className="chk-ledger">
              <div className="chk-ledger-row">
                <dt>Submitting now</dt>
                <dd>{formatETB(enteredAmountNum, locale)}</dd>
              </div>
              <div className="chk-ledger-row">
                <dt>Balance after confirm</dt>
                <dd>{formatETB(estimatedAfterConfirm, locale)}</dd>
              </div>
            </dl>
          )}

          <p className="chk-summary-note">
            24-hour provider verification SLA. Direct phone and email unlock automatically once your payment is confirmed.
          </p>
        </aside>
      </div>
    </div>
  );
}
