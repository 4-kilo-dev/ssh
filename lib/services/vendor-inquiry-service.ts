import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../db/client";
import {
  accounts,
  vendorInquiries,
  vendors,
  type Account,
  type VendorInquiry,
  type VendorInquiryStatus,
} from "../db/schema";
import { createNotification } from "./notification-service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface HydratedVendorInquiry {
  id: string;
  vendorId: string;
  vendorName: string;
  vendorCategory: string;
  vendorArea: string | null;
  vendorPhone: string | null;
  vendorEmail: string | null;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  eventDate: string | null;
  detail: string;
  status: VendorInquiryStatus;
  response: string | null;
  createdAt: string;
  updatedAt: string;
}

async function hydrateVendorInquiries(rows: VendorInquiry[]): Promise<HydratedVendorInquiry[]> {
  if (rows.length === 0) return [];
  const db = getDb();

  const vendorIds = Array.from(new Set(rows.map((r) => r.vendorId)));
  const customerIds = Array.from(new Set(rows.map((r) => r.customerId)));

  const [vendorRows, customerRows] = await Promise.all([
    db
      .select({
        id: vendors.id,
        name: vendors.name,
        category: vendors.category,
        area: vendors.area,
        phone: vendors.phone,
        email: vendors.email,
      })
      .from(vendors)
      .where(inArray(vendors.id, vendorIds)),
    db
      .select({
        id: accounts.id,
        name: accounts.name,
        phone: accounts.phone,
      })
      .from(accounts)
      .where(inArray(accounts.id, customerIds)),
  ]);

  const vMap = new Map(vendorRows.map((v) => [v.id, v]));
  const cMap = new Map(customerRows.map((c) => [c.id, c]));

  return rows.map((r) => {
    const v = vMap.get(r.vendorId);
    const c = cMap.get(r.customerId);
    return {
      id: r.id,
      vendorId: r.vendorId,
      vendorName: v?.name ?? "Vendor",
      vendorCategory: v?.category ?? "",
      vendorArea: v?.area ?? null,
      vendorPhone: v?.phone ?? null,
      vendorEmail: v?.email ?? null,
      customerId: r.customerId,
      customerName: c?.name ?? "Customer",
      customerPhone: c?.phone ?? null,
      eventDate: r.eventDate ?? null,
      detail: r.detail,
      status: r.status,
      response: r.response ?? null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  });
}

export async function createVendorInquiry(input: {
  customerId: string;
  vendorId: string;
  eventDate?: string | null;
  detail: string;
}): Promise<HydratedVendorInquiry> {
  if (!UUID_RE.test(input.vendorId)) {
    throw new Error("Vendor not found");
  }
  const detail = input.detail?.trim();
  if (!detail) {
    throw new Error("Inquiry details are required");
  }

  const db = getDb();
  const [vendor] = await db
    .select()
    .from(vendors)
    .where(eq(vendors.id, input.vendorId))
    .limit(1);

  if (!vendor || vendor.status !== "active" || vendor.applicationStatus !== "approved") {
    throw new Error("Vendor not found");
  }

  const [created] = await db
    .insert(vendorInquiries)
    .values({
      vendorId: input.vendorId,
      customerId: input.customerId,
      eventDate: input.eventDate?.trim() || null,
      detail,
      status: "new",
    })
    .returning();

  await createNotification({
    accountId: vendor.ownerId,
    kind: "inquiry",
    title: "New customer inquiry",
    body: `${detail.slice(0, 120)}${input.eventDate ? ` (${input.eventDate})` : ""}`,
    href: `/vendor/inquiries/${created.id}`,
  });

  const [hydrated] = await hydrateVendorInquiries([created]);
  return hydrated;
}

export async function listVendorInquiries(input: {
  caller: Pick<Account, "id" | "role">;
  scope?: string | null;
  vendorId?: string | null;
}): Promise<HydratedVendorInquiry[]> {
  const db = getDb();
  const { caller, scope, vendorId } = input;

  if (vendorId && !UUID_RE.test(vendorId)) {
    return [];
  }

  const conditions = [];

  if (scope === "customer" || caller.role === "user") {
    conditions.push(eq(vendorInquiries.customerId, caller.id));
    if (vendorId) conditions.push(eq(vendorInquiries.vendorId, vendorId));
  } else if (caller.role === "vendor") {
    const owned = await db
      .select({ id: vendors.id })
      .from(vendors)
      .where(eq(vendors.ownerId, caller.id));
    const ownedIds = owned.map((v) => v.id);
    if (ownedIds.length === 0) return [];
    if (vendorId) {
      if (!ownedIds.includes(vendorId)) {
        throw new Error("Not authorized");
      }
      conditions.push(eq(vendorInquiries.vendorId, vendorId));
    } else {
      conditions.push(inArray(vendorInquiries.vendorId, ownedIds));
    }
  } else if (caller.role === "super_admin" || caller.role === "ops_admin") {
    if (vendorId) conditions.push(eq(vendorInquiries.vendorId, vendorId));
  } else {
    conditions.push(eq(vendorInquiries.customerId, caller.id));
    if (vendorId) conditions.push(eq(vendorInquiries.vendorId, vendorId));
  }

  const rows = await db
    .select()
    .from(vendorInquiries)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(vendorInquiries.createdAt))
    .limit(200);

  return hydrateVendorInquiries(rows);
}

