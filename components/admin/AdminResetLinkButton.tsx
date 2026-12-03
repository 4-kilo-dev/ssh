"use client";

import React, { useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, KeyRound, X } from "lucide-react";

interface ResetLinkPayload {
  resetUrl: string;
  expiresAt: string;
  targetAccount: {
    id: string;
    name: string;
    phone: string;
    role: string;
  };
}

export function AdminResetLinkButton({
  accountId,
  accountLabel,
}: {
  accountId: string;
  accountLabel?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResetLinkPayload | null>(null);
  const [copied, setCopied] = useState(false);

  const generateLink = async () => {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const res = await fetch(`/api/admin/accounts/${encodeURIComponent(accountId)}/reset-link`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to generate reset link");
      }
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to generate reset link");
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    if (!result?.resetUrl || typeof navigator === "undefined" || !navigator.clipboard) return;
    await navigator.clipboard.writeText(result.resetUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={busy}
        onClick={generateLink}
        title={accountLabel ? `Generate one-time password reset link for ${accountLabel}` : "Generate one-time password reset link"}
        style={{
          fontSize: "11px",
          padding: "4px 9px",
          display: "inline-flex",
          alignItems: "center",
          gap: "4px",
        }}
      >
        <KeyRound size={12} aria-hidden="true" />
        {busy ? "Generating..." : "Reset Link"}
      </button>

      {(result || error) &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="One-time password reset link"
            onClick={() => {
              setResult(null);
              setError(null);
            }}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.6)",
              zIndex: 9999,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "20px",
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "#fff",
                borderRadius: "12px",
                width: "100%",
                maxWidth: "560px",
                padding: "20px",
                boxShadow: "0 20px 50px rgba(0, 0, 0, 0.28)",
                display: "grid",
                gap: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                <strong style={{ fontSize: "15px", display: "flex", alignItems: "center", gap: "6px" }}>
                  <KeyRound size={16} style={{ color: "var(--teal)" }} />
                  One-Time Password Reset Link
                </strong>
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setError(null);
                  }}
                  className="btn btn-secondary"
                  aria-label="Close"
                  style={{ padding: "4px 8px", fontSize: "12px" }}
                >
                  <X size={14} />
                </button>
              </div>

              {error ? (
                <div className="conflict-alert" role="alert">
                  <div>
                    <strong>Cannot generate link</strong>
                    <p>{error}</p>
                  </div>
                </div>
              ) : result ? (
                <>
                  <p style={{ margin: 0, fontSize: "13px", color: "var(--muted)" }}>
                    Share this single-use link with{" "}
                    <strong>{result.targetAccount.name}</strong> ({result.targetAccount.phone} ·{" "}
                    {result.targetAccount.role}). It expires in 15 minutes at{" "}
                    {new Date(result.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. Staff never see or choose the password.
                  </p>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <input
                      type="text"
                      readOnly
                      className="field"
                      value={result.resetUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      style={{ flex: 1, fontFamily: "monospace", fontSize: "12px" }}
                    />
                    <button
                      type="button"
                      onClick={copyLink}
                      className="btn btn-primary"
                      style={{ fontSize: "12px", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "4px" }}
                    >
                      {copied ? <Check size={13} /> : <Copy size={13} />}
                      {copied ? "Copied" : "Copy"}
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

export function AdminPhoneResetCard() {
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResetLinkPayload | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setCopied(false);

    try {
      const res = await fetch("/api/admin/accounts/reset-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate reset link");
      }
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate reset link");
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    if (!result?.resetUrl || typeof navigator === "undefined" || !navigator.clipboard) return;
    await navigator.clipboard.writeText(result.resetUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div
      className="card"
      style={{
        padding: "16px",
        background: "#fff",
        border: "1px solid var(--line)",
        borderRadius: "10px",
        display: "grid",
        gap: "10px",
      }}
    >
      <div>
        <h3 style={{ margin: "0 0 4px", fontSize: "15px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
          <KeyRound size={16} style={{ color: "var(--teal)" }} />
          Account Password Reset Assistance (15-Min One-Time Link)
        </h3>
        <p style={{ margin: 0, fontSize: "12px", color: "var(--muted)" }}>
          For verified customers, venue managers, or vendors who forgot their password without Telegram linked. All reset links are audit-logged and never expose passwords to staff.
        </p>
      </div>

      <form onSubmit={handleSubmit} style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
        <input
          type="tel"
          className="field"
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            setError(null);
          }}
          placeholder="Registered phone (e.g. 0911223344)"
          style={{ flex: 1, minWidth: "220px", fontSize: "12px" }}
        />
        <button
          type="submit"
          className="btn btn-secondary"
          disabled={busy || !phone.trim()}
          style={{ fontSize: "12px" }}
        >
          {busy ? "Generating..." : "Generate 15-Min Reset Link"}
        </button>
      </form>

      {error && (
        <div style={{ fontSize: "12px", color: "#b91c1c" }}>{error}</div>
      )}

      {result && (
        <div style={{ padding: "10px 12px", background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: "8px", display: "grid", gap: "6px" }}>
          <div style={{ fontSize: "12px", color: "#065f46" }}>
            <strong>Reset link ready for {result.targetAccount.name}</strong> ({result.targetAccount.phone} ·{" "}
            {result.targetAccount.role}) — expires{" "}
            {new Date(result.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <input
              type="text"
              readOnly
              className="field"
              value={result.resetUrl}
              onFocus={(e) => e.currentTarget.select()}
              style={{ flex: 1, background: "#fff", fontFamily: "monospace", fontSize: "12px" }}
            />
            <button
              type="button"
              onClick={copyLink}
              className="btn btn-primary"
              style={{ fontSize: "12px", display: "inline-flex", alignItems: "center", gap: "4px" }}
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
