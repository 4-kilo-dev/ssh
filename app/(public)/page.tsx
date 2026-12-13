import { LandingPage } from "@/components/LandingPage";
import { getPublicVenuesCatalog } from "@/lib/services/public-catalog";

export const revalidate = 60;

export default async function HomePage() {
  const initialVenues = await getPublicVenuesCatalog().catch(() => []);
  return <LandingPage initialVenues={initialVenues} />;
}
