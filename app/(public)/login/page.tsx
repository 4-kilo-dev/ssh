"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Lock, LogOut, ShieldAlert, UserCheck, UserPlus } from "lucide-react";
import { canRoleAccessPath, getHomeForRole } from "@/components/shell/shell-config";
import { useSession } from "@/components/SessionProvider";

interface Account {
  id: string;
  name: string;
  phone: string;
  role: string;
  telegramId?: string | null;
}

/**
 * Returns `raw` as a same-origin path, or null. Browsers treat `\` like `/`, so
 * `/\evil.example` would otherwise navigate off-site; control characters are
 * stripped by URL parsing and can smuggle the same trick.
 */
function toSafeSameOriginPath(raw: string): string | null {
  if (!raw.startsWith("/") || raw.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(raw)) {
    return null;
  }
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

function getRoleRedirectPath(role?: string): string {
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("redirect");
    const redirect = raw ? toSafeSameOriginPath(raw) : null;
    if (redirect && redirect !== "/" && canRoleAccessPath(role, redirect)) {
      return redirect;
    }
  }

  return getHomeForRole(role) === "/" ? "/venues" : getHomeForRole(role);
}

export default function LoginPage() {
  const router = useRouter();
  const { refresh: refreshSession, adopt: adoptSession } = useSession();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [account, setAccount] = useState<Account | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.status === "authenticated" && data.account) {
          setAccount(data.account);
          const target = getRoleRedirectPath(data.account.role);
          router.replace(target);
        }
      })
      .catch(() => {});
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login"
          ? { phone, password }
          : { name: name.trim(), phone, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          res.status >= 500
            ? mode === "login"
              ? "We couldn't sign you in right now. Please try again in a moment."
              : "We couldn't create your account right now. Please try again in a moment."
            : data.error || (mode === "login" ? "Login failed" : "Registration failed")
        );
      }

      setAccount(data.account);
      setPassword("");
      adoptSession(data.account);
      await refreshSession();

      const target = getRoleRedirectPath(data.account?.role);
      router.push(target);
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "Unable to connect. Check your internet connection and try again."
          : err instanceof Error
          ? err.message
          : "Authentication failed"
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setAccount(null);
      await refreshSession();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="page-stack narrow-form">
      <header className="page-heading">
        <p className="eyebrow">
          {mode === "login" ? <Lock size={14} aria-hidden="true" /> : <UserPlus size={14} aria-hidden="true" />}
          <span>Account Authentication</span>
        </p>
        <h1>{account ? "Redirecting..." : mode === "login" ? "Sign In" : "Create Account"}</h1>
        <p>
          {account
            ? "Redirecting you to your homepage..."
            : mode === "login"
            ? "Sign in with your phone number and password to manage bookings and venues."
            : "Create an Addis Gathering account with your name, Ethiopian phone number, and password."}
        </p>
      </header>

      {account ? (
        <div className="card form-card" style={{ textAlign: "center", padding: "32px" }}>
          <UserCheck size={36} style={{ color: "var(--teal)", margin: "0 auto 16px" }} />
          <h2 style={{ fontSize: "18px", margin: "0 0 8px" }}>Redirecting to your homepage...</h2>
          <p style={{ color: "var(--muted)", margin: "0 0 20px", fontSize: "14px" }}>
            Signed in as <strong>{account.name}</strong> ({account.role}).
          </p>
          <div style={{ display: "flex", justifyContent: "center", gap: "10px" }}>
            <Link href={getRoleRedirectPath(account.role)} className="btn btn-primary">
              Continue to{" "}
              {account.role === "super_admin" || account.role === "ops_admin"
                ? "Admin Console"
                : account.role === "venue_manager"
                ? "Venue Workspace"
                : account.role === "vendor"
                ? "Vendor Portal"
                : "Venues"}{" "}
              &rarr;
            </Link>
            <button type="button" onClick={handleLogout} className="btn btn-secondary">
              <LogOut size={16} aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      ) : (
        <form className="card form-card" onSubmit={handleSubmit} noValidate>
          <div style={{ display: "flex", gap: "8px", marginBottom: "20px" }}>
            <button
              type="button"
              className={`btn ${mode === "login" ? "btn-primary" : "btn-secondary"}`}
              style={{ flex: 1 }}
              onClick={() => {
                setMode("login");
                setError(null);
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`btn ${mode === "register" ? "btn-primary" : "btn-secondary"}`}
              style={{ flex: 1 }}
              onClick={() => {
                setMode("register");
                setError(null);
              }}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="conflict-alert" role="alert" style={{ marginBottom: "16px" }}>
              <ShieldAlert size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: "2px" }} />
              <div>
                <strong>{mode === "login" ? "Unable to sign in" : "Unable to create account"}</strong>
                <p>{error}</p>
              </div>
            </div>
          )}

          {mode === "register" && (
            <div style={{ marginBottom: "16px" }}>
              <label className="label" htmlFor="register-name">
                Full Name <span aria-hidden="true">*</span>
              </label>
              <input
                id="register-name"
                className="field"
                type="text"
                required
                autoComplete="name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                placeholder="Your full name"
              />
            </div>
          )}

          <div>
            <label className="label" htmlFor="login-phone">
              Phone Number <span aria-hidden="true">*</span>
            </label>
            <input
              id="login-phone"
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

          <div style={{ marginTop: "16px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                justifyContent: "space-between",
                gap: "12px",
              }}
            >
              <label className="label" htmlFor="login-password">
                Password <span aria-hidden="true">*</span>
              </label>
              {mode === "login" && (
                <Link
                  href="/forgot-password"
                  style={{ fontSize: "13px", fontWeight: 500, color: "var(--teal-dark)" }}
                >
                  Forgot password?
                </Link>
              )}
            </div>
            <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
              <input
                id="login-password"
                className="field"
                type={showPassword ? "text" : "password"}
                required
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                placeholder={mode === "register" ? "At least 8 characters" : "••••••••"}
                style={{ paddingRight: "44px", width: "100%" }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                title={showPassword ? "Hide password" : "Show password"}
                style={{
                  position: "absolute",
                  right: "12px",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--muted)",
                  padding: "4px",
                }}
              >
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
          </div>

          <div className="form-actions" style={{ marginTop: "24px", display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading || !phone || !password || (mode === "register" && !name.trim())}
              style={{ marginLeft: "auto" }}
            >
              {loading
                ? mode === "login"
                  ? "Signing in..."
                  : "Creating account..."
                : mode === "login"
                ? "Sign In"
                : "Create Account"}
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
