"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, Send, ShieldAlert } from "lucide-react";
import { getHomeForRole } from "@/components/shell/shell-config";
import { useSession } from "@/components/SessionProvider";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const { refresh: refreshSession, adopt: adoptSession } = useSession();

  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const requestCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!phone.trim()) {
      setError("Please enter your phone number.");
      return;
    }

    setLoading(true);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to send reset code right now.");
      }
      setNotice(
        data.message ||
          "If an account with a linked Telegram exists for this phone number, a 6-digit reset code has been sent to your Telegram chat."
      );
      setStep("code");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to request reset code.");
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanCode = code.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setError("Enter the 6-digit numeric code sent to your Telegram.");
      return;
    }
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: phone.trim(),
          code: cleanCode,
          newPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Invalid or expired reset code.");
      }

      if (data.account) {
        adoptSession(data.account);
        await refreshSession();
      }

      const home = getHomeForRole(data.account?.role);
      router.push(home === "/" ? "/venues" : home);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="page-stack narrow-form">
      <header className="page-heading">
        <p className="eyebrow">
          <KeyRound size={14} aria-hidden="true" />
          <span>Account Recovery</span>
        </p>
        <h1>Reset Your Password</h1>
        <p>
          {step === "phone"
            ? "Enter your registered Ethiopian phone number. If your account is linked to Telegram, we will send a 6-digit recovery code to your Telegram chat."
            : "Enter the 6-digit code delivered to your Telegram chat and choose a new password."}
        </p>
      </header>

      <div className="card form-card">
        {error && (
          <div className="conflict-alert" role="alert" style={{ marginBottom: "16px" }}>
            <ShieldAlert size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: "2px" }} />
            <div>
              <strong>Recovery notice</strong>
              <p>{error}</p>
            </div>
          </div>
        )}

        {notice && (
          <div
            className="demo-notice"
            style={{
              marginBottom: "16px",
              borderColor: "var(--teal)",
              borderLeftColor: "var(--teal)",
            }}
          >
            <div>
              <strong>Check your Telegram chat</strong>
              <p style={{ marginTop: "4px" }}>
                {notice} Make sure your Addis Gathering Telegram bot chat is not blocked or muted. If your account is not linked to Telegram yet, contact Operations support for a one-time reset link.
              </p>
            </div>
          </div>
        )}

        {step === "phone" ? (
          <form onSubmit={requestCode} noValidate>
            <div>
              <label className="label" htmlFor="forgot-phone">
                Phone Number <span aria-hidden="true">*</span>
              </label>
              <input
                id="forgot-phone"
                className="field"
                type="tel"
                required
                autoComplete="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setError(null);
                }}
                placeholder="0911 223344 or +251911223344"
              />
            </div>

            <div className="form-actions" style={{ marginTop: "24px", display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
              <Link href="/login" className="btn btn-secondary">
                <ArrowLeft size={15} aria-hidden="true" /> Back to Sign In
              </Link>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={loading || !phone.trim()}
                style={{ marginLeft: "auto" }}
              >
                {loading ? "Sending code..." : "Send 6-Digit Code"}
                <Send size={15} aria-hidden="true" />
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={resetPassword} noValidate>
            <div>
              <label className="label" htmlFor="reset-otp-code">
                6-Digit Telegram Code <span aria-hidden="true">*</span>
              </label>
              <input
                id="reset-otp-code"
                className="field"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                  setError(null);
                }}
                placeholder="123456"
              />
            </div>

            <div style={{ marginTop: "16px" }}>
              <label className="label" htmlFor="reset-new-password">
                New Password <span aria-hidden="true">*</span>
              </label>
              <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                <input
                  id="reset-new-password"
                  className="field"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setError(null);
                  }}
                  placeholder="At least 8 characters"
                  style={{ paddingRight: "44px", width: "100%" }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  style={{
                    position: "absolute",
                    right: "12px",
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    color: "var(--muted)",
                    padding: "4px",
                  }}
                >
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
            </div>

            <div style={{ marginTop: "16px" }}>
              <label className="label" htmlFor="reset-confirm-password">
                Confirm New Password <span aria-hidden="true">*</span>
              </label>
              <input
                id="reset-confirm-password"
                className="field"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setError(null);
                }}
                placeholder="Repeat new password"
              />
            </div>

            <div className="form-actions" style={{ marginTop: "24px", display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={loading}
                onClick={() => requestCode()}
              >
                Resend Code
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={loading}
                onClick={() => {
                  setStep("phone");
                  setCode("");
                  setError(null);
                }}
              >
                Change Phone
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={loading || code.trim().length !== 6 || !newPassword || !confirmPassword}
                style={{ marginLeft: "auto" }}
              >
                {loading ? "Resetting..." : "Set New Password"}
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
