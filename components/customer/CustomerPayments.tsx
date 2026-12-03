"use client";

import React, { useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import { ReceiptText } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatETB } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { PageHeading } from "./shared";

export function CustomerPayments() {
  const { locale } = useDemo();
  const [loading, setLoading] = useState(true);
  const [serverPayments, setServerPayments] = useState<any[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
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
      .catch((err) => setErrorMsg(err instanceof Error ? err.message : "Unable to load payments"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="page-stack">
      <PageHeading
        title="Payment history"
        description="Transfers and split checkouts recorded for your Yabota account."
      />
      {errorMsg && <div className="conflict-alert">{errorMsg}</div>}
      {loading ? (
        <section className="card">
          <p>Loading payments...</p>
        </section>
      ) : serverPayments.length === 0 ? (
        <section className="card empty-state payment-empty">
          <div className="payment-empty-icon" aria-hidden="true"><ReceiptText size={25} /></div>
          <div>
            <h2>No payment records yet</h2>
            <p>When you submit a Telebirr/CBE deposit reference or split checkout for a booking, it will appear here.</p>
            <Link className="btn btn-primary" href="/my-bookings">View My Bookings</Link>
          </div>
        </section>
      ) : (
        <div className="stacked-list">
          {serverPayments.map((p) => (
            <article className="card inquiry-row" key={p.id}>
              <div>
                <p className="eyebrow">
                  {p.purpose?.replace("_", " ")} · {p.settlementMode?.replace(/_/g, " ")} ·{" "}
                  {p.provider?.toUpperCase()}
                </p>
                <h2>
                  {p.venueName || "Yabota Payment"} — {formatETB(p.amountEtb, locale)}
                </h2>
                <p>
                  Ref: <code>{p.referenceCode}</code> · {new Date(p.createdAt).toLocaleString()}
                </p>
                {p.rejectionReason && <p className="field-error-text">Reason: {p.rejectionReason}</p>}
              </div>
              <div className="inquiry-row-side">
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
                {p.bookingId && (
                  <Link className="btn btn-secondary" href={`/payments/deposit?booking=${p.bookingId}`}>
                    View Checkout
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
