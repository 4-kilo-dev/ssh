"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, ShieldAlert } from "lucide-react";
import { canRoleAccessPath, getHomeForRole } from "@/components/shell/shell-config";
import { useSession } from "@/components/SessionProvider";
import { AuthRedirectSpinner, AuthSplitShell } from "@/components/auth/AuthSplitShell";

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

  return getHomeForRole(role);
}

export default function LoginPage() {
  const router = useRouter();
  const { account: sessionAccount, status: sessionStatus, adopt: adoptSession } = useSession();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  // Read after mount so the server and first client render agree (no hydration mismatch).
  const [hasRedirectTarget, setHasRedirectTarget] = useState(false);
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("redirect");
    setHasRedirectTarget(Boolean(raw && toSafeSameOriginPath(raw)));
  }, []);
  const [error, setError] = useState<string | null>(null);

  // Prefetch the main destination for snappier transitions.
  useEffect(() => {
    router.prefetch("/");
  }, [router]);

  // If already authenticated via SessionProvider, redirect immediately without re-fetching /api/auth/me.
  useEffect(() => {
    if (sessionStatus === "authenticated" && sessionAccount) {
      setRedirecting(true);
      router.replace(getRoleRedirectPath(sessionAccount.role));
    }
  }, [sessionStatus, sessionAccount, router]);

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

      setPassword("");
      adoptSession(data.account);
      setRedirecting(true);
      router.replace(getRoleRedirectPath(data.account?.role));
    } catch (err) {
      setLoading(false);
      setError(
        err instanceof TypeError
          ? "Unable to connect. Check your internet connection and try again."
          : err instanceof Error
          ? err.message
          : "Authentication failed"
      );
    }
  };

  if (redirecting || (sessionStatus === "authenticated" && sessionAccount)) {
    return (
      <AuthRedirectSpinner
        label={
          sessionAccount?.role === "super_admin" || sessionAccount?.role === "ops_admin"
            ? "Opening Admin Console…"
            : sessionAccount?.role === "venue_manager"
            ? "Opening Venue Workspace…"
            : sessionAccount?.role === "vendor"
            ? "Opening Vendor Portal…"
            : "Signing you in…"
        }
      />
    );
  }


  return (
    <AuthSplitShell>
      <header className="page-heading">
        <h1>{mode === "login" ? "Welcome back" : "Create account"}</h1>
        <p>
          {mode === "login"
            ? hasRedirectTarget
              ? "Sign in to return to the page you were viewing."
              : "Sign in with your phone number and password to continue."
            : "Join Addis Gathering with your name and Ethiopian mobile number."}
        </p>
      </header>

      <div className="auth-segmented" role="tablist" aria-label="Authentication mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "login"}
          className={mode === "login" ? "is-active" : undefined}
          onClick={() => {
            setMode("login");
            setError(null);
          }}
        >
          Sign In
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "register"}
          className={mode === "register" ? "is-active" : undefined}
          onClick={() => {
            setMode("register");
            setError(null);
          }}
        >
          Create Account
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate style={{ display: "grid", gap: "14px" }}>
        {error && (
          <div className="conflict-alert" role="alert">
            <ShieldAlert size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: "2px" }} />
            <div>
              <strong>{mode === "login" ? "Unable to sign in" : "Unable to create account"}</strong>
              <p>{error}</p>
            </div>
          </div>
        )}

        {mode === "register" && (
          <div>
            <label className="label" htmlFor="register-name" style={{ marginTop: 0 }}>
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
          <label className="label" htmlFor="login-phone" style={{ marginTop: 0 }}>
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

        <div>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              gap: "12px",
              marginBottom: "6px",
            }}
          >
            <label className="label" htmlFor="login-password" style={{ margin: 0 }}>
              Password <span aria-hidden="true">*</span>
            </label>
            {mode === "login" && (
              <Link
                href="/forgot-password"
                style={{ fontSize: "12px", fontWeight: 600, color: "var(--lab-accent, var(--teal))" }}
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
                right: "10px",
                background: "transparent",
                border: "none",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--lab-muted, var(--muted))",
                padding: "4px",
              }}
            >
              {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          className="btn btn-primary full-width"
          disabled={loading || !phone || !password || (mode === "register" && !name.trim())}
          style={{ minHeight: "46px", marginTop: "6px" }}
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
      </form>
    </AuthSplitShell>
  );
}
