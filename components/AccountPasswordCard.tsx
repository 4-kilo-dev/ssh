"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { getTelegramInitData, isTelegramMiniApp } from "@/lib/telegram";
import { useSession } from "@/components/SessionProvider";

export function AccountPasswordCard() {
  const { refresh: refreshSession, adopt: adoptSession } = useSession();
  const [inTelegram, setInTelegram] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    setInTelegram(isTelegramMiniApp() && Boolean(getTelegramInitData()));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!inTelegram && !currentPassword) {
      setError("Please enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const endpoint = inTelegram
        ? "/api/auth/telegram/reset-password"
        : "/api/auth/change-password";
      const payload = inTelegram
        ? { initData: getTelegramInitData(), newPassword }
        : { currentPassword, newPassword };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to update password.");
      }

      if (data.account) {
        adoptSession(data.account);
        await refreshSession();
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess(
        inTelegram
          ? "Web & mobile password updated via Telegram verification. Earlier sessions were signed out."
          : "Password changed. Earlier sessions on other devices were signed out."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card form-card" style={{ marginTop: "16px" }}>
      <form onSubmit={handleSubmit} noValidate>
        <div className="form-section" style={{ marginBottom: 0 }}>
          <h2 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <KeyRound size={17} aria-hidden="true" />
            {inTelegram ? "Set / Reset Web & Mobile Password" : "Change Password"}
          </h2>
          <p className="small-note">
            {inTelegram
              ? "Verified through your Telegram Mini App session. Choose a new password to sign in on the website or mobile app without entering your old password."
              : "Update your password. Other active sessions on web and mobile will be signed out."}
          </p>

          {error && (
            <div className="conflict-alert" role="alert" style={{ marginBottom: "12px" }}>
              <div>
                <strong>Password update failed</strong>
                <p>{error}</p>
              </div>
            </div>
          )}

          {success && (
            <div
              className="demo-notice"
              style={{
                marginBottom: "12px",
                borderColor: "var(--success, #16a34a)",
                borderLeftColor: "var(--success, #16a34a)",
              }}
            >
              <div>
                <strong>{success}</strong>
              </div>
            </div>
          )}

          <div style={{ display: "grid", gap: "12px" }}>
            {!inTelegram && (
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    justifyContent: "space-between",
                    gap: "8px",
                  }}
                >
                  <label className="label" htmlFor="acct-current-password">
                    Current Password *
                  </label>
                  <Link
                    href="/forgot-password"
                    style={{ fontSize: "12px", color: "var(--teal-dark)", fontWeight: 500 }}
                  >
                    Forgot password?
                  </Link>
                </div>
                <input
                  id="acct-current-password"
                  className="field"
                  type={showPassword ? "text" : "password"}
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    setError(null);
                  }}
                  autoComplete="current-password"
                  required
                />
              </div>
            )}

            <div className="form-grid-2col">
              <div>
                <label className="label" htmlFor="acct-new-password">
                  New Password *
                </label>
                <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                  <input
                    id="acct-new-password"
                    className="field"
                    type={showPassword ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      setError(null);
                    }}
                    placeholder="At least 8 characters"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    style={{ paddingRight: "40px", width: "100%" }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    style={{
                      position: "absolute",
                      right: "10px",
                      background: "transparent",
                      border: "none",
                      cursor: "pointer",
                      color: "var(--muted)",
                      padding: "4px",
                    }}
                  >
                    {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="label" htmlFor="acct-confirm-password">
                  Confirm New Password *
                </label>
                <input
                  id="acct-confirm-password"
                  className="field"
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setError(null);
                  }}
                  placeholder="Repeat new password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </div>
            </div>
          </div>

          <div className="form-actions" style={{ marginTop: "16px" }}>
            <button type="submit" className="btn btn-secondary" disabled={busy}>
              {busy ? "Updating..." : inTelegram ? "Update Web Password" : "Update Password"}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
