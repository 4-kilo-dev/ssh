"use client";

import "@/app/styles/manager-bento.css";
import React from "react";
import { Landmark, Plus, Sparkles, Trash2, Upload } from "lucide-react";
import { ReceiptPreviewLink } from "@/components/ReceiptPreviewLink";
import { formatEtbAmount } from "@/lib/format";
import { PAYMENT_PROVIDERS, PLATFORM_PAYMENT_PROVIDERS } from "@/lib/client-payments";

const PROVIDER_LABELS: Record<string, string> = {
  cbe: "Commercial Bank of Ethiopia (CBE)",
  telebirr: "Telebirr Merchant / Wallet",
  awash: "Awash Bank",
  abyssinia: "Bank of Abyssinia",
  dashen: "Dashen Bank",
  other_bank: "Other Bank",
};

export interface ReceivingAccountsSectionProps {
  accounts: any[];
  provider: string;
  setProvider: (v: string) => void;
  bankName: string;
  setBankName: (v: string) => void;
  holderName: string;
  setHolderName: (v: string) => void;
  accountNumber: string;
  setAccountNumber: (v: string) => void;
  savingAccount: boolean;
  onAddAccount: (e: React.FormEvent) => void;
  onSetPrimary: (accountId: string) => void;
  onDeleteAccount: (accountId: string) => void;
}

