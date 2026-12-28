"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "@/components/SessionProvider";
import {
  emitLocalDataChange,
  emitReconnectCatchUp,
  emitServerDataEvent,
  inferDomainsFromApiUrl,
  type RealtimeDomain,
} from "@/lib/realtime/client-bus";

const BACKOFF_STEPS_MS = [1000, 2000, 5000, 15000];
const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

export function RealtimeSyncProvider() {
  const pathname = usePathname();
  const { account, status } = useSession();
  const isTg = pathname === "/tg" || pathname.startsWith("/tg/");

  // Automatic same-browser mutation invalidation for Web routes
  useEffect(() => {
    if (isTg || typeof window === "undefined") return;
    const win = window as unknown as { __yabotaFetchPatched?: boolean };
    if (win.__yabotaFetchPatched) return;

    const origFetch = window.fetch.bind(window);
    win.__yabotaFetchPatched = true;

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await origFetch(input, init);
      try {
        const method = (
          init?.method ||
          (input instanceof Request ? input.method : "GET")
        ).toUpperCase();

        if (response.ok && MUTATING_METHODS.has(method)) {
          const rawUrl =
            typeof input === "string"
              ? input
              : input instanceof URL
              ? input.pathname
              : input.url;
          const urlPath = rawUrl.startsWith("http")
            ? new URL(rawUrl).pathname
            : rawUrl;
          const domains = inferDomainsFromApiUrl(urlPath);
          if (domains.length > 0) {
            emitLocalDataChange(domains);
          }
        }
      } catch {
        // Never interfere with fetch callers
      }
      return response;
    };
  }, [isTg]);

  // Shared WebSocket listener for cross-user & cross-tab realtime updates
  useEffect(() => {
    if (isTg || status === "checking") return;

    let cancelled = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let hasConnectedOnce = false;

    const envWsUrl = process.env.NEXT_PUBLIC_WS_URL?.trim() || "";

    const connect = async () => {
      if (cancelled) return;
      try {
        const tokenRes = await fetch("/api/auth/ws-token?public=1");
        if (!tokenRes.ok || cancelled) return;
        const tokenData = await tokenRes.json().catch(() => null);
        const wsUrl = (tokenData?.wsUrl || envWsUrl || "").trim();
        const ticket = tokenData?.ticket;
        if (!wsUrl || !ticket || cancelled) return;

        const sep = wsUrl.includes("?") ? "&" : "?";
        const ws = new WebSocket(`${wsUrl}${sep}ticket=${encodeURIComponent(ticket)}`);
        socket = ws;

        ws.onopen = () => {
          if (cancelled) {
            ws.close();
            return;
          }
          attempt = 0;
          if (hasConnectedOnce) {
            emitReconnectCatchUp();
          }
          hasConnectedOnce = true;
        };

        ws.onmessage = (msgEvent) => {
          if (cancelled) return;
          try {
            const data = JSON.parse(String(msgEvent.data));
            if (data?.type === "data.changed" && Array.isArray(data.domains)) {
              emitServerDataEvent(data.domains as RealtimeDomain[]);
              return;
            }
            if (
              data?.type === "message.created" ||
              data?.type === "thread.read" ||
              data?.type === "payment.updated"
            ) {
              emitServerDataEvent(["inquiries", "notifications", "payments"]);
            }
          } catch {
            // Ignore malformed frames
          }
        };

        ws.onclose = () => {
          if (socket === ws) socket = null;
          if (cancelled) return;
          const delay = BACKOFF_STEPS_MS[Math.min(attempt, BACKOFF_STEPS_MS.length - 1)];
          attempt += 1;
          reconnectTimer = setTimeout(connect, delay);
        };

        ws.onerror = () => {
          // Handled by onclose backoff
        };
      } catch {
        if (cancelled) return;
        const delay = BACKOFF_STEPS_MS[Math.min(attempt, BACKOFF_STEPS_MS.length - 1)];
        attempt += 1;
        reconnectTimer = setTimeout(connect, delay);
      }
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket) {
        socket.close();
        socket = null;
      }
    };
  }, [isTg, status, account?.id, account?.role]);

  return null;
}
