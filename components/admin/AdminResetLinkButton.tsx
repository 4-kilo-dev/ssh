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
        className="adm-action-btn"
        disabled={busy}
        onClick={generateLink}
        title={
          accountLabel
            ? `Generate one-time password reset link for ${accountLabel}`
            : "Generate one-time password reset link"
        }
        style={{ fontSize: "11.5px", padding: "5px 10px" }}
      >
        <KeyRound size={12} aria-hidden="true" />
        <span>{busy ? "Generating…" : "Reset Link"}</span>
      </button>

      {(result || error) &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="One-time password reset link"
            className="adm-modal-backdrop"
            onClick={() => {
              setResult(null);
              setError(null);
            }}
          >
            <div className="adm-modal-card adm-bento" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                <strong style={{ fontSize: "15px", display: "flex", alignItems: "center", gap: "7px", color: "var(--adm-text)" }}>
                  <KeyRound size={16} style={{ color: "var(--adm-accent)" }} />
                  <span>One-Time Password Reset Link</span>
                </strong>
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setError(null);
                  }}
                  className="adm-action-btn"
                  aria-label="Close"
                  style={{ padding: "5px 8px" }}
                >
                  <X size={14} />
                </button>
              </div>

              {error ? (
                <div className="adm-alert-text" role="alert">
                  <strong>Cannot generate link:</strong> {error}
                </div>
              ) : result ? (
                <>
                  <p style={{ margin: 0, fontSize: "13px", color: "var(--adm-muted)", lineHeight: 1.5 }}>
                    Share this single-use link with{" "}
                    <strong style={{ color: "var(--adm-text)" }}>{result.targetAccount.name}</strong>{" "}
                    (<span className="adm-mono">{result.targetAccount.phone}</span> ·{" "}
                    {result.targetAccount.role.replace("_", " ")}). It expires in 15 minutes at{" "}
                    <span className="adm-mono">
                      {new Date(result.expiresAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    . Staff never see or choose the password.
                  </p>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <input
                      type="text"
                      readOnly
                      className="adm-field adm-mono"
                      value={result.resetUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      style={{ flex: 1, minWidth: "240px", fontSize: "12px" }}
                    />
                    <button
                      type="button"
                      onClick={copyLink}
                      className="adm-action-btn is-primary"
                      style={{ whiteSpace: "nowrap" }}
                    >
                      {copied ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copied ? "Copied" : "Copy"}</span>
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
    <section className="adm-panel">
      <div>
        <h2 className="adm-panel-title">
          <KeyRound size={16} style={{ color: "var(--adm-accent)" }} />
          <span>Account Password Reset Assistance (15-Minute One-Time Link)</span>
        </h2>
        <p className="adm-panel-sub">
          For verified customers, venue managers, or vendors without Telegram linked. All reset links are audit-logged and never expose passwords to staff.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}
      >
        <input
          type="tel"
          className="adm-field adm-mono"
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            setError(null);
          }}
          placeholder="Registered phone (e.g. 0911223344)"
          style={{ flex: 1, minWidth: "240px" }}
        />
        <button
          type="submit"
          className="adm-action-btn is-primary"
          disabled={busy || !phone.trim()}
        >
          <KeyRound size={13} />
          <span>{busy ? "Generating…" : "Generate 15-Min Reset Link"}</span>
        </button>
      </form>

      {error && (
        <p role="alert" className="adm-alert-text">
          {error}
        </p>
      )}

      {result && (
        <div className="adm-banner-success">
          <div style={{ fontSize: "12.5px" }}>
            <strong>Reset link ready for {result.targetAccount.name}</strong>{" "}
            (<span className="adm-mono">{result.targetAccount.phone}</span> ·{" "}
            {result.targetAccount.role.replace("_", " ")}) — expires{" "}
            <span className="adm-mono">
              {new Date(result.expiresAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <input
              type="text"
              readOnly
              className="adm-field adm-mono"
              value={result.resetUrl}
              onFocus={(e) => e.currentTarget.select()}
              style={{ flex: 1, minWidth: "240px", fontSize: "12px" }}
            />
            <button type="button" onClick={copyLink} className="adm-action-btn is-primary">
              {copied ? <Check size={13} /> : <Copy size={13} />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
