import { desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  chatModerationFlags,
  chatModerationRules,
  inquiryConversations,
  inquiryMessages,
  vendorInquiries,
  vendorInquiryMessages,
  vendors,
  venues,
  type ChatModerationRule,
  type ModerationRuleAction,
  type ModerationRuleType,
} from "../../db/schema";
import { CATALOG_CACHE_TAGS, revalidateCatalogTag } from "@/lib/cache-tags";
import { logAuditEvent } from "../audit-service";
import { isPlatformOpsRole } from "../venue-staff-service";
import { validateSafeModerationRegex } from "./engine";
import { evaluateChatMessage, getCachedActiveModerationRules } from "./evaluator";

export async function listModerationRules(callerId: string) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: Operations or Super Admin access required");
  }
  return await db
    .select()
    .from(chatModerationRules)
    .orderBy(desc(chatModerationRules.createdAt));
}

export async function createModerationRule(input: {
  callerId: string;
  name: string;
  ruleType: ModerationRuleType;
  pattern: string;
  action?: ModerationRuleAction;
  description?: string | null;
}) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller || caller.role !== "super_admin") {
    throw new Error("Unauthorized: super_admin required to create chat moderation patterns");
  }

  const name = input.name?.trim();
  const pattern = input.pattern?.trim();
  if (!name || !pattern) {
    throw new Error("name and pattern are required");
  }

  if (input.ruleType === "regex") {
    validateSafeModerationRegex(pattern);
  }

  const action: ModerationRuleAction = input.action ?? "warn_and_flag";
  const [rule] = await db
    .insert(chatModerationRules)
    .values({
      name,
      ruleType: input.ruleType,
      pattern,
      action: input.ruleType === "allowlist" ? "warn_and_flag" : action,
      description: input.description?.trim() || null,
      isActive: true,
      createdById: input.callerId,
    })
    .returning();

  revalidateCatalogTag(CATALOG_CACHE_TAGS.moderationRules);

  await logAuditEvent({
    actorId: input.callerId,
    action: "moderation.rule_created",
    targetType: "chat_moderation_rule",
    targetId: rule.id,
    metadata: { name: rule.name, ruleType: rule.ruleType, action: rule.action },
  });

  return rule;
}

export async function updateModerationRule(input: {
  callerId: string;
  ruleId: string;
  name?: string;
  pattern?: string;
  action?: ModerationRuleAction;
  description?: string | null;
  isActive?: boolean;
}) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller || caller.role !== "super_admin") {
    throw new Error("Unauthorized: super_admin required to modify chat moderation rules");
  }

  const [existing] = await db
    .select()
    .from(chatModerationRules)
    .where(eq(chatModerationRules.id, input.ruleId))
    .limit(1);
  if (!existing) throw new Error("Moderation rule not found");

  const patch: Partial<typeof chatModerationRules.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (typeof input.name === "string" && input.name.trim()) patch.name = input.name.trim();
  if (typeof input.pattern === "string") {
    const trimmed = input.pattern.trim();
    if (!trimmed) throw new Error("pattern cannot be empty");
    if (existing.ruleType === "regex") validateSafeModerationRegex(trimmed);
    patch.pattern = trimmed;
  }
  if (input.action !== undefined) patch.action = input.action;
  if (input.description !== undefined) patch.description = input.description?.trim() || null;
  if (input.isActive !== undefined) patch.isActive = input.isActive;

  const [updated] = await db
    .update(chatModerationRules)
    .set(patch)
    .where(eq(chatModerationRules.id, input.ruleId))
    .returning();

  revalidateCatalogTag(CATALOG_CACHE_TAGS.moderationRules);

  await logAuditEvent({
    actorId: input.callerId,
    action: "moderation.rule_updated",
    targetType: "chat_moderation_rule",
    targetId: updated.id,
    metadata: { isActive: updated.isActive, action: updated.action },
  });

  return updated;
}

