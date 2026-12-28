"use client";

import React, { useState } from "react";
import { Landmark, Plus, Trash2 } from "lucide-react";
import { PAYMENT_PROVIDERS } from "@/lib/client-payments";

interface VendorReceivingAccountsCardProps {
  vendorId: string | null;
  accounts: any[];
  onSaved: () => Promise<void>;
  onFeedback: (msg: { type: "error" | "success"; text: string } | null) => void;
}

export function VendorReceivingAccountsCard({
  vendorId,
  accounts,
  onSaved,
  onFeedback,
}: VendorReceivingAccountsCardProps) {
  const [acctProvider, setAcctProvider] = useState("telebirr");
  const [bankName, setBankName] = useState("");
  const [holderName, setHolderName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [savingAccount, setSavingAccount] = useState(false);

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holderName.trim() || !accountNumber.trim() || !vendorId) return;
    setSavingAccount(true);
    onFeedback(null);
    try {
      const res = await fetch("/api/receiving-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partnerType: "vendor",
          partnerId: vendorId,
          provider: acctProvider,
          bankName: acctProvider === "other_bank" ? bankName.trim() || "Bank" : null,
          accountHolderName: holderName.trim(),
          accountNumber: accountNumber.trim(),
          isPrimary: accounts.length === 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add receiving account");
      setHolderName("");
      setAccountNumber("");
      setBankName("");
      onFeedback({
        type: "success",
        text: "Receiving account saved for direct customer transfers.",
      });
      await onSaved();
    } catch (err: any) {
      onFeedback({ type: "error", text: err.message });
    } finally {
      setSavingAccount(false);
    }
  };

  const handleDeleteAccount = async (accountId: string) => {
    onFeedback(null);
    try {
      const res = await fetch(`/api/receiving-accounts/${accountId}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete receiving account");
      onFeedback({ type: "success", text: "Receiving account removed." });
      await onSaved();
    } catch (err: any) {
      onFeedback({ type: "error", text: err.message });
    }
  };

  return (
    <section className="adm-col-6 adm-panel vnd-stack">
      <div className="adm-panel-head">
        <div>
          <h2 className="adm-panel-title">
            <Landmark size={16} style={{ color: "var(--adm-accent)" }} aria-hidden="true" />
            Receiving Accounts ({accounts.length})
          </h2>
          <p className="adm-panel-sub">Where customers send your direct transfers</p>
        </div>
      </div>

      {accounts.length > 0 && (
        <div className="vnd-acct-list">
          {accounts.map((a) => (
            <div key={a.id} className="vnd-acct-row">
              <div className="vnd-acct-meta">
                <strong>{a.bankName || String(a.provider).toUpperCase()}</strong>
                <span>·</span>
                <code>{a.accountNumber}</code>
                <span className="vnd-muted">({a.accountHolderName})</span>
                {a.isPrimary && <span className="adm-pill adm-pill-accent">Primary</span>}
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                aria-label={`Remove ${a.accountNumber}`}
                onClick={() => handleDeleteAccount(a.id)}
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleAddAccount} className="vnd-form-grid">
        <div>
          <label className="label" htmlFor="vnd-acct-provider">
            Transfer Method
          </label>
          <select
            id="vnd-acct-provider"
            className="field"
            value={acctProvider}
            onChange={(e) => setAcctProvider(e.target.value)}
          >
            {PAYMENT_PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        {acctProvider === "other_bank" && (
          <div>
            <label className="label" htmlFor="vnd-acct-bank">
              Bank Name *
            </label>
            <input
              id="vnd-acct-bank"
              className="field"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              required
            />
          </div>
        )}
        <div>
          <label className="label" htmlFor="vnd-acct-holder">
            Account Holder Name *
          </label>
          <input
            id="vnd-acct-holder"
            className="field"
            value={holderName}
            onChange={(e) => setHolderName(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="label" htmlFor="vnd-acct-num">
            Account / Phone Number *
          </label>
          <input
            id="vnd-acct-num"
            className="field"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            required
          />
        </div>
        <div className="vnd-form-full">
          <button type="submit" className="btn btn-primary" disabled={savingAccount}>
            <Plus size={14} aria-hidden="true" />{" "}
            {savingAccount ? "Saving..." : "Add Receiving Account"}
          </button>
        </div>
      </form>
    </section>
  );
}
