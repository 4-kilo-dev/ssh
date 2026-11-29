"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";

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

  // Catalog hydration: once on mount (actions are stable, so this never re-fires).
  useEffect(() => {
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

  // Saved items hydration: synced with authenticated account.
  useEffect(() => {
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

  // Session/booking hydration: only when route scope or auth changes.
  useEffect(() => {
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

  return null;
}