export async function deleteModerationRule(callerId: string, ruleId: string) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller || caller.role !== "super_admin") {
    throw new Error("Unauthorized: super_admin required to delete chat moderation rules");
  }

  await db.delete(chatModerationRules).where(eq(chatModerationRules.id, ruleId));
  revalidateCatalogTag(CATALOG_CACHE_TAGS.moderationRules);
}

export async function testModerationSample(input: {
  callerId: string;
  sampleText: string;
  draftRuleType?: ModerationRuleType;
  draftPattern?: string;
  draftAction?: ModerationRuleAction;
}) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: Operations or Super Admin access required");
  }

  const activeRules = await getCachedActiveModerationRules();

  const rulesToTest = [...activeRules];
  if (input.draftPattern?.trim() && input.draftRuleType) {
    if (input.draftRuleType === "regex") {
      validateSafeModerationRegex(input.draftPattern.trim());
    }
    rulesToTest.push({
      id: "draft-preview",
      name: "Draft Pattern Preview",
      ruleType: input.draftRuleType,
      pattern: input.draftPattern.trim(),
      action: input.draftAction ?? "warn_and_flag",
      description: "Live sandbox test rule",
      isActive: true,
      createdById: input.callerId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  return await evaluateChatMessage({
    content: input.sampleText,
    isDealConfirmedPaid: false,
    rulesOverride: rulesToTest,
  });
}

export async function listModerationFlags(callerId: string, statusFilter?: string) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: Operations or Super Admin access required");
  }

  const rows = await db
    .select()
    .from(chatModerationFlags)
    .where(statusFilter ? eq(chatModerationFlags.status, statusFilter) : undefined)
    .orderBy(desc(chatModerationFlags.createdAt))
    .limit(200);

  if (rows.length === 0) return [];

  const senderIds = [...new Set(rows.map((r) => r.senderId))];
  const venueIds = rows.filter((r) => r.partnerType === "venue").map((r) => r.partnerId);
  const vendorIds = rows.filter((r) => r.partnerType === "vendor").map((r) => r.partnerId);

  const [senderRows, venueRows, vendorRows] = await Promise.all([
    db
      .select({ id: accounts.id, name: accounts.name, phone: accounts.phone })
      .from(accounts)
      .where(inArray(accounts.id, senderIds)),
    venueIds.length
      ? db.select({ id: venues.id, name: venues.name }).from(venues).where(inArray(venues.id, venueIds))
      : Promise.resolve([]),
    vendorIds.length
      ? db.select({ id: vendors.id, name: vendors.name }).from(vendors).where(inArray(vendors.id, vendorIds))
      : Promise.resolve([]),
  ]);

  const senderMap = new Map(senderRows.map((s) => [s.id, s]));
  const venueMap = new Map(venueRows.map((v) => [v.id, v.name]));
  const vendorMap = new Map(vendorRows.map((v) => [v.id, v.name]));

  return rows.map((r) => ({
    ...r,
    senderName: senderMap.get(r.senderId)?.name ?? "User",
    senderPhone: senderMap.get(r.senderId)?.phone ?? null,
    partnerName:
      r.partnerType === "venue"
        ? venueMap.get(r.partnerId) ?? "Venue"
        : vendorMap.get(r.partnerId) ?? "Vendor",
  }));
}

