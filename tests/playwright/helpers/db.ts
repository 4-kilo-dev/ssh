import "dotenv/config";
import { Client } from "pg";

export const DATABASE_URL =
  process.env.DATABASE_URL || "postgres://addisvenue:addisvenue@localhost:5434/addisvenue";

export async function withDb<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export interface HallFixture {
  id: string;
  venueId: string;
  name: string;
  capacity: number;
  pricePerDayEtb: number;
  morningPriceEtb: number | null;
  eveningPriceEtb: number | null;
}

export interface PackageFixture {
  id: string;
  venueId: string;
  hallId: string | null;
  name: string;
  pricingModel: string;
  priceEtb: number;
  minGuests: number | null;
  maxGuests: number | null;
  isActive: boolean;
}

export interface VenueFixture {
  id: string;
  name: string;
  area: string;
  startingPriceEtb: number;
  listingStatus: string;
  halls: HallFixture[];
  packages: PackageFixture[];
}

export const SKYLIGHT_VENUE_ID = "be229b4c-65ff-4574-bb3b-85281465ab20";

export async function getSkylightFixture(): Promise<VenueFixture> {
  return withDb(async (db) => {
    const vRes = await db.query<{
      id: string;
      name: string;
      area: string;
      starting_price_etb: number;
      listing_status: string;
    }>(
      `SELECT id, name, area, starting_price_etb, listing_status
       FROM venues WHERE id = $1 LIMIT 1`,
      [SKYLIGHT_VENUE_ID]
    );
    const v = vRes.rows[0];
    if (!v) throw new Error(`Skylight venue (${SKYLIGHT_VENUE_ID}) not found in database`);

    const hRes = await db.query<{
      id: string;
      venue_id: string;
      name: string;
      capacity: number;
      price_per_day_etb: number;
      morning_price_etb: number | null;
      evening_price_etb: number | null;
    }>(
      `SELECT id, venue_id, name, capacity, price_per_day_etb, morning_price_etb, evening_price_etb
       FROM halls WHERE venue_id = $1 ORDER BY capacity ASC`,
      [v.id]
    );

    const pRes = await db.query<{
      id: string;
      venue_id: string;
      hall_id: string | null;
      name: string;
      pricing_model: string;
      price_etb: number;
      min_guests: number | null;
      max_guests: number | null;
      is_active: boolean;
    }>(
      `SELECT id, venue_id, hall_id, name, pricing_model, price_etb, min_guests, max_guests, is_active
       FROM venue_packages WHERE venue_id = $1 AND is_active = true ORDER BY price_etb ASC`,
      [v.id]
    );

    return {
      id: v.id,
      name: v.name,
      area: v.area,
      startingPriceEtb: Number(v.starting_price_etb ?? 0),
      listingStatus: v.listing_status,
      halls: hRes.rows.map((h) => ({
        id: h.id,
        venueId: h.venue_id,
        name: h.name,
        capacity: Number(h.capacity),
        pricePerDayEtb: Number(h.price_per_day_etb ?? 0),
        morningPriceEtb: h.morning_price_etb !== null ? Number(h.morning_price_etb) : null,
        eveningPriceEtb: h.evening_price_etb !== null ? Number(h.evening_price_etb) : null,
      })),
      packages: pRes.rows.map((p) => ({
        id: p.id,
        venueId: p.venue_id,
        hallId: p.hall_id,
        name: p.name,
        pricingModel: p.pricing_model,
        priceEtb: Number(p.price_etb),
        minGuests: p.min_guests !== null ? Number(p.min_guests) : null,
        maxGuests: p.max_guests !== null ? Number(p.max_guests) : null,
        isActive: p.is_active,
      })),
    };
  });
}

