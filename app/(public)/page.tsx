import { Suspense } from "react";
import { LandingPage } from "@/components/LandingPage";
import { getPublicVendorsCatalog, getPublicVenuesCatalog } from "@/lib/services/public-catalog";

export const revalidate = 60;

export default async function HomePage() {
  const [initialVenues, initialVendors] = await Promise.all([
    getPublicVenuesCatalog().catch(() => []),
    getPublicVendorsCatalog().catch(() => []),
  ]);

  return (
    <Suspense fallback={null}>
      <LandingPage initialVenues={initialVenues} initialVendors={initialVendors} />
    </Suspense>
  );
}