export async function reviewModerationFlag(input: {
  callerId: string;
  flagId: string;
  status: "confirmed_violation" | "false_positive";
  reviewNote?: string;
  allowlistPhrase?: string;
}) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, input.callerId)).limit(1);
  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: Operations or Super Admin access required");
  }

  const [flag] = await db
    .select()
    .from(chatModerationFlags)
    .where(eq(chatModerationFlags.id, input.flagId))
    .limit(1);
  if (!flag) throw new Error("Moderation flag not found");

  const [updated] = await db
    .update(chatModerationFlags)
    .set({
      status: input.status,
      reviewNote: input.reviewNote?.trim() || null,
      reviewedById: input.callerId,
      reviewedAt: new Date(),
    })
    .where(eq(chatModerationFlags.id, flag.id))
    .returning();

  let addedAllowlistRule: ChatModerationRule | null = null;
  if (input.status === "false_positive" && input.allowlistPhrase?.trim()) {
    const phrase = input.allowlistPhrase.trim();
    const [rule] = await db
      .insert(chatModerationRules)
      .values({
        name: `Allowlist: ${phrase.slice(0, 32)}`,
        ruleType: "allowlist",
        pattern: phrase,
        action: "warn_and_flag",
        description: `Added from false-positive flag ${flag.id}`,
        isActive: true,
        createdById: input.callerId,
      })
      .returning();
    addedAllowlistRule = rule;
    revalidateCatalogTag(CATALOG_CACHE_TAGS.moderationRules);
  }

  await logAuditEvent({
    actorId: input.callerId,
    action: `moderation.flag_${input.status}`,
    targetType: "chat_moderation_flag",
    targetId: flag.id,
    metadata: {
      threadType: flag.threadType,
      threadId: flag.threadId,
      partnerType: flag.partnerType,
      partnerId: flag.partnerId,
      allowlistAdded: Boolean(addedAllowlistRule),
    },
  });

  return { flag: updated, addedAllowlistRule };
}

