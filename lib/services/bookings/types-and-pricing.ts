import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  bookings,
  halls,
  partnerCreditWallets,
  slotClaims,
  venuePackages,
  type Booking,
  type BookingHall,
} from "../../db/schema";
import { getEffectivePartnerSubscription } from "../subscription-guard";
import type { getVenueById } from "../venue-service";

export class ConflictError extends Error {
  readonly statusCode = 409;
  readonly code: string;
  readonly retryAfterMinutes?: number;

  constructor(code: string, message: string, retryAfterMinutes?: number) {
    super(message);
    this.name = "ConflictError";
    this.code = code;
    this.retryAfterMinutes = retryAfterMinutes;
  }
}

export interface BookingWithHalls extends Booking {
  halls: BookingHall[];
}

export interface CreateBookingInput {
  venueId: string;
  customerId: string;
  hallIds: string[];
  startTime: Date;
  endTime: Date;
  guestCount?: number;
  packageId?: string | null;
  inquiryConversationId?: string | null;
  notes?: string;
}

export interface ConfirmBookingInput {
  bookingId: string;
  callerId: string;
}

export interface CancelBookingInput {
  bookingId: string;
  callerId: string;
  reason?: string;
}

export async function assertPartnerPubliclyBookable(
  partnerType: "venue" | "vendor",
  partnerId: string
) {
  const sub = await getEffectivePartnerSubscription(partnerType, partnerId);
  if (sub.isLocked) {
    throw new Error(
      `${partnerType === "venue" ? "Venue" : "Vendor"} is temporarily unavailable (subscription inactive)`
    );
  }

  const db = getDb();
  const [wallet] = await db
    .select()
    .from(partnerCreditWallets)
    .where(
      and(
        eq(partnerCreditWallets.partnerType, partnerType),
        eq(partnerCreditWallets.partnerId, partnerId)
      )
    )
    .limit(1);

  if (wallet && (!wallet.isCreditListed || wallet.balanceEtb <= 0)) {
    throw new Error(
      `${partnerType === "venue" ? "Venue" : "Vendor"} is temporarily unlisted and cannot accept new bookings until credit is topped up`
    );
  }
}

