import { eq, inArray } from "drizzle-orm";
import { getDb } from "../../db/client";
import { accounts, vendors, venues, type PartnerType } from "../../db/schema";
import { notifyAccountViaTelegram, notifyVenueStaff } from "@/lib/telegram-bot";
import { createNotification } from "../notification-service";
import { getBaseAppUrl } from "../settlement/helpers";

export type CreditAlertEvent = "delisted" | "low_credit" | null;

export async function dispatchCreditAlertNotifications(params: {
  partnerType: PartnerType;
  partnerId: string;
  newBalanceEtb: number;
  relistingFloorEtb: number;
  alertEvent: CreditAlertEvent;
}) {
  if (!params.alertEvent) return;
  try {
    const db = getDb();
    let partnerName = params.partnerType === "venue" ? "Your venue" : "Your vendor profile";
    let ownerAccountId: string | null = null;
    const href =
      params.partnerType === "venue"
        ? `/manager/venue?venueId=${params.partnerId}&tab=settlements`
        : "/vendor/fee-statements";

    if (params.partnerType === "venue") {
      const [v] = await db
        .select({ name: venues.name, managerId: venues.managerId })
        .from(venues)
        .where(eq(venues.id, params.partnerId))
        .limit(1);
      if (v) {
        partnerName = v.name;
        ownerAccountId = v.managerId ?? null;
      }
    } else {
      const [v] = await db
        .select({ name: vendors.name, ownerId: vendors.ownerId })
        .from(vendors)
        .where(eq(vendors.id, params.partnerId))
        .limit(1);
      if (v) {
        partnerName = v.name;
        ownerAccountId = v.ownerId;
      }
    }

    const isDelisted = params.alertEvent === "delisted";
    const title = isDelisted
      ? `Listing paused: credit balance exhausted (${params.newBalanceEtb.toLocaleString()} ETB)`
      : `Low credit warning (${params.newBalanceEtb.toLocaleString()} ETB left)`;
    const body = isDelisted
      ? `${partnerName} is now hidden from customer discovery because credit dropped to ETB ${params.newBalanceEtb.toLocaleString()}. Top up to reach at least ETB ${params.relistingFloorEtb.toLocaleString()} to relist.`
      : `${partnerName} has ETB ${params.newBalanceEtb.toLocaleString()} remaining in commission credits. Top up soon to avoid automatic delisting.`;

    if (params.partnerType === "venue") {
      await notifyVenueStaff(params.partnerId, {
        title,
        body,
        actionText: "Top Up Credit",
        actionUrl: `${getBaseAppUrl()}${href}`,
      });
    } else if (ownerAccountId) {
      await notifyAccountViaTelegram(ownerAccountId, {
        title,
        body,
        actionText: "Top Up Credit",
        actionUrl: `${getBaseAppUrl()}${href}`,
      });
    }

    if (ownerAccountId) {
      await createNotification({
        accountId: ownerAccountId,
        kind: "payment",
        title,
        body,
        href,
      });
    }

    // Notify Ops & Super Admins so workers can call & follow up
    const opsAccounts = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(inArray(accounts.role, ["ops_admin", "super_admin"]));

    for (const ops of opsAccounts) {
      await createNotification({
        accountId: ops.id,
        kind: "payment",
        title: isDelisted
          ? `Partner delisted: ${partnerName} (ETB ${params.newBalanceEtb.toLocaleString()})`
          : `Low credit alert: ${partnerName} (ETB ${params.newBalanceEtb.toLocaleString()})`,
        body: `Call & remind ${partnerName} to top up credit (balance: ETB ${params.newBalanceEtb.toLocaleString()}).`,
        href: "/admin?tab=settlements",
      });
    }
  } catch (err) {
    console.error("[credit-service] alert notification error:", err);
  }
}