export async function getPublishedVenuesWithDetails(): Promise<VenueFixture[]> {
  return withDb(async (db) => {
    const vRes = await db.query<{
      id: string;
      name: string;
      area: string;
      starting_price_etb: number;
      listing_status: string;
    }>(
      `SELECT id, name, area, starting_price_etb, listing_status
       FROM venues WHERE listing_status = 'published' ORDER BY name ASC`
    );
    const hRes = await db.query<{
      id: string;
      venue_id: string;
      name: string;
      capacity: number;
      price_per_day_etb: number;
      morning_price_etb: number | null;
      evening_price_etb: number | null;
    }>(
      `SELECT id, venue_id, name, capacity, price_per_day_etb, morning_price_etb, evening_price_etb
       FROM halls ORDER BY capacity ASC`
    );
    const pRes = await db.query<{
      id: string;
      venue_id: string;
      hall_id: string | null;
      name: string;
      pricing_model: string;
      price_etb: number;
      min_guests: number | null;
      max_guests: number | null;
      is_active: boolean;
    }>(
      `SELECT id, venue_id, hall_id, name, pricing_model, price_etb, min_guests, max_guests, is_active
       FROM venue_packages WHERE is_active = true`
    );

    const hallsByVenue = new Map<string, HallFixture[]>();
    for (const h of hRes.rows) {
      const list = hallsByVenue.get(h.venue_id) ?? [];
      list.push({
        id: h.id,
        venueId: h.venue_id,
        name: h.name,
        capacity: Number(h.capacity),
        pricePerDayEtb: Number(h.price_per_day_etb ?? 0),
        morningPriceEtb: h.morning_price_etb !== null ? Number(h.morning_price_etb) : null,
        eveningPriceEtb: h.evening_price_etb !== null ? Number(h.evening_price_etb) : null,
      });
      hallsByVenue.set(h.venue_id, list);
    }

    const pkgsByVenue = new Map<string, PackageFixture[]>();
    for (const p of pRes.rows) {
      const list = pkgsByVenue.get(p.venue_id) ?? [];
      list.push({
        id: p.id,
        venueId: p.venue_id,
        hallId: p.hall_id,
        name: p.name,
        pricingModel: p.pricing_model,
        priceEtb: Number(p.price_etb),
        minGuests: p.min_guests !== null ? Number(p.min_guests) : null,
        maxGuests: p.max_guests !== null ? Number(p.max_guests) : null,
        isActive: p.is_active,
      });
      pkgsByVenue.set(p.venue_id, list);
    }

    return vRes.rows.map((v) => ({
      id: v.id,
      name: v.name,
      area: v.area,
      startingPriceEtb: Number(v.starting_price_etb ?? 0),
      listingStatus: v.listing_status,
      halls: hallsByVenue.get(v.id) ?? [],
      packages: pkgsByVenue.get(v.id) ?? [],
    }));
  });
}

export async function getFirstOpenDateForHall(
  hallId: string,
  minDaysFromNow = 120,
  excludeDates: Set<string> = new Set()
): Promise<string> {
  return withDb(async (db) => {
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() + minDaysFromNow);

    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 180);

    const res = await db.query<{ start_time: Date; end_time: Date }>(
      `SELECT start_time, end_time
       FROM slot_claims
       WHERE hall_id = $1 AND status = 'active' AND end_time >= $2 AND start_time <= $3`,
      [hallId, start.toISOString(), end.toISOString()]
    );

    for (let i = 0; i < 180; i++) {
      const candidate = new Date(start);
      candidate.setUTCDate(start.getUTCDate() + i);
      const key = candidate.toISOString().slice(0, 10);
      if (excludeDates.has(key)) continue;

      const dayStart = new Date(`${key}T00:00:00.000Z`).getTime();
      const dayEnd = new Date(`${key}T23:59:59.999Z`).getTime();
      const overlaps = res.rows.some(
        (r) => new Date(r.start_time).getTime() < dayEnd && new Date(r.end_time).getTime() > dayStart
      );
      if (!overlaps) return key;
    }

    throw new Error(`No open date found for hall ${hallId} in range`);
  });
}

export async function getFirstVendor(): Promise<{
  id: string;
  name: string;
  category: string;
  area: string | null;
}> {
  return withDb(async (db) => {
    const res = await db.query<{
      id: string;
      name: string;
      category: string;
      area: string | null;
    }>(
      `SELECT v.id, v.name, v.category, v.area
       FROM vendors v
       LEFT JOIN partner_credit_wallets w
         ON w.partner_type = 'vendor' AND w.partner_id = v.id
       LEFT JOIN subscriptions s
         ON s.partner_type = 'vendor' AND s.partner_id = v.id
       WHERE v.verified = true
         AND v.status = 'active'
         AND v.application_status = 'approved'
         AND (w.id IS NULL OR (w.balance_etb > 0 AND w.is_credit_listed = true))
         AND (s.id IS NULL OR s.status IN ('active', 'onboarding_grace'))
       ORDER BY v.name ASC LIMIT 1`
    );
    const v = res.rows[0];
    if (!v) throw new Error("No publicly visible verified vendor found");
    return v;
  });
}

export interface WalletSnapshot {
  balanceEtb: number;
  totalCommissionDeductedEtb: number;
  isCreditListed: boolean;
}

