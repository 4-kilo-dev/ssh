"use client";

import { useCallback, useEffect } from "react";
import { usePathname } from "next/navigation";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";

export function DataHydrator() {
  const pathname = usePathname();
  const { hydrateFromServer, hydrateCatalogFromServer, setRole, setSavedState } = useDemo();
  const { status: sessionStatus, account } = useSession();

  const customerOnly = [
    "/my-event",
    "/my-bookings",
    "/my-inquiries",
    "/my-payments",
    "/saved",
    "/profile",
    "/settings",
    "/payments",
    "/inquiries",
    "/bookings",
  ].some((route) => pathname === route || pathname.startsWith(`${route}/`));

  // Keep the legacy store role in step with the real session role.
  useEffect(() => {
    if (sessionStatus !== "authenticated" || !account) return;
    const r = account.role;
    setRole(r === "vendor" ? "vendor" : r === "super_admin" || r === "ops_admin" ? "admin" : "customer");
  }, [sessionStatus, account, setRole]);

  const refreshCatalog = useCallback(() => {
    Promise.all([fetch("/api/venues"), fetch("/api/vendors?limit=100")])
      .then(async ([venueResponse, vendorResponse]) => {
        const venueData = venueResponse.ok ? await venueResponse.json() : { venues: [] };
        const vendorData = vendorResponse.ok ? await vendorResponse.json() : { vendors: [] };
        hydrateCatalogFromServer({
          venues: venueData.venues || [],
          vendors: vendorData.vendors || [],
        });
      })
      .catch(() => hydrateCatalogFromServer({ venues: [], vendors: [] }));
  }, [hydrateCatalogFromServer]);

  const refreshSaved = useCallback(() => {
    if (sessionStatus === "authenticated" && account) {
      fetch("/api/saved")
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data) {
            setSavedState({
              venues: Array.isArray(data.venues) ? data.venues : [],
              vendors: Array.isArray(data.vendors) ? data.vendors : [],
            });
          }
        })
        .catch(() => {});
    } else if (sessionStatus === "unauthenticated") {
      setSavedState({ venues: [], vendors: [] });
    }
  }, [sessionStatus, account, setSavedState]);

  const refreshCustomerBookings = useCallback(() => {
    if (customerOnly && sessionStatus === "authenticated" && account) {
      Promise.all([fetch("/api/venues"), fetch("/api/bookings")])
        .then(async ([venueResponse, bookingResponse]) => {
          const venueData = venueResponse.ok ? await venueResponse.json() : { venues: [] };
          const bookings = bookingResponse.ok ? await bookingResponse.json() : [];
          hydrateFromServer({
            account,
            venues: venueData.venues || [],
            bookings: Array.isArray(bookings) ? bookings : [],
          });
        })
        .catch(() => {});
    }
  }, [customerOnly, sessionStatus, account, hydrateFromServer]);

  // Catalog hydration: once on mount + realtime updates
  useEffect(() => {
    refreshCatalog();
  }, [refreshCatalog]);

  // Saved items hydration: synced with authenticated account.
  useEffect(() => {
    refreshSaved();
  }, [refreshSaved]);

  // Session/booking hydration: when route scope or auth changes.
  useEffect(() => {
    refreshCustomerBookings();
  }, [refreshCustomerBookings]);

  const isTg = pathname === "/tg" || pathname.startsWith("/tg/");

  useRealtimeSubscription(["venues", "vendors"], refreshCatalog, { enabled: !isTg });
  useRealtimeSubscription(["saved"], refreshSaved, {
    enabled: !isTg && sessionStatus === "authenticated",
  });
  useRealtimeSubscription(["bookings", "availability", "payments"], refreshCustomerBookings, {
    enabled: !isTg && customerOnly && sessionStatus === "authenticated",
  });

  return null;
}
