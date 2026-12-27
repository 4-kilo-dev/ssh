"use client";

import { useCallback, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import { fetchCachedJson } from "@/lib/client-cache";

export function DataHydrator() {
  const pathname = usePathname();
  const { venues, hydrateFromServer, hydrateCatalogFromServer, setRole, setSavedState } = useDemo();
  const { status: sessionStatus, account } = useSession();

  const isTg = pathname === "/tg" || pathname.startsWith("/tg/");
  const isWorkspaceOrAuth = [
    "/admin",
    "/manager",
    "/vendor",
    "/login",
    "/register",
    "/forgot-password",
    "/reset-password",
  ].some((route) => pathname === route || pathname.startsWith(`${route}/`));

  const needsVenues =
    !isTg &&
    (pathname === "/" ||
      pathname === "/venues" ||
      pathname.startsWith("/venues/") ||
      pathname === "/my-event" ||
      pathname === "/bookings" ||
      pathname.startsWith("/bookings/"));

  const needsVendors =
    !isTg &&
    (pathname === "/vendors" ||
      pathname.startsWith("/vendors/") ||
      pathname.startsWith("/venues/"));

  const needsCatalog = needsVenues || needsVendors;
  const latestVenuesRef = useRef<any[] | undefined>(undefined);
  const latestVendorsRef = useRef<any[] | undefined>(undefined);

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

  const refreshCatalog = useCallback(
    (force = false) => {
      if (!needsCatalog) return;
      if (!force && pathname === "/" && venues.length > 0 && !needsVendors) {
        return;
      }
      Promise.all([
        needsVenues
          ? fetchCachedJson<{ venues?: any[] }>("/api/venues", { force }).catch(() => ({ venues: [] }))
          : Promise.resolve(null),
        needsVendors
          ? fetchCachedJson<{ vendors?: any[] }>("/api/vendors?limit=100", { force }).catch(() => ({
              vendors: [],
            }))
          : Promise.resolve(null),
      ])
        .then(([venueData, vendorData]) => {
          if (venueData) latestVenuesRef.current = venueData.venues || [];
          if (vendorData) latestVendorsRef.current = vendorData.vendors || [];
          hydrateCatalogFromServer({
            venues: latestVenuesRef.current ?? [],
            vendors: latestVendorsRef.current ?? [],
          });
        })
        .catch(() =>
          hydrateCatalogFromServer({
            venues: latestVenuesRef.current ?? [],
            vendors: latestVendorsRef.current ?? [],
          })
        );
    },
    [needsCatalog, needsVenues, needsVendors, pathname, venues.length, hydrateCatalogFromServer]
  );

  const refreshSaved = useCallback(
    (force = false) => {
      if (isTg || isWorkspaceOrAuth) return;
      if (sessionStatus === "authenticated" && account) {
        fetchCachedJson<{ venues?: any[]; vendors?: any[] }>("/api/saved", { force, ttlMs: 15_000 })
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
    },
    [isTg, isWorkspaceOrAuth, sessionStatus, account, setSavedState]
  );

  const refreshCustomerBookings = useCallback(
    (force = false) => {
      if (!isTg && customerOnly && sessionStatus === "authenticated" && account) {
        fetchCachedJson<any[]>("/api/bookings", { force, ttlMs: 15_000 })
          .then((bookings) => {
            hydrateFromServer({
              account,
              venues: latestVenuesRef.current ?? [],
              bookings: Array.isArray(bookings) ? bookings : [],
            });
          })
          .catch(() => {});
      }
    },
    [isTg, customerOnly, sessionStatus, account, hydrateFromServer]
  );

  // Catalog hydration: route-scoped + cached + realtime updates
  useEffect(() => {
    refreshCatalog(false);
  }, [refreshCatalog]);

  // Saved items hydration: synced with authenticated account on customer/public routes.
  useEffect(() => {
    refreshSaved(false);
  }, [refreshSaved]);

  // Session/booking hydration: when route scope or auth changes.
  useEffect(() => {
    refreshCustomerBookings(false);
  }, [refreshCustomerBookings]);

  useRealtimeSubscription(["venues", "vendors"], () => refreshCatalog(true), {
    enabled: needsCatalog,
  });
  useRealtimeSubscription(["saved"], () => refreshSaved(true), {
    enabled: !isTg && !isWorkspaceOrAuth && sessionStatus === "authenticated",
  });
  useRealtimeSubscription(["bookings", "availability", "payments"], () => refreshCustomerBookings(true), {
    enabled: !isTg && customerOnly && sessionStatus === "authenticated",
  });

  return null;
}
