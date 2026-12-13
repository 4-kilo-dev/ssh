import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../db/client";
import { savedVendors, savedVenues, vendors, venues } from "../db/schema";
import { attachVenueStats } from "./list-details-service";
import { publishDataChanged } from "../realtime/notify";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getSavedForAccount(accountId: string) {
  const db = getDb();

  const [venueRows, vendorRows] = await Promise.all([
    db
      .select({ venueId: savedVenues.venueId })
      .from(savedVenues)
      .where(eq(savedVenues.accountId, accountId))
      .orderBy(desc(savedVenues.createdAt)),
    db
      .select({ vendorId: savedVendors.vendorId })
      .from(savedVendors)
      .where(eq(savedVendors.accountId, accountId))
      .orderBy(desc(savedVendors.createdAt)),
  ]);

  const venueIds = venueRows.map((r) => r.venueId);
  const vendorIds = vendorRows.map((r) => r.vendorId);

  const [rawVenueItems, vendorItems] = await Promise.all([
    venueIds.length > 0
      ? db
          .select()
          .from(venues)
          .where(and(inArray(venues.id, venueIds), eq(venues.listingStatus, "published")))
      : Promise.resolve([]),
    vendorIds.length > 0
      ? db
          .select()
          .from(vendors)
          .where(
            and(
              inArray(vendors.id, vendorIds),
              eq(vendors.status, "active"),
              eq(vendors.applicationStatus, "approved")
            )
          )
      : Promise.resolve([]),
  ]);

  const venueItems = await attachVenueStats(rawVenueItems);

  return {
    venues: venueIds,
    vendors: vendorIds,
    venueItems,
    vendorItems,
  };
}

export async function setSavedItem(input: {
  accountId: string;
  type: "venue" | "vendor";
  id: string;
  saved: boolean;
}) {
  if (!UUID_RE.test(input.id)) {
    throw new Error("Invalid item ID");
  }

  const db = getDb();

  if (input.type === "venue") {
    if (input.saved) {
      const [exists] = await db
        .select({ id: venues.id })
        .from(venues)
        .where(eq(venues.id, input.id))
        .limit(1);
      if (!exists) throw new Error("Venue not found");
      await db
        .insert(savedVenues)
        .values({ accountId: input.accountId, venueId: input.id })
        .onConflictDoNothing();
    } else {
      await db
        .delete(savedVenues)
        .where(and(eq(savedVenues.accountId, input.accountId), eq(savedVenues.venueId, input.id)));
    }
  } else {
    if (input.saved) {
      const [exists] = await db
        .select({ id: vendors.id })
        .from(vendors)
        .where(eq(vendors.id, input.id))
        .limit(1);
      if (!exists) throw new Error("Vendor not found");
      await db
        .insert(savedVendors)
        .values({ accountId: input.accountId, vendorId: input.id })
        .onConflictDoNothing();
    } else {
      await db
        .delete(savedVendors)
        .where(and(eq(savedVendors.accountId, input.accountId), eq(savedVendors.vendorId, input.id)));
    }
  }

  publishDataChanged({
    domains: ["saved"],
    recipientAccountIds: [input.accountId],
  }).catch(() => {});

  return getSavedForAccount(input.accountId);
}
