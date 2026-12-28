"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ApiError, apiGet } from "@/lib/api";

export interface SessionAccount {
  id: string;
  name: string;
  phone: string;
  role: "super_admin" | "ops_admin" | "venue_manager" | "vendor" | "user" | string;
  telegramId?: string | null;
}

type SessionStatus = "checking" | "authenticated" | "unauthenticated";

interface SessionContextValue {
  account: SessionAccount | null;
  status: SessionStatus;
  /** Re-validate the session against the server (e.g. after login or logout). */
  refresh: () => Promise<void>;
  /** Apply an account returned by a successful sign-in before revalidating it. */
  adopt: (account: SessionAccount) => void;
  /** Clear the cached session locally without a network round-trip. */
  clear: () => void;
}

interface MeResponse {
  status: string;
  account?: SessionAccount | null;
}

const SessionContext = createContext<SessionContextValue | null>(null);
const AUTH_HINT_COOKIE = "yabota_auth_hint";

function getAuthHint(): "0" | "1" | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)yabota_auth_hint=(0|1)/);
  return match ? (match[1] as "0" | "1") : null;
}

function setAuthHint(val: "0" | "1") {
  if (typeof document === "undefined") return;
  document.cookie = `${AUTH_HINT_COOKIE}=${val}; path=/; max-age=604800; SameSite=Lax`;
}

/**
 * Fetches `/api/auth/me` once on mount and shares the result across the web
 * tree. Previously `AppShell` and `PageRouter` each re-fetched the session on
 * every route change; consumers now read from this context and only trigger a
 * network call through `refresh()` after an explicit auth change.
 */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<SessionAccount | null>(null);
  const [status, setStatus] = useState<SessionStatus>("checking");
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(async (forceCheck = false) => {
    if (!forceCheck && getAuthHint() === "0") {
      setAccount(null);
      setStatus("unauthenticated");
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const data = await apiGet<MeResponse>("/api/auth/me", { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (data?.status === "authenticated" && data.account) {
        setAuthHint("1");
        setAccount(data.account);
        setStatus("authenticated");
      } else {
        setAuthHint("0");
        setAccount(null);
        setStatus("unauthenticated");
      }
    } catch (err) {
      if (controller.signal.aborted || (err as Error)?.name === "AbortError") return;
      // Only persist the signed-out hint on a confirmed 401; never poison it on transient network errors.
      if (err instanceof ApiError && err.status === 401) {
        setAuthHint("0");
      }
      setAccount(null);
      setStatus("unauthenticated");
    }
  }, []);

  useEffect(() => {
    load(false);
    return () => abortRef.current?.abort();
  }, [load]);

  const clear = useCallback(() => {
    setAuthHint("0");
    setAccount(null);
    setStatus("unauthenticated");
  }, []);

  const adopt = useCallback((nextAccount: SessionAccount) => {
    setAuthHint("1");
    setAccount(nextAccount);
    setStatus("authenticated");
  }, []);

  const refresh = useCallback(() => load(true), [load]);

  return (
    <SessionContext.Provider value={{ account, status, refresh, adopt, clear }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error("useSession must be used inside SessionProvider");
  return context;
}
