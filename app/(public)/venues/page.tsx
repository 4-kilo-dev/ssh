import { VenueBrowserGate } from "@/components/venues-v2/VenueBrowserGates";
import { getPublicVenuesCatalog } from "@/lib/services/public-catalog";

export const revalidate = 60;

export default async function VenuesPage() {
  const initialVenues = await getPublicVenuesCatalog().catch(() => []);
  return <VenueBrowserGate initialVenues={initialVenues} />;
}