export function VenueReceivingAccountsSection({
  accounts,
  provider,
  setProvider,
  bankName,
  setBankName,
  holderName,
  setHolderName,
  accountNumber,
  setAccountNumber,
  savingAccount,
  onAddAccount,
  onSetPrimary,
  onDeleteAccount,
}: ReceivingAccountsSectionProps) {
  return (
    <div className="vsp-section">
      <h4 className="vsp-section-title">
        <Landmark size={15} className="vsp-icon-accent" aria-hidden="true" />
        Direct Customer Receiving Accounts ({accounts.length})
      </h4>

      {accounts.length > 0 && (
        <div className="vsp-list-md">
          {accounts.map((acct) => (
            <div key={acct.id} className="mgr-ledger-row vsp-acct-row">
              <div>
                <strong>
                  {acct.bankName || PROVIDER_LABELS[acct.provider] || acct.provider.toUpperCase()}
                </strong>{" "}
                · <code>{acct.accountNumber}</code> ({acct.accountHolderName})
                {acct.isPrimary && (
                  <span className="mgr-pill is-teal vsp-pill-gap">Primary</span>
                )}
              </div>
              <div className="vsp-actions">
                {!acct.isPrimary && (
                  <button
                    type="button"
                    className="btn btn-secondary vsp-btn-xs"
                    onClick={() => onSetPrimary(acct.id)}
                  >
                    Set Primary
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary mgr-btn-danger vsp-btn-xs"
                  onClick={() => onDeleteAccount(acct.id)}
                >
                  <Trash2 size={12} aria-hidden="true" /> Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={onAddAccount} className="mgr-space-form vsp-form-grid">
        <div>
          <label className="label vsp-label">Transfer Method</label>
          <select className="field" value={provider} onChange={(e) => setProvider(e.target.value)}>
            {PAYMENT_PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        {provider === "other_bank" && (
          <div>
            <label className="label vsp-label">Bank Name *</label>
            <input
              className="field"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              placeholder="e.g. Nib Bank"
              required
            />
          </div>
        )}
        <div>
          <label className="label vsp-label">Account Holder Name *</label>
          <input
            className="field"
            value={holderName}
            onChange={(e) => setHolderName(e.target.value)}
            placeholder="e.g. Skylight Hospitality PLC"
            required
          />
        </div>
        <div>
          <label className="label vsp-label">Account / Phone Number *</label>
          <input
            className="field"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            placeholder="e.g. 1000234567890"
            required
          />
        </div>
        <div>
          <button type="submit" className="btn btn-primary vsp-btn-full" disabled={savingAccount}>
            <Plus size={14} aria-hidden="true" /> {savingAccount ? "Saving…" : "Add Account"}
          </button>
        </div>
      </form>
    </div>
  );
}

export interface PlatformPaymentFormProps {
  subscription: any | null;
  platformSettings: any | null;
  minTopupEtb: number;
  payPurpose: "credit_topup" | "annual_subscription" | "premium_boost";
  setPayPurpose: (v: "credit_topup" | "annual_subscription" | "premium_boost") => void;
  payMethod: string;
  setPayMethod: (v: string) => void;
  payAmountEtb: string;
  setPayAmountEtb: (v: string) => void;
  payRef: string;
  setPayRef: (v: string) => void;
  payReceiptUrl: string | null;
  uploadingReceipt: boolean;
  submittingPay: boolean;
  onReceiptUpload: (file: File) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function VenuePlatformPaymentForm({
  subscription,
  platformSettings,
  minTopupEtb,
  payPurpose,
  setPayPurpose,
  payMethod,
  setPayMethod,
  payAmountEtb,
  setPayAmountEtb,
  payRef,
  setPayRef,
  payReceiptUrl,
  uploadingReceipt,
  submittingPay,
  onReceiptUpload,
  onSubmit,
}: PlatformPaymentFormProps) {
  const statusText = subscription
    ? (subscription.effectiveStatus || subscription.status).replace(/_/g, " ")
    : "onboarding grace";

  return (
    <form className="mgr-space-form" onSubmit={onSubmit}>
      <div className="vsp-form-head">
        <strong className="vsp-form-title">
          <Sparkles size={15} className="vsp-icon-accent" aria-hidden="true" />
          Top Up Credit · Subscription ({statusText}) · Boost
        </strong>
        {platformSettings && (
          <span className="vsp-muted">
            Addis Gathering Telebirr: <code>{platformSettings.platformTelebirrMerchantCode}</code> (
            {platformSettings.platformTelebirrPhone}) · CBE:{" "}
            <code>{platformSettings.platformCbeAccountNumber}</code>
          </span>
        )}
      </div>

      <div className="vsp-form-grid">
        <div>
          <label className="label vsp-label">Pay For</label>
          <select
            className="field"
            value={payPurpose}
            onChange={(e) => setPayPurpose(e.target.value as any)}
          >
            <option value="credit_topup">Credit Top-Up (Min {formatEtbAmount(minTopupEtb)})</option>
            <option value="annual_subscription">
              Annual Subscription (
              {formatEtbAmount(platformSettings?.annualVenueSubscriptionEtb ?? 12000)})
            </option>
            <option value="premium_boost">
              Premium Boost ({formatEtbAmount(platformSettings?.premiumBoostPriceEtb ?? 2500)})
            </option>
          </select>
        </div>
        {payPurpose === "credit_topup" && (
          <div>
            <label className="label vsp-label">Amount (ETB) *</label>
            <input
              type="number"
              min={minTopupEtb}
              className="field"
              value={payAmountEtb}
              onChange={(e) => setPayAmountEtb(e.target.value)}
              required
            />
          </div>
        )}
        <div>
          <label className="label vsp-label">Method</label>
          <select
            className="field"
            value={payMethod}
            onChange={(e) => setPayMethod(e.target.value)}
          >
            {PLATFORM_PAYMENT_PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label vsp-label">Reference (optional)</label>
          <input
            className="field"
            value={payRef}
            onChange={(e) => setPayRef(e.target.value)}
            placeholder="e.g. FT26330…"
          />
        </div>
        <div>
          <label className="label vsp-label">Receipt Photo *</label>
          <label className="btn btn-secondary vsp-upload-btn">
            <Upload size={12} aria-hidden="true" />
            {uploadingReceipt ? "Uploading…" : payReceiptUrl ? "Uploaded" : "Upload Receipt"}
            <input
              type="file"
              accept="image/*,application/pdf"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onReceiptUpload(f);
              }}
            />
          </label>
          {payReceiptUrl && (
            <div className="vsp-receipt-preview">
              <ReceiptPreviewLink url={payReceiptUrl} label="Preview" />
            </div>
          )}
        </div>
        <div>
          <button
            type="submit"
            className="btn btn-primary vsp-btn-full"
            disabled={submittingPay || uploadingReceipt || !payReceiptUrl}
          >
            {submittingPay ? "Submitting…" : "Submit Payment"}
          </button>
        </div>
      </div>
    </form>
  );
}

export function VenueCreditLedgerSection({ ledger }: { ledger: any[] }) {
  return (
    <section className="mgr-space-form" aria-label="Credit wallet history">
      <h4 className="vsp-section-title is-sm">Credit Wallet History ({ledger.length})</h4>
      {ledger.length === 0 ? (
        <p className="vsp-muted">No credit wallet entries yet.</p>
      ) : (
        <div className="vsp-list-sm">
          {ledger.slice(0, 12).map((entry) => {
            const amount = Number(entry.amountEtb ?? 0);
            return (
              <div key={entry.id} className="mgr-ledger-row">
                <div>
                  <strong className={`mgr-tabular ${amount >= 0 ? "vsp-amount-pos" : "vsp-amount-neg"}`}>
                    {amount >= 0 ? "+" : ""}
                    {formatEtbAmount(amount)}
                  </strong>{" "}
                  ·{" "}
                  <span className="mgr-pill is-teal vsp-pill-xs">
                    {String(entry.entryType).replace(/_/g, " ")}
                  </span>
                  {entry.note ? ` · ${entry.note}` : ""}
                </div>
                <div className="mgr-tabular vsp-ledger-meta">
                  Balance: <strong>{formatEtbAmount(entry.balanceAfterEtb || 0)}</strong> ·{" "}
                  {new Date(entry.createdAt).toLocaleString()}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
