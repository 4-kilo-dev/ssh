import { CATALOG_CACHE_TAGS, withCatalogCache } from "@/lib/cache-tags";
import { attachVenueStats } from "@/lib/services/list-details-service";
import { listVenues } from "@/lib/services/venue-service";
import { listVendors } from "@/lib/services/vendor-service";

export async function getPublicVenuesCatalog() {
  return withCatalogCache(
    async () => {
      const list = await attachVenueStats(await listVenues({ includeAllStatuses: false }));
      return list.map((venue) => ({
        ...venue,
        contactPhone: null,
        contactEmail: null,
      }));
    },
    ["ssr-venues"],
    [CATALOG_CACHE_TAGS.venues],
    60
  );
}

export async function getPublicVendorsCatalog(limit = 100) {
  return withCatalogCache(
    async () => {
      const list = await listVendors({ includeAllStatuses: false, limit });
      return list.map((vendor) => ({
        ...vendor,
        phone: null,
        email: null,
      }));
    },
    ["ssr-vendors", String(limit)],
    [CATALOG_CACHE_TAGS.vendors],
    60
  );
}