export async function computeVenueBookingPricing(params: {
  venue: NonNullable<Awaited<ReturnType<typeof getVenueById>>>;
  hallIds: string[];
  startTime: Date;
  endTime: Date;
  guestCount: number;
  packageId?: string | null;
}) {
  const db = getDb();
  const selectedHalls = await db
    .select()
    .from(halls)
    .where(inArray(halls.id, params.hallIds));

  if (selectedHalls.length !== params.hallIds.length) {
    throw new Error("One or more selected halls do not exist");
  }

  for (const h of selectedHalls) {
    if (h.venueId !== params.venue.id) {
      throw new Error(`Hall '${h.name}' does not belong to venue '${params.venue.name}'`);
    }
  }

  const totalCapacity = selectedHalls.reduce((sum, h) => sum + (h.capacity ?? 0), 0);
  if (totalCapacity > 0 && params.guestCount > totalCapacity) {
    throw new Error(`Guest count exceeds selected hall capacity (${totalCapacity})`);
  }

  let resolvedPackageId: string | null = null;
  let resolvedPackageName: string | null = null;
  let unitPriceEtb = 0;
  let subtotalEtb = 0;

  if (params.packageId && typeof params.packageId === "string" && params.packageId.trim()) {
    const [pkg] = await db
      .select()
      .from(venuePackages)
      .where(eq(venuePackages.id, params.packageId.trim()))
      .limit(1);

    if (!pkg || pkg.venueId !== params.venue.id || !pkg.isActive) {
      throw new Error("Selected package is not available for this venue");
    }

    if (pkg.hallId && !params.hallIds.includes(pkg.hallId)) {
      throw new Error("Selected package requires booking its designated hall");
    }

    if (pkg.minGuests !== null && params.guestCount < pkg.minGuests) {
      throw new Error(`Guest count is below package minimum (${pkg.minGuests})`);
    }

    if (pkg.maxGuests !== null && params.guestCount > pkg.maxGuests) {
      throw new Error(`Guest count exceeds package maximum (${pkg.maxGuests})`);
    }

    resolvedPackageId = pkg.id;
    resolvedPackageName = pkg.name;
    unitPriceEtb = pkg.priceEtb;
    subtotalEtb =
      pkg.pricingModel === "per_guest"
        ? pkg.priceEtb * Math.max(1, params.guestCount)
        : pkg.priceEtb;
  } else {
    const EAT_MS = 3 * 3600 * 1000;
    const startEat = new Date(params.startTime.getTime() + EAT_MS);
    const endEat = new Date(params.endTime.getTime() + EAT_MS);
    const sameEatDay = startEat.toISOString().slice(0, 10) === endEat.toISOString().slice(0, 10);
    const startHour = startEat.getUTCHours() + startEat.getUTCMinutes() / 60;
    const endHour = endEat.getUTCHours() + endEat.getUTCMinutes() / 60;
    const daysSpanned = Math.max(
      1,
      Math.ceil((params.endTime.getTime() - params.startTime.getTime()) / (24 * 3600 * 1000))
    );

    let hallsSubtotal = 0;
    for (const hall of selectedHalls) {
      if (sameEatDay && endHour <= 14 && hall.morningPriceEtb !== null) {
        hallsSubtotal += hall.morningPriceEtb;
      } else if (sameEatDay && startHour >= 15 && hall.eveningPriceEtb !== null) {
        hallsSubtotal += hall.eveningPriceEtb;
      } else {
        hallsSubtotal += (hall.pricePerDayEtb ?? 0) * daysSpanned;
      }
    }

    if (hallsSubtotal === 0 && (params.venue.startingPriceEtb ?? 0) > 0) {
      hallsSubtotal = params.venue.startingPriceEtb * daysSpanned;
    }

    unitPriceEtb = hallsSubtotal;
    subtotalEtb = hallsSubtotal;
  }

  let depositRequiredEtb = 0;
  if (subtotalEtb > 0) {
    if (params.venue.depositType === "fixed") {
      depositRequiredEtb = Math.min(subtotalEtb, Math.max(0, params.venue.depositValue));
    } else {
      depositRequiredEtb = Math.round(
        (subtotalEtb * Math.min(100, Math.max(0, params.venue.depositValue))) / 100
      );
    }
  }

  return {
    resolvedPackageId,
    resolvedPackageName,
    unitPriceEtb,
    subtotalEtb,
    depositRequiredEtb,
  };
}

export async function buildOverlapConflictError(
  hallIds: string[],
  startTime: Date,
  endTime: Date
): Promise<ConflictError> {
  const db = getDb();
  const activeClaims = await db
    .select()
    .from(slotClaims)
    .where(and(inArray(slotClaims.hallId, hallIds), eq(slotClaims.status, "active")));

  const overlapping = activeClaims.filter(
    (c) => c.startTime < endTime && c.endTime > startTime
  );

  const refIds = overlapping
    .map((c) => c.referenceId)
    .filter((x): x is string => Boolean(x));

  if (refIds.length > 0) {
    const conflictingBookings = await db
      .select()
      .from(bookings)
      .where(inArray(bookings.id, refIds));

    const now = Date.now();
    const activeHold = conflictingBookings.find(
      (b) =>
        b.status === "requested" &&
        b.holdStage === "checkout_hold" &&
        b.checkoutHoldExpiresAt &&
        b.checkoutHoldExpiresAt.getTime() > now
    );
    if (activeHold?.checkoutHoldExpiresAt) {
      const minsLeft = Math.max(
        1,
        Math.ceil((activeHold.checkoutHoldExpiresAt.getTime() - now) / 60000)
      );
      return new ConflictError(
        "CHECKOUT_HOLD_ACTIVE",
        `Another customer is currently completing a payment transfer for this hall and time (hold expires in ${minsLeft} min).`,
        minsLeft
      );
    }

    const pendingVerification = conflictingBookings.find(
      (b) => b.status === "requested" && b.holdStage === "pending_verification"
    );
    if (pendingVerification) {
      return new ConflictError(
        "PAYMENT_PENDING_VERIFICATION",
        "Another customer has already submitted a payment transfer for this hall and time and is awaiting provider confirmation."
      );
    }
  }

  return new ConflictError(
    "SLOT_UNAVAILABLE",
    "Time slot conflict: One or more selected halls are already booked or held during this time window"
  );
}
