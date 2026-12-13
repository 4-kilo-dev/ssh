"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavBase } from "@/lib/nav";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import { ReceiptText } from "lucide-react";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";
import { useDemo } from "@/lib/store";
import { formatETB } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { PageHeading } from "./shared";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";

export function CustomerPayments() {
  const { locale } = useDemo();
  const isWeb = useNavBase() === "";
  const [loading, setLoading] = useState(true);
  const [serverPayments, setServerPayments] = useState<any[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [disputingId, setDisputingId] = useState<string | null>(null);

  const loadPayments = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    fetch("/api/payments")
      .then(async (res) => {
        if (res.status === 401) return { payments: [] };
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load payments");
        return data;
      })
      .then((data) => {
        setServerPayments(Array.isArray(data.payments) ? data.payments : []);
      })
      .catch((err) => {
        if (!silent) setErrorMsg(err instanceof Error ? err.message : "Unable to load payments");
      })
      .finally(() => {
        if (!silent) setLoading(false);
      });
  }, []);

  useEffect(() => {
    loadPayments(false);
  }, [loadPayments]);

  useRealtimeSubscription(
    ["payments", "bookings", "inquiries"],
    () => loadPayments(true),
    { enabled: isWeb }
  );

  const handleDispute = async (paymentId: string) => {
    const reason = window.prompt(
      "Why are you escalating this transfer? (e.g. Sent ETB 50,000 via Telebirr 12 hours ago, provider hasn't confirmed)"
    );
    if (!reason || !reason.trim()) return;
    setDisputingId(paymentId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/payments/${paymentId}/dispute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit dispute");
      setStatusMsg("Dispute escalated to Yabota Operations Admin for verification.");
      loadPayments();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to escalate dispute");
    } finally {
      setDisputingId(null);
    }
  };

  return (
    <div className="page-stack">
      <PageHeading
        title="Payment history"
        description="Direct transfers reported to venues and vendors for your Yabota account."
      />
      {errorMsg && <div className="conflict-alert">{errorMsg}</div>}
      {statusMsg && <div className="success-message">{statusMsg}</div>}
      {loading ? (
        <LoadingSkeleton label="Loading payments…" rows={4} />
      ) : serverPayments.length === 0 ? (
        <section className="card empty-state payment-empty">
          <div className="payment-empty-icon" aria-hidden="true">
            <ReceiptText size={25} />
          </div>
          <div>
            <h2>No payment records yet</h2>
            <p>
              When you report a bank or Telebirr transfer to a venue or vendor, it will appear here.
            </p>
            <Link className="btn btn-primary" href="/my-bookings">
              View My Bookings
            </Link>
          </div>
        </section>
      ) : (
        <div className="stacked-list">
          {serverPayments.map((p) => {
            const checkoutHref = p.bookingId
              ? `/payments/deposit?booking=${p.bookingId}`
              : p.vendorInquiryId
              ? `/payments/deposit?vendorInquiry=${p.vendorInquiryId}`
              : null;

            return (
              <article className="card inquiry-row" key={p.id}>
                <div>
                  <p className="eyebrow">
                    {String(p.purpose || "").replace(/_/g, " ")} ·{" "}
                    {String(p.provider || "").toUpperCase()}
                  </p>
                  <h2>
                    {p.venueName || "Yabota Payment"} — {formatETB(p.amountEtb, locale)}
                  </h2>
                  <p>
                    Ref: <code>{p.referenceCode}</code> · {new Date(p.createdAt).toLocaleString()}
                    {p.agreedTotalEtb
                      ? ` · Total Agreed: ${formatETB(p.agreedTotalEtb, locale)}`
                      : ""}
                  </p>
                  {p.customerDisputedAt && (
                    <p className="small-note" style={{ color: "#92400e" }}>
                      Disputed &amp; escalated to Ops: {p.customerDisputeReason || "Pending Ops review"}
                    </p>
                  )}
                  {p.rejectionReason && (
                    <p className="field-error-text">Reason: {p.rejectionReason}</p>
                  )}
                </div>
                <div className="inquiry-row-side" style={{ display: "flex", flexDirection: "column", gap: "6px", alignItems: "flex-end" }}>
                  <StatusBadge
                    status={
                      p.status === "succeeded"
                        ? "Confirmed"
                        : p.status === "rejected"
                        ? "Declined"
                        : "Pending"
                    }
                    locale={locale}
                  />
                  {checkoutHref && (
                    <Link className="btn btn-secondary" href={checkoutHref}>
                      View Checkout
                    </Link>
                  )}
                  {p.receiptImageUrl && (
                    <ReceiptPreviewLink
                      url={p.receiptImageUrl}
                      label="View Receipt"
                      style={{ fontSize: "12px" }}
                    />
                  )}
                  {p.status === "pending_verification" && !p.customerDisputedAt && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={disputingId === p.id}
                      onClick={() => handleDispute(p.id)}
                      style={{ fontSize: "12px" }}
                    >
                      {disputingId === p.id ? "Escalating..." : "Dispute / Provider Hasn't Confirmed"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
