"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, ShieldAlert } from "lucide-react";
import { getHomeForRole } from "@/components/shell/shell-config";
import { useSession } from "@/components/SessionProvider";

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const { refresh: refreshSession, adopt: adoptSession } = useSession();

  const [checking, setChecking] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [targetAccount, setTargetAccount] = useState<{
    name: string;
    phone: string;
    role: string;
  } | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setChecking(false);
      setTokenValid(false);
      setError("Reset token is missing from the URL.");
      return;
    }

    let cancelled = false;
    fetch(`/api/auth/reset-password?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !data.valid) {
          setTokenValid(false);
          setError(data.error || "This reset link is invalid or has expired.");
          return;
        }
        setTokenValid(true);
        setTargetAccount(data.account ?? null);
      })
      .catch(() => {
        if (!cancelled) {
          setTokenValid(false);
          setError("Unable to verify reset link.");
        }
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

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
        body: JSON.stringify({ token, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to reset password.");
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
          <span>Password Recovery</span>
        </p>
        <h1>Choose a New Password</h1>
        <p>
          {targetAccount
            ? `Setting a new password for ${targetAccount.name} (${targetAccount.phone}). All earlier sessions will be signed out.`
            : "Set a new password for your Addis Gathering account."}
        </p>
      </header>

      <div className="card form-card">
        {checking ? (
          <p className="muted" style={{ margin: 0, textAlign: "center", padding: "16px 0" }}>
            Verifying your one-time reset link...
          </p>
        ) : !tokenValid ? (
          <div style={{ display: "grid", gap: "16px" }}>
            <div className="conflict-alert" role="alert">
              <ShieldAlert size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: "2px" }} />
              <div>
                <strong>Reset link unavailable</strong>
                <p>{error || "This link may have expired or already been used."}</p>
              </div>
            </div>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <Link href="/forgot-password" className="btn btn-primary">
                Try Telegram OTP Reset
              </Link>
              <Link href="/login" className="btn btn-secondary">
                <ArrowLeft size={15} aria-hidden="true" /> Back to Sign In
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            {error && (
              <div className="conflict-alert" role="alert" style={{ marginBottom: "16px" }}>
                <ShieldAlert size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: "2px" }} />
                <div>
                  <strong>Unable to update password</strong>
                  <p>{error}</p>
                </div>
              </div>
            )}

            <div>
              <label className="label" htmlFor="link-new-password">
                New Password <span aria-hidden="true">*</span>
              </label>
              <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                <input
                  id="link-new-password"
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
              <label className="label" htmlFor="link-confirm-password">
                Confirm New Password <span aria-hidden="true">*</span>
              </label>
              <input
                id="link-confirm-password"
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

            <div className="form-actions" style={{ marginTop: "24px", display: "flex", gap: "10px" }}>
              <Link href="/login" className="btn btn-secondary">
                Back to Sign In
              </Link>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={loading || !newPassword || !confirmPassword}
                style={{ marginLeft: "auto" }}
              >
                {loading ? "Saving..." : "Set New Password"}
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="page-stack narrow-form">
          <div className="card form-card" style={{ textAlign: "center", padding: "32px" }}>
            <p className="muted" style={{ margin: 0 }}>
              Loading reset page...
            </p>
          </div>
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