export async function getVendorInquiry(input: {
  id: string;
  caller: Pick<Account, "id" | "role">;
}): Promise<HydratedVendorInquiry | null> {
  if (!UUID_RE.test(input.id)) return null;
  const db = getDb();
  const [row] = await db
    .select()
    .from(vendorInquiries)
    .where(eq(vendorInquiries.id, input.id))
    .limit(1);

  if (!row) return null;

  const [vendor] = await db
    .select({ ownerId: vendors.ownerId })
    .from(vendors)
    .where(eq(vendors.id, row.vendorId))
    .limit(1);

  const isCustomer = row.customerId === input.caller.id;
  const isOwner = vendor?.ownerId === input.caller.id;
  const isAdmin = input.caller.role === "super_admin" || input.caller.role === "ops_admin";

  if (!isCustomer && !isOwner && !isAdmin) {
    throw new Error("Not authorized");
  }

  const [hydrated] = await hydrateVendorInquiries([row]);
  return hydrated ?? null;
}

export async function updateVendorInquiry(input: {
  id: string;
  caller: Pick<Account, "id" | "role">;
  status: VendorInquiryStatus;
  response?: string | null;
}): Promise<HydratedVendorInquiry> {
  if (!UUID_RE.test(input.id)) {
    throw new Error("Inquiry not found");
  }
  const db = getDb();
  const [row] = await db
    .select()
    .from(vendorInquiries)
    .where(eq(vendorInquiries.id, input.id))
    .limit(1);

  if (!row) {
    throw new Error("Inquiry not found");
  }

  const [vendor] = await db
    .select({ id: vendors.id, name: vendors.name, ownerId: vendors.ownerId })
    .from(vendors)
    .where(eq(vendors.id, row.vendorId))
    .limit(1);

  const isOwner = vendor?.ownerId === input.caller.id;
  const isAdmin = input.caller.role === "super_admin" || input.caller.role === "ops_admin";
  if (!isOwner && !isAdmin) {
    throw new Error("Not authorized");
  }

  const allowed: VendorInquiryStatus[] = ["responded", "confirmed", "declined"];
  if (!allowed.includes(input.status)) {
    throw new Error("Invalid status");
  }

  const trimmedResponse = input.response?.trim() ?? null;
  if (input.status !== "declined" && !trimmedResponse) {
    throw new Error("Response is required");
  }

  const [updated] = await db
    .update(vendorInquiries)
    .set({
      status: input.status,
      ...(trimmedResponse !== null ? { response: trimmedResponse } : {}),
      updatedAt: new Date(),
    })
    .where(eq(vendorInquiries.id, input.id))
    .returning();

  await createNotification({
    accountId: row.customerId,
    kind: "inquiry",
    title: `${vendor?.name ?? "Vendor"} updated your inquiry (${input.status})`,
    body: trimmedResponse ?? `Your inquiry status is now ${input.status}.`,
    href: `/my-inquiries/${row.id}`,
  });

  const [hydrated] = await hydrateVendorInquiries([updated]);
  return hydrated;
}
