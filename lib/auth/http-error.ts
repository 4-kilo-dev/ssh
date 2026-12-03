import { NextResponse } from "next/server";
import { ConflictError } from "@/lib/services/booking-service";
import { isSubscriptionLockedError } from "@/lib/services/subscription-guard";

export function apiErrorResponse(err: unknown, fallbackMessage = "Request failed") {
  if (isSubscriptionLockedError(err)) {
    return NextResponse.json(
      {
        error: err.message,
        code: "SUBSCRIPTION_LOCKED",
        partnerType: err.partnerType,
        partnerId: err.partnerId,
        effectiveStatus: err.effectiveStatus,
        annualFeeEtb: err.annualFeeEtb,
      },
      { status: 403 }
    );
  }

  if (err instanceof ConflictError) {
    return NextResponse.json(
      {
        error: err.message,
        code: err.code,
        retryAfterMinutes: err.retryAfterMinutes ?? null,
      },
      { status: 409 }
    );
  }

  const message = err instanceof Error ? err.message : fallbackMessage;
  const lower = message.toLowerCase();
  if (lower.includes("not found")) {
    return NextResponse.json({ error: message }, { status: 404 });
  }
  if (
    lower.includes("unauthorized") ||
    lower.includes("forbidden") ||
    lower.includes("authorized") ||
    lower.includes("not the owner")
  ) {
    return NextResponse.json({ error: message }, { status: 403 });
  }
  if (
    lower.includes("conflict") ||
    lower.includes("already owns") ||
    lower.includes("already exists") ||
    lower.includes("already booked") ||
    lower.includes("double-booking") ||
    lower.includes("exclusion") ||
    lower.includes("overlapping")
  ) {
    return NextResponse.json({ error: message }, { status: 409 });
  }
  return NextResponse.json({ error: message }, { status: 400 });
}
