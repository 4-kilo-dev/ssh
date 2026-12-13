"use client";

import { useEffect } from "react";
import { VenueBrowser } from "@/components/CoreFlow";
import { TgVenueBrowser } from "@/components/tg/TgVenueBrowser";
import { useDemo } from "@/lib/store";

/** /venues: use the original venue cards and controls with the expanded filters. */
export function VenueBrowserGate({ initialVenues = [] }: { initialVenues?: any[] }) {
  const { venues, vendors, hydrateCatalogFromServer } = useDemo();

  useEffect(() => {
    if (venues.length === 0 && initialVenues.length > 0) {
      hydrateCatalogFromServer({ venues: initialVenues, vendors });
    }
  }, [venues.length, initialVenues, vendors, hydrateCatalogFromServer]);

  return <VenueBrowser />;
}

/** /tg/venues: keep the original Mini App venue UI. */
export function TgVenueBrowserGate() {
  return <TgVenueBrowser />;
}