export async function listAllChatsForAdmin(
  callerId: string,
  filters?: { flaggedOnly?: boolean; threadType?: "venue" | "vendor" }
) {
  const db = getDb();
  const [caller] = await db.select().from(accounts).where(eq(accounts.id, callerId)).limit(1);
  if (!caller || !isPlatformOpsRole(caller.role)) {
    throw new Error("Unauthorized: Operations or Super Admin access required");
  }

  const includeVenue = !filters?.threadType || filters.threadType === "venue";
  const includeVendor = !filters?.threadType || filters.threadType === "vendor";

  const [venueConvs, vendorConvs, openFlags] = await Promise.all([
    includeVenue
      ? db.select().from(inquiryConversations).orderBy(desc(inquiryConversations.updatedAt)).limit(100)
      : Promise.resolve([]),
    includeVendor
      ? db.select().from(vendorInquiries).orderBy(desc(vendorInquiries.updatedAt)).limit(100)
      : Promise.resolve([]),
    db.select().from(chatModerationFlags).orderBy(desc(chatModerationFlags.createdAt)).limit(500),
  ]);

  const flagsByThread = new Map<string, typeof openFlags>();
  for (const f of openFlags) {
    const key = `${f.threadType}:${f.threadId}`;
    const arr = flagsByThread.get(key) ?? [];
    arr.push(f);
    flagsByThread.set(key, arr);
  }

  const venueIds = [...new Set(venueConvs.map((c) => c.venueId))];
  const vendorIds = [...new Set(vendorConvs.map((c) => c.vendorId))];
  const customerIds = [
    ...new Set([
      ...venueConvs.map((c) => c.customerId),
      ...vendorConvs.map((c) => c.customerId),
    ]),
  ];

  const [venueRows, vendorRows, customerRows, venueMsgs, vendorMsgs] = await Promise.all([
    venueIds.length
      ? db
          .select({ id: venues.id, name: venues.name, managementMode: venues.managementMode })
          .from(venues)
          .where(inArray(venues.id, venueIds))
      : Promise.resolve([]),
    vendorIds.length
      ? db
          .select({ id: vendors.id, name: vendors.name, category: vendors.category })
          .from(vendors)
          .where(inArray(vendors.id, vendorIds))
      : Promise.resolve([]),
    customerIds.length
      ? db
          .select({ id: accounts.id, name: accounts.name, phone: accounts.phone })
          .from(accounts)
          .where(inArray(accounts.id, customerIds))
      : Promise.resolve([]),
    venueConvs.length
      ? db
          .select()
          .from(inquiryMessages)
          .where(inArray(inquiryMessages.conversationId, venueConvs.map((c) => c.id)))
          .orderBy(inquiryMessages.createdAt)
      : Promise.resolve([]),
    vendorConvs.length
      ? db
          .select()
          .from(vendorInquiryMessages)
          .where(inArray(vendorInquiryMessages.inquiryId, vendorConvs.map((c) => c.id)))
          .orderBy(vendorInquiryMessages.createdAt)
      : Promise.resolve([]),
  ]);

  const venueMap = new Map(venueRows.map((v) => [v.id, v]));
  const vendorMap = new Map(vendorRows.map((v) => [v.id, v]));
  const customerMap = new Map(customerRows.map((c) => [c.id, c]));

  const venueMsgsMap = new Map<string, typeof venueMsgs>();
  for (const m of venueMsgs) {
    const arr = venueMsgsMap.get(m.conversationId) ?? [];
    arr.push(m);
    venueMsgsMap.set(m.conversationId, arr);
  }

  const vendorMsgsMap = new Map<string, typeof vendorMsgs>();
  for (const m of vendorMsgs) {
    const arr = vendorMsgsMap.get(m.inquiryId) ?? [];
    arr.push(m);
    vendorMsgsMap.set(m.inquiryId, arr);
  }

  const threads = [
    ...venueConvs.map((c) => {
      const msgs = venueMsgsMap.get(c.id) ?? [];
      const flags = flagsByThread.get(`venue_inquiry:${c.id}`) ?? [];
      const v = venueMap.get(c.venueId);
      const cust = customerMap.get(c.customerId);
      return {
        threadType: "venue_inquiry" as const,
        threadId: c.id,
        partnerType: "venue" as const,
        partnerId: c.venueId,
        partnerName: v?.name ?? "Venue",
        managementMode: v?.managementMode ?? null,
        customerId: c.customerId,
        customerName: cust?.name ?? "Customer",
        customerPhone: cust?.phone ?? null,
        subject: c.subject ?? "Venue inquiry",
        updatedAt: c.updatedAt.toISOString(),
        flaggedCount: flags.length,
        openFlagsCount: flags.filter((f) => f.status === "open").length,
        flags,
        messages: msgs,
      };
    }),
    ...vendorConvs.map((c) => {
      const msgs = vendorMsgsMap.get(c.id) ?? [];
      const flags = flagsByThread.get(`vendor_inquiry:${c.id}`) ?? [];
      const v = vendorMap.get(c.vendorId);
      const cust = customerMap.get(c.customerId);
      return {
        threadType: "vendor_inquiry" as const,
        threadId: c.id,
        partnerType: "vendor" as const,
        partnerId: c.vendorId,
        partnerName: v?.name ?? "Vendor",
        managementMode: null,
        customerId: c.customerId,
        customerName: cust?.name ?? "Customer",
        customerPhone: cust?.phone ?? null,
        subject: c.eventDate ? `Event ${c.eventDate}` : "Vendor inquiry",
        updatedAt: c.updatedAt.toISOString(),
        flaggedCount: flags.length,
        openFlagsCount: flags.filter((f) => f.status === "open").length,
        flags,
        messages:
          msgs.length > 0
            ? msgs
            : [
                {
                  id: `legacy-${c.id}`,
                  inquiryId: c.id,
                  senderId: c.customerId,
                  content: c.detail,
                  attachmentUrl: null,
                  quotedTotalEtb: c.quotedTotalEtb,
                  quotedDepositEtb: c.quotedDepositEtb,
                  moderationFlagged: false,
                  moderationWarningCode: null,
                  readAt: null,
                  createdAt: c.createdAt,
                },
              ],
      };
    }),
  ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return filters?.flaggedOnly
    ? threads.filter((t) => t.flaggedCount > 0 || t.messages.some((m) => m.moderationFlagged))
    : threads;
}