export async function getWalletSnapshot(
  partnerType: "venue" | "vendor",
  partnerId: string
): Promise<WalletSnapshot | null> {
  return withDb(async (db) => {
    const res = await db.query<{
      balance_etb: number;
      total_commission_deducted_etb: number;
      is_credit_listed: boolean;
    }>(
      `SELECT balance_etb, total_commission_deducted_etb, is_credit_listed
       FROM partner_credit_wallets
       WHERE partner_type = $1 AND partner_id = $2 LIMIT 1`,
      [partnerType, partnerId]
    );
    if (!res.rows[0]) return null;
    return {
      balanceEtb: Number(res.rows[0].balance_etb),
      totalCommissionDeductedEtb: Number(res.rows[0].total_commission_deducted_etb),
      isCreditListed: Boolean(res.rows[0].is_credit_listed),
    };
  });
}

export async function getWalletBalance(
  partnerType: "venue" | "vendor",
  partnerId: string
): Promise<number | null> {
  const snap = await getWalletSnapshot(partnerType, partnerId);
  return snap ? snap.balanceEtb : null;
}

export async function setWalletBalance(
  partnerType: "venue" | "vendor",
  partnerId: string,
  balanceEtb: number,
  isCreditListed = true
): Promise<void> {
  return withDb(async (db) => {
    await db.query(
      `UPDATE partner_credit_wallets SET balance_etb = $3, is_credit_listed = $4, updated_at = NOW()
       WHERE partner_type = $1 AND partner_id = $2`,
      [partnerType, partnerId, balanceEtb, isCreditListed]
    );
  });
}

export interface CleanupTracker {
  bookingIds: Set<string>;
  inquiryConversationIds: Set<string>;
  vendorInquiryIds: Set<string>;
  paymentIds: Set<string>;
  slotClaimIds: Set<string>;
  creditRestore?: {
    partnerType: "venue" | "vendor";
    partnerId: string;
    balanceEtb: number;
    totalCommissionDeductedEtb?: number;
    isCreditListed?: boolean;
  };
  trackBooking(id?: string | null): void;
  trackInquiry(id?: string | null): void;
  trackVendorInquiry(id?: string | null): void;
  trackPayment(id?: string | null): void;
  trackSlotClaim(id?: string | null): void;
  cleanup(): Promise<void>;
}

