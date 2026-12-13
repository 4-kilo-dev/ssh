"use client";

import React, { useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowRight, Clock, RefreshCw, Upload } from "lucide-react";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";
import { useDemo } from "@/lib/store";
import { formatETB } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { StatusBadge } from "@/components/StatusBadge";
import { PageHeading } from "./shared";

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
  const [refreshingHold, setRefreshingHold] = useState(false);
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

        const agreed = Number(deal.agreedTotalEtb || deal.subtotalEtb || 0);
        if (agreed > 0) setAgreedTotalInput(String(agreed));

        const suggested =
          deal.depositRemainingEtb > 0
            ? deal.depositRemainingEtb
            : deal.totalRemainingEtb || deal.quotedDepositEtb || deal.depositRequiredEtb || agreed;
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

  const handleReceiptUpload = async (file: File) => {
    setUploadingReceipt(true);
    setStatus("idle");
    setMessage("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/uploads/receipt", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to upload receipt image");
      setReceiptImageUrl(data.url);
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

  const handleDispute = async (paymentId: string) => {
    const reason = window.prompt(
      "Why are you escalating this payment to Yabota Operations Admin?"
    );
    if (!reason || !reason.trim()) return;
    setDisputingId(paymentId);
    try {
      const res = await fetch(`/api/payments/${paymentId}/dispute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit dispute");
      setStatus("success");
      setMessage("Dispute submitted and escalated to Operations Admin.");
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
      <div className="page-stack narrow-form">
        <PageHeading title="Proceed to Payment" description="Select a booking or chat thread to report your transfer." />
        <section className="card">
          <p className="muted">Checkout details could not be found.</p>
          <div className="form-actions">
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
  const remainingBalanceEtb = Math.max(0, agreedTotalEtb - amountPaidEtb);
  const { settlement } = checkoutInfo;
  const accountsList: any[] = settlement.receivingAccounts?.accounts || [];
  const selectedAccount = accountsList.find((a) => a.id === selectedAccountId) || accountsList[0] || null;
  const latestServerPayment = createdServerPayment || checkoutInfo.existingPayments?.[0] || null;
  const showReceiptView = receiptOnly && Boolean(latestServerPayment);

  const holdExpiryMs = deal.checkoutHoldExpiresAt ? new Date(deal.checkoutHoldExpiresAt).getTime() : null;
  const holdMsRemaining = holdExpiryMs ? holdExpiryMs - nowMs : null;
  const holdExpired = holdMsRemaining !== null && holdMsRemaining <= 0;
  const backHref = isVendor ? `/my-inquiries/${deal.id}` : `/my-bookings/${deal.id}`;

  return (
    <div className="page-stack narrow-form">
      <PageHeading
        title={createdServerPayment || showReceiptView ? t("receipt", locale) : "Proceed to Direct Payment"}
        description={`Direct Transfer to ${settlement.receivingAccounts?.vendorName || deal.venueName || deal.vendorName || "Service Provider"}`}
      />
      <FormState status={status} locale={locale} message={message}>
        <section className="card payment-card" style={{ display: "grid", gap: "14px" }}>
          <div className="payment-heading">
            <span className="payment-symbol">ETB</span>
            <div>
              <p className="eyebrow">Direct Bank / Telebirr Payment Report</p>
              <h2>
                {isVendor
                  ? `${deal.vendorName} (${deal.vendorCategory})`
                  : deal.packageName || deal.venueName || "Venue Reservation"}
              </h2>
            </div>
          </div>

          {!createdServerPayment && !showReceiptView && holdExpiryMs && (
            <div
              className={holdExpired ? "conflict-alert" : "inline-notice"}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "10px",
                flexWrap: "wrap",
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <Clock size={15} />
                {holdExpired ? (
                  <strong>Your {holdMinutes}-minute checkout hold has expired. Refresh hold to continue paying safely.</strong>
                ) : (
                  <>
                    {holdMinutes}-Minute Slot Hold Active: Complete transfer &amp; submit receipt within{" "}
                    <strong style={{ fontSize: "15px" }}>{formatCountdown(holdMsRemaining!)}</strong>
                  </>
                )}
              </span>
              {holdExpired && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={refreshingHold}
                  onClick={handleRenewCheckoutHold}
                  style={{ fontSize: "12px", padding: "5px 10px" }}
                >
                  <RefreshCw size={12} /> {refreshingHold ? "Locking..." : `Refresh ${holdMinutes}m Hold`}
                </button>
              )}
            </div>
          )}

          <dl className="summary-dl">
            <div>
              <dt>Total Agreed Price</dt>
              <dd>{formatETB(agreedTotalEtb, locale)}</dd>
            </div>
            <div>
              <dt>Paid &amp; Confirmed</dt>
              <dd>{formatETB(amountPaidEtb, locale)}</dd>
            </div>
            <div>
              <dt>Remaining Balance</dt>
              <dd>
                <strong>
                  {formatETB(
                    Number(deal.totalRemainingEtb ?? remainingBalanceEtb),
                    locale
                  )}
                </strong>
              </dd>
            </div>
            <div>
              <dt>Min Allowed Price ({settlement.priceFloor?.minPriceFloorPct ?? (isVendor ? 70 : 80)}%)</dt>
              <dd>{formatETB(Number(settlement.priceFloor?.minAgreedTotalEtb || 1), locale)}</dd>
            </div>
          </dl>

          {!showReceiptView && (
            <div className="inline-notice" style={{ textAlign: "left", display: "grid", gap: "6px" }}>
              <strong>Service Provider Receiving Account Details</strong>
              {accountsList.length > 0 ? (
                <>
                  {accountsList.length > 1 && (
                    <select
                      className="field"
                      value={selectedAccount?.id || ""}
                      onChange={(e) => {
                        const acct = accountsList.find((a) => a.id === e.target.value);
                        setSelectedAccountId(e.target.value);
                        if (acct?.provider) setProvider(acct.provider);
                      }}
                    >
                      {accountsList.map((a) => (
                        <option key={a.id} value={a.id}>
                          {(a.bankName || a.provider.toUpperCase())} — {a.accountNumber} ({a.accountHolderName})
                        </option>
                      ))}
                    </select>
                  )}
                  {selectedAccount && (
                    <div style={{ padding: "8px 10px", background: "#fff", borderRadius: "6px", border: "1px solid var(--line)", fontSize: "13px" }}>
                      <div>
                        <strong>{selectedAccount.bankName || String(selectedAccount.provider).toUpperCase()}</strong>
                      </div>
                      <div>
                        Account Holder: <strong>{selectedAccount.accountHolderName}</strong>
                      </div>
                      <div>
                        Account / Phone Number: <code>{selectedAccount.accountNumber}</code>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <span style={{ color: "#b91c1c" }}>
                  <AlertTriangle size={14} style={{ display: "inline", marginRight: "4px" }} />
                  No receiving bank/Telebirr account configured for this provider yet.
                </span>
              )}
            </div>
          )}

          {createdServerPayment || showReceiptView ? (
            <div className="outcome-message pending-message" role="status" style={{ textAlign: "left", display: "grid", gap: "8px" }}>
              <strong>
                Transfer Reference Recorded: <code>{latestServerPayment.referenceCode}</code>
              </strong>
              <span>
                Sent Now: {formatETB(latestServerPayment.amountEtb, locale)} ·{" "}
                {latestServerPayment.agreedTotalEtb
                  ? `Agreed Total: ${formatETB(latestServerPayment.agreedTotalEtb, locale)} · `
                  : ""}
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
              {latestServerPayment.verificationDueAt && latestServerPayment.status === "pending_verification" && (
                <span className="small-note">
                  Provider has until {new Date(latestServerPayment.verificationDueAt).toLocaleString()} (24h SLA) to click
                  Confirm Paid before Operations Admin escalates.
                </span>
              )}
              {latestServerPayment.receiptImageUrl && (
                <ReceiptPreviewLink
                  url={latestServerPayment.receiptImageUrl}
                  label="View Uploaded Receipt Image"
                  style={{ fontSize: "12px" }}
                />
              )}
              <div className="form-actions" style={{ marginTop: "6px" }}>
                <Link className="btn btn-primary" href="/my-payments">
                  View Payment History
                </Link>
                <Link className="btn btn-secondary" href={backHref}>
                  {isVendor ? "Back to Chat" : "Back to Booking"}
                </Link>
                {latestServerPayment.status === "pending_verification" && !latestServerPayment.customerDisputedAt && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={disputingId === latestServerPayment.id}
                    onClick={() => handleDispute(latestServerPayment.id)}
                  >
                    {disputingId === latestServerPayment.id ? "Escalating..." : "Dispute / Provider Hasn't Confirmed"}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={submitRealPayment} style={{ display: "grid", gap: "10px" }}>
              <label className="label" htmlFor="pay-provider">
                Transfer Method
              </label>
              <select
                id="pay-provider"
                className="field"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
              >
                <option value="cbe">CBE Bank Transfer</option>
                <option value="telebirr">Telebirr</option>
                <option value="awash">Awash Bank</option>
                <option value="abyssinia">Bank of Abyssinia</option>
                <option value="dashen">Dashen Bank</option>
                <option value="other_bank">Other Bank</option>
              </select>

              <label className="label" htmlFor="pay-agreed-total">
                Total Agreed Price (ETB) — Min {formatETB(settlement.priceFloor?.minAgreedTotalEtb || 1, locale)}
              </label>
              <input
                id="pay-agreed-total"
                className="field"
                type="number"
                min={settlement.priceFloor?.minAgreedTotalEtb || 1}
                value={agreedTotalInput}
                onChange={(e) => setAgreedTotalInput(e.target.value)}
                required
              />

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

              <label className="label" htmlFor="pay-ref">
                Transaction Reference Number (optional)
              </label>
              <input
                id="pay-ref"
                className="field"
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                placeholder="e.g. FT26330ABC12 or Telebirr Txn ID"
              />

              <label className="label">Receipt Screenshot *</label>
              <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
                <label className="btn btn-secondary" style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <Upload size={14} />
                  {uploadingReceipt ? "Uploading..." : receiptImageUrl ? "Receipt Uploaded ✓" : "Upload Receipt Photo *"}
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
                {receiptImageUrl && (
                  <ReceiptPreviewLink
                    url={receiptImageUrl}
                    label="Preview Uploaded Receipt"
                    style={{ fontSize: "12px" }}
                  />
                )}
              </div>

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

              <div className="form-actions">
                <Link className="btn btn-secondary" href={backHref}>
                  Back
                </Link>
                <button
                  type="submit"
                  className="btn btn-primary"
                  data-tg-primary
                  disabled={status === "loading" || uploadingReceipt || accountsList.length === 0 || !receiptImageUrl}
                >
                  {status === "loading" ? t("saving", locale) : "Submit Transfer Reference"}{" "}
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </form>
          )}
        </section>
      </FormState>
    </div>
  );
}
