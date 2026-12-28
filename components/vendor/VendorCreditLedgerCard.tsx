"use client";

import React from "react";
import { formatETB } from "@/lib/format";

export function VendorCreditLedgerCard({
  ledger,
  locale,
}: {
  ledger: any[];
  locale: "en" | "am";
}) {
  return (
    <section className="adm-panel vnd-stack">
      <div className="adm-panel-head">
        <div>
          <h2 className="adm-panel-title">Credit Ledger History ({ledger.length})</h2>
          <p className="adm-panel-sub">Every grant, top-up, and commission deduction</p>
        </div>
      </div>

      {ledger.length === 0 ? (
        <p className="vnd-muted" style={{ margin: 0 }}>
          No credit wallet movements yet.
        </p>
      ) : (
        <div className="vnd-table-wrap">
          <table className="vnd-ledger-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Details</th>
                <th className="is-right">Amount</th>
                <th className="is-right">Balance After</th>
              </tr>
            </thead>
            <tbody>
              {ledger.map((entry) => {
                const amount = Number.isFinite(Number(entry.amountEtb))
                  ? Number(entry.amountEtb)
                  : 0;
                const isNeg = amount < 0;
                return (
                  <tr key={entry.id}>
                    <td className="vnd-tabular" style={{ whiteSpace: "nowrap" }}>
                      {new Date(entry.createdAt).toLocaleDateString()}
                    </td>
                    <td>
                      <span className="adm-pill adm-pill-neutral">
                        {String(entry.entryType).replace(/_/g, " ")}
                      </span>
                    </td>
                    <td>{entry.note || "Credit adjustment"}</td>
                    <td className={`is-right vnd-tabular ${isNeg ? "vnd-amt-neg" : "vnd-amt-pos"}`}>
                      {isNeg ? "" : "+"}
                      {formatETB(amount, locale)}
                    </td>
                    <td className="is-right vnd-tabular">
                      {formatETB(entry.balanceAfterEtb, locale)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
