"use client";

import { useEffect, useRef } from "react";
import { invalidateClientCache } from "@/lib/client-cache";

export type RealtimeDomain =
  | "bookings"
  | "availability"
  | "payments"
  | "credits"
  | "venues"
  | "vendors"
  | "inquiries"
  | "notifications"
  | "saved"
  | "tickets"
  | "admin";

type Listener = (domains: RealtimeDomain[] | "__reconnect__") => void;

const listeners = new Set<Listener>();

function invalidateCachedDomains(domains: RealtimeDomain[]) {
  if (domains.includes("venues")) invalidateClientCache("/api/venues");
  if (domains.includes("vendors")) invalidateClientCache("/api/vendors");
  if (domains.includes("bookings") || domains.includes("availability")) {
    invalidateClientCache("/api/bookings");
  }
  if (domains.includes("inquiries")) invalidateClientCache("/api/inquiries");
  if (domains.includes("saved")) invalidateClientCache("/api/saved");
  if (domains.includes("admin")) invalidateClientCache("/api/admin");
  if (domains.includes("tickets")) invalidateClientCache("/api/support/tickets");
}

export function emitLocalDataChange(domains: RealtimeDomain[]): void {
  if (!domains.length) return;
  invalidateCachedDomains(domains);
  for (const fn of listeners) {
    try {
      fn(domains);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function emitServerDataEvent(domains: RealtimeDomain[]): void {
  if (!domains.length) return;
  invalidateCachedDomains(domains);
  for (const fn of listeners) {
    try {
      fn(domains);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function emitReconnectCatchUp(): void {
  for (const fn of listeners) {
    try {
      fn("__reconnect__");
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function inferDomainsFromApiUrl(rawUrl: string): RealtimeDomain[] {
  const path = rawUrl.split("?")[0] || "";
  if (!path.startsWith("/api/")) return [];

  if (path.startsWith("/api/bookings")) {
    return ["bookings", "availability", "notifications"];
  }
  if (path.includes("/blocks")) {
    return ["availability"];
  }
  if (path.startsWith("/api/payments")) {
    return ["payments", "bookings", "inquiries", "credits", "notifications", "admin"];
  }
  if (path.startsWith("/api/credits")) {
    return ["credits", "admin", "venues", "vendors"];
  }
  if (path.startsWith("/api/venues")) {
    return ["venues", "availability", "admin"];
  }
  if (path.startsWith("/api/vendors")) {
    return ["vendors", "admin"];
  }
  if (path.startsWith("/api/inquiries") || path.startsWith("/api/vendor-inquiries")) {
    return ["inquiries", "notifications"];
  }
  if (path.startsWith("/api/notifications")) {
    return ["notifications"];
  }
  if (path.startsWith("/api/saved")) {
    return ["saved"];
  }
  if (path.startsWith("/api/support")) {
    return ["tickets", "notifications", "admin"];
  }
  if (path.startsWith("/api/admin")) {
    return ["admin", "venues", "vendors", "payments", "credits", "tickets", "bookings"];
  }
  if (path.startsWith("/api/receiving-accounts")) {
    return ["venues", "vendors", "payments"];
  }
  return [];
}

export function useRealtimeSubscription(
  domains: RealtimeDomain[],
  onUpdate: () => void,
  options?: { enabled?: boolean; debounceMs?: number }
): void {
  const enabled = options?.enabled ?? true;
  const debounceMs = options?.debounceMs ?? 150;
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  const domainKey = domains.join(",");

  useEffect(() => {
    if (!enabled || !domainKey) return;

    const watched = new Set<RealtimeDomain>(domainKey.split(",") as RealtimeDomain[]);
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        onUpdateRef.current();
      }, debounceMs);
    };

    const listener: Listener = (incoming) => {
      if (incoming === "__reconnect__") {
        schedule();
        return;
      }
      for (const d of incoming) {
        if (watched.has(d)) {
          schedule();
          return;
        }
      }
    };

    listeners.add(listener);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        schedule();
      }
    };
    const handleFocus = () => {
      schedule();
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);

    return () => {
      listeners.delete(listener);
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
    };
  }, [enabled, domainKey, debounceMs]);
}