export function createCleanupTracker(): CleanupTracker {
  const tracker: CleanupTracker = {
    bookingIds: new Set(),
    inquiryConversationIds: new Set(),
    vendorInquiryIds: new Set(),
    paymentIds: new Set(),
    slotClaimIds: new Set(),
    trackBooking(id) {
      if (id) tracker.bookingIds.add(id);
    },
    trackInquiry(id) {
      if (id) tracker.inquiryConversationIds.add(id);
    },
    trackVendorInquiry(id) {
      if (id) tracker.vendorInquiryIds.add(id);
    },
    trackPayment(id) {
      if (id) tracker.paymentIds.add(id);
    },
    trackSlotClaim(id) {
      if (id) tracker.slotClaimIds.add(id);
    },
    async cleanup() {
      const bookingIds = Array.from(tracker.bookingIds);
      const inquiryIds = Array.from(tracker.inquiryConversationIds);
      const vendorInquiryIds = Array.from(tracker.vendorInquiryIds);
      const paymentIds = Array.from(tracker.paymentIds);
      const slotClaimIds = Array.from(tracker.slotClaimIds);
      const targetIds = [...bookingIds, ...inquiryIds, ...vendorInquiryIds, ...paymentIds];

      if (
        bookingIds.length === 0 &&
        inquiryIds.length === 0 &&
        vendorInquiryIds.length === 0 &&
        paymentIds.length === 0 &&
        slotClaimIds.length === 0 &&
        !tracker.creditRestore
      ) {
        return;
      }

      await withDb(async (db) => {
        if (paymentIds.length > 0) {
          await db.query(`DELETE FROM partner_credit_ledger WHERE payment_transaction_id = ANY($1::uuid[])`, [paymentIds]).catch(() => {});
          await db.query(`DELETE FROM commission_ledger WHERE payment_transaction_id = ANY($1::uuid[])`, [paymentIds]).catch(() => {});
          await db.query(`DELETE FROM payment_transactions WHERE id = ANY($1::uuid[])`, [paymentIds]);
        }

        if (bookingIds.length > 0) {
          await db.query(`DELETE FROM partner_credit_ledger WHERE reference_id = ANY($1::uuid[])`, [bookingIds]).catch(() => {});
          await db.query(`DELETE FROM partner_credit_ledger WHERE deal_type = 'booking' AND deal_id = ANY($1::uuid[])`, [bookingIds]).catch(() => {});
          await db.query(`DELETE FROM commission_ledger WHERE deal_type = 'booking' AND deal_id = ANY($1::uuid[])`, [bookingIds]).catch(() => {});
          await db.query(`DELETE FROM payment_transactions WHERE booking_id = ANY($1::uuid[])`, [bookingIds]);
          const claimRes = await db.query<{ slot_claim_id: string }>(
            `SELECT slot_claim_id FROM booking_halls WHERE booking_id = ANY($1::uuid[])`,
            [bookingIds]
          );
          const linkedClaimIds = claimRes.rows.map((r) => r.slot_claim_id);
          await db.query(`DELETE FROM booking_halls WHERE booking_id = ANY($1::uuid[])`, [bookingIds]);
          await db.query(`DELETE FROM bookings WHERE id = ANY($1::uuid[])`, [bookingIds]);
          const allClaims = Array.from(new Set([...linkedClaimIds, ...slotClaimIds]));
          if (allClaims.length > 0) {
            await db.query(`DELETE FROM slot_claims WHERE id = ANY($1::uuid[])`, [allClaims]);
          }
        } else if (slotClaimIds.length > 0) {
          await db.query(`DELETE FROM slot_claims WHERE id = ANY($1::uuid[])`, [slotClaimIds]);
        }

        if (inquiryIds.length > 0) {
          await db.query(`DELETE FROM chat_moderation_flags WHERE thread_id = ANY($1::uuid[])`, [inquiryIds]).catch(() => {});
          await db.query(`DELETE FROM inquiry_messages WHERE conversation_id = ANY($1::uuid[])`, [inquiryIds]);
          await db.query(`DELETE FROM bookings WHERE inquiry_conversation_id = ANY($1::uuid[])`, [inquiryIds]).catch(() => {});
          await db.query(`DELETE FROM inquiry_conversations WHERE id = ANY($1::uuid[])`, [inquiryIds]);
        }

        if (vendorInquiryIds.length > 0) {
          await db.query(`DELETE FROM chat_moderation_flags WHERE thread_id = ANY($1::uuid[])`, [vendorInquiryIds]).catch(() => {});
          await db.query(`DELETE FROM payment_transactions WHERE vendor_inquiry_id = ANY($1::uuid[])`, [vendorInquiryIds]);
          await db.query(`DELETE FROM vendor_inquiry_messages WHERE inquiry_id = ANY($1::uuid[])`, [vendorInquiryIds]);
          await db.query(`DELETE FROM vendor_inquiries WHERE id = ANY($1::uuid[])`, [vendorInquiryIds]);
        }

        if (targetIds.length > 0) {
          await db.query(`DELETE FROM audit_logs WHERE target_id = ANY($1::text[])`, [targetIds]).catch(() => {});
          for (const id of targetIds) {
            await db.query(`DELETE FROM notifications WHERE href LIKE $1`, [`%${id}%`]).catch(() => {});
          }
        }

        if (tracker.creditRestore) {
          const {
            partnerType,
            partnerId,
            balanceEtb,
            totalCommissionDeductedEtb,
            isCreditListed = true,
          } = tracker.creditRestore;
          if (typeof totalCommissionDeductedEtb === "number") {
            await db.query(
              `UPDATE partner_credit_wallets
               SET balance_etb = $3,
                   total_commission_deducted_etb = $4,
                   is_credit_listed = $5,
                   delisted_alerted_at = NULL,
                   low_credit_alerted_at = NULL,
                   updated_at = NOW()
               WHERE partner_type = $1 AND partner_id = $2`,
              [partnerType, partnerId, balanceEtb, totalCommissionDeductedEtb, isCreditListed]
            );
          } else {
            await db.query(
              `UPDATE partner_credit_wallets
               SET balance_etb = $3, is_credit_listed = $4, updated_at = NOW()
               WHERE partner_type = $1 AND partner_id = $2`,
              [partnerType, partnerId, balanceEtb, isCreditListed]
            );
          }
        }
      });

      tracker.bookingIds.clear();
      tracker.inquiryConversationIds.clear();
      tracker.vendorInquiryIds.clear();
      tracker.paymentIds.clear();
      tracker.slotClaimIds.clear();
      tracker.creditRestore = undefined;
    },
  };

  return tracker;
}
