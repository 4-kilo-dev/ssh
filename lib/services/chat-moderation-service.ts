import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../db/client";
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
  type PartnerType,
} from "../db/schema";
import { logAuditEvent } from "./audit-service";
import { createNotification } from "./notification-service";
import { isPlatformOpsRole } from "./venue-staff-service";
import { CATALOG_CACHE_TAGS, revalidateCatalogTag, withCatalogCache } from "@/lib/cache-tags";
import { runAfterResponse } from "@/lib/server/after-task";
import { notifyAccountViaTelegram } from "@/lib/telegram-bot";

async function getCachedActiveModerationRules(): Promise<ChatModerationRule[]> {
  const rows = await withCatalogCache(
    () =>
      getDb()
        .select()
        .from(chatModerationRules)
        .where(eq(chatModerationRules.isActive, true)),
    ["active-chat-moderation-rules"],
    [CATALOG_CACHE_TAGS.moderationRules],
    120
  );
  return rows.map((r) => ({
    ...r,
    createdAt: new Date(r.createdAt),
    updatedAt: new Date(r.updatedAt),
  }));
}

export const PROVIDER_ANTI_LEAKAGE_WARNING =
  "Partner Agreement Notice: Exchanging phone numbers, handles, or off-platform payment accounts before booking confirmation violates your Yabota Partner Agreement.";

export const CUSTOMER_ANTI_LEAKAGE_WARNING =
  "Safety Notice: Please keep communication and payment reporting on Yabota. Yabota will not be held liable for any loss of money resulting from off-platform agreements or transfers.";

const DIGIT_WORDS: Record<string, string> = {
  zero: "0",
  oh: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  hulet: "2",
  sost: "3",
  arat: "4",
  amist: "5",
  sidist: "6",
  sebat: "7",
  simint: "8",
  zetegn: "9",
  "ዜሮ": "0",
  "አንድ": "1",
  "ሁለት": "2",
  "ሶስት": "3",
  "ሦስት": "3",
  "አራት": "4",
  "አምስት": "5",
  "ስድስት": "6",
  "ሰባት": "7",
  "ስምንት": "8",
  "ዘጠኝ": "9",
};

const DIGIT_WORD_REGEX = new RegExp(
  `(?:^|\\s)(${Object.keys(DIGIT_WORDS)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|")})(?=\\s|$)`,
  "gi"
);

/**
 * Structural ReDoS check for admin-supplied patterns. JavaScript regexes backtrack,
 * so a repeated group that can match the same text in more than one way (a nested
 * quantifier like `((a+))+` or an alternation like `(a|a)+`) takes exponential time
 * on a crafted message and blocks the whole server process. This rejects:
 * - any group repeated by an unbounded or large quantifier when the group contains
 *   a quantifier or an alternation,
 * - backreferences, and
 * - more than three unbounded quantifiers in total (limits polynomial blow-up).
 * Returns an error message, or null when the pattern is safe.
 */
function findUnsafeRegexConstruct(pattern: string): string | null {
  type Group = { hasQuantifier: boolean; hasAlternation: boolean };
  const stack: Group[] = [{ hasQuantifier: false, hasAlternation: false }];
  let lastClosedGroup: Group | null = null;
  let unboundedCount = 0;
  let i = 0;

  // Reads a quantifier at position i; returns its length and whether it repeats more than ~10 times.
  const readQuantifier = (pos: number): { len: number; risky: boolean; unbounded: boolean } | null => {
    const ch = pattern[pos];
    if (ch === "*" || ch === "+") return { len: 1, risky: true, unbounded: true };
    if (ch === "?") return { len: 1, risky: false, unbounded: false };
    if (ch === "{") {
      const m = /^\{(\d+)(,(\d*))?\}/.exec(pattern.slice(pos));
      if (!m) return null;
      const max = m[2] === undefined ? Number(m[1]) : m[3] === "" ? Infinity : Number(m[3]);
      return { len: m[0].length, risky: max > 10, unbounded: max === Infinity };
    }
    return null;
  };

  while (i < pattern.length) {
    const ch = pattern[i];
    if (ch === "\\") {
      if (/[1-9k]/.test(pattern[i + 1] ?? "")) return "backreferences are not allowed";
      i += 2;
      lastClosedGroup = null;
    } else if (ch === "[") {
      // Skip a character class, honoring escapes.
      i += 1;
      if (pattern[i] === "^") i += 1;
      if (pattern[i] === "]") i += 1;
      while (i < pattern.length && pattern[i] !== "]") i += pattern[i] === "\\" ? 2 : 1;
      i += 1;
      lastClosedGroup = null;
    } else if (ch === "(") {
      stack.push({ hasQuantifier: false, hasAlternation: false });
      if (pattern[i + 1] !== "?") {
        i += 1;
      } else if (pattern.startsWith("(?<=", i) || pattern.startsWith("(?<!", i)) {
        i += 4; // lookbehind
      } else if (pattern[i + 2] === "<") {
        const end = pattern.indexOf(">", i);
        if (end === -1) return "invalid named group";
        i = end + 1; // named group (?<name>
      } else {
        i += 3; // (?: (?= (?!
      }
      lastClosedGroup = null;
      continue;
    } else if (ch === ")") {
      const closed = stack.pop();
      if (!closed || stack.length === 0) return "unbalanced parentheses";
      const parent = stack[stack.length - 1];
      parent.hasQuantifier ||= closed.hasQuantifier;
      parent.hasAlternation ||= closed.hasAlternation;
      lastClosedGroup = closed;
      i += 1;
      continue;
    } else if (ch === "|") {
      stack[stack.length - 1].hasAlternation = true;
      i += 1;
      lastClosedGroup = null;
      continue;
    } else {
      const q = readQuantifier(i);
      if (q) {
        if (q.unbounded) unboundedCount += 1;
        if (q.risky && lastClosedGroup && (lastClosedGroup.hasQuantifier || lastClosedGroup.hasAlternation)) {
          return "nested quantifiers or repeated alternations are not allowed";
        }
        stack[stack.length - 1].hasQuantifier = true;
        i += q.len;
        if (pattern[i] === "?" || pattern[i] === "+") i += 1; // lazy/possessive suffix
        lastClosedGroup = null;
        continue;
      }
      i += 1;
      lastClosedGroup = null;
    }
  }

  if (stack.length !== 1) return "unbalanced parentheses";
  if (unboundedCount > 3) return "use at most three unbounded quantifiers (*, +, {n,})";
  return null;
}

export function validateSafeModerationRegex(pattern: string): RegExp {
  const trimmed = pattern.trim();
  if (!trimmed) {
    throw new Error("Pattern cannot be empty");
  }
  if (trimmed.length > 200) {
    throw new Error("Regex pattern cannot exceed 200 characters");
  }
  const unsafe = findUnsafeRegexConstruct(trimmed);
  if (unsafe || /[+*]{2,}/.test(trimmed)) {
    throw new Error(`Unsafe regex pattern: ${unsafe ?? "nested quantifiers are not allowed"}`);
  }
  try {
    return new RegExp(trimmed, "i");
  } catch (err) {
    throw new Error(
      `Invalid regular expression: ${err instanceof Error ? err.message : "syntax error"}`
    );
  }
}

export function stripSafeStructuredTokens(raw: string, allowlistPatterns: string[]): string {
  let out = raw;
  for (const phrase of allowlistPatterns) {
    const clean = phrase.trim();
    if (!clean) continue;
    const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(escaped, "gi"), " ");
  }

  // Strip ISO dates, slash dates, 24h times, ETB price figures, and guest counts so they don't trigger digit rules
  out = out.replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ");
  out = out.replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, " ");
  out = out.replace(/\b\d{1,2}:\d{2}\b/g, " ");
  out = out.replace(/\b(?:etb|birr)\s*[\d,]+(?:\.\d+)?\b/gi, " ");
  out = out.replace(/\b[\d,]+(?:\.\d+)?\s*(?:etb|birr)\b/gi, " ");
  out = out.replace(/\b\d+\s*(?:guests?|pax|people|tables?|chairs?)\b/gi, " ");
  return out;
}

export function normalizeForModeration(text: string): {
  normalizedText: string;
  collapsedDigits: string;
} {
  let normalized = text.toLowerCase();
  // Normalize obfuscated email markers
  normalized = normalized.replace(/\s*(?:\[at\]|\(at\)|\bat\b)\s*/gi, "@");
  normalized = normalized.replace(/\s*(?:\[dot\]|\(dot\)|\bdot\b)\s*/gi, ".");

  // Replace number words (loop twice to catch adjacent tokens cleanly)
  for (let pass = 0; pass < 2; pass++) {
    normalized = normalized.replace(DIGIT_WORD_REGEX, (_, word: string) => {
      const mapped = DIGIT_WORDS[word.toLowerCase()];
      return mapped ? ` ${mapped}` : ` ${word}`;
    });
  }

  // Collapse separators between adjacent digits: "0 9 1 1 - 22 33 44" -> "0911223344"
  const collapsedDigits = normalized.replace(/(?<=\d)[\s.\-_/()]+(?=\d)/g, "");
  return { normalizedText: normalized, collapsedDigits };
}

const BUILTIN_PATTERNS: Array<{
  reason: string;
  test: (stripped: string, normalized: string, collapsed: string) => boolean;
  redactRegex?: RegExp;
}> = [
  {
    reason: "Ethiopian phone number detected",
    test: (_s, _n, collapsed) =>
      /(?:\+?251|0)(?:9|7|11)\d{8}\b/.test(collapsed) || /\b[79]\d{8}\b/.test(collapsed),
    redactRegex: /(?:\+?251[\s.-]?(?:9|7|11)|0(?:9|7|11)|[79])(?:[\s.-]*\d){8}/g,
  },
  {
    reason: "Bank account or long numeric ID detected",
    test: (_s, _n, collapsed) => /\b\d{10,16}\b/.test(collapsed),
    redactRegex: /\b\d(?:[\s.-]*\d){9,15}\b/g,
  },
  {
    reason: "Email address detected",
    test: (_s, normalized) => /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(normalized),
    redactRegex: /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi,
  },
  {
    reason: "External handle or messaging link detected",
    test: (stripped, normalized) =>
      /(?:t\.me|telegram\.me|wa\.me|whatsapp\.com|instagram\.com)\/[a-z0-9_.-]+/i.test(stripped) ||
      /(?:^|\s)@[a-z0-9_]{4,}/i.test(normalized),
    redactRegex:
      /(?:https?:\/\/)?(?:t\.me|telegram\.me|wa\.me|whatsapp\.com|instagram\.com)\/[a-z0-9_.-]+|(?:^|\s)@[a-z0-9_]{4,}/gi,
  },
  {
    reason: "Off-platform contact solicitation keyword detected",
    test: (stripped) =>
      /\b(?:call me|text me|whatsapp|telegram|viber|outside the app|avoid commission|avoid fee|pay directly)\b/i.test(
        stripped
      ) ||
      /(?:ደውልልኝ|ደውሉልኝ|ቴሌግራም|ዋትስአፕ|ስልክ ቁጥር|ከመተግበሪያው ውጪ)/.test(stripped),
  },
  {
    reason: "Off-platform payment account or transfer keyword detected",
    test: (stripped) =>
      /\b(?:cbe|telebirr|tele birr|cbe birr|cbebirr|amole|mpesa|m-pesa|chapa|bank account|account number|acct|iban|awash|dashen|abyssinia|wegagen|hibret|enat|oromia bank|zemen|berhan|bunna)\b/i.test(
        stripped
      ) ||
      /(?:ቴሌብር|ቴሌ ብር|ንግድ ባንክ|የባንክ ቁጥር|አካውንት|አካውንት ቁጥር|ሂሳብ ቁጥር)/.test(stripped),
  },
];

const ACTION_PRIORITY: Record<ModerationRuleAction, number> = {
  warn_and_flag: 1,
  redact_and_warn: 2,
  block_message: 3,
};

export interface ModerationEvaluationResult {
  allowed: boolean;
  finalContent: string;
  flagged: boolean;
  action: ModerationRuleAction;
  matchedReasons: string[];
  matchedRuleIds: string[];
  warningCode: string | null;
  providerWarning: string | null;
  customerWarning: string | null;
}

export async function evaluateChatMessage(params: {
  content: string;
  isDealConfirmedPaid?: boolean;
  rulesOverride?: ChatModerationRule[];
}): Promise<ModerationEvaluationResult> {
  if (params.isDealConfirmedPaid) {
    return {
      allowed: true,
      finalContent: params.content,
      flagged: false,
      action: "warn_and_flag",
      matchedReasons: [],
      matchedRuleIds: [],
      warningCode: null,
      providerWarning: null,
      customerWarning: null,
    };
  }

  const rules =
    params.rulesOverride ??
    (await getCachedActiveModerationRules());

  const allowlistPhrases = rules
    .filter((r) => r.ruleType === "allowlist")
    .map((r) => r.pattern);

  const stripped = stripSafeStructuredTokens(params.content, allowlistPhrases);
  const { normalizedText, collapsedDigits } = normalizeForModeration(stripped);

  const matchedReasons: string[] = [];
  const matchedRuleIds: string[] = [];
  let strongestAction: ModerationRuleAction = "warn_and_flag";
  let redacted = params.content;

  for (const detector of BUILTIN_PATTERNS) {
    if (detector.test(stripped, normalizedText, collapsedDigits)) {
      matchedReasons.push(detector.reason);
      if (detector.redactRegex) {
        redacted = redacted.replace(detector.redactRegex, "[contact hidden]");
      }
    }
  }

  for (const rule of rules) {
    if (!rule.isActive || rule.ruleType === "allowlist") continue;
    let matched = false;
    if (rule.ruleType === "keyword") {
      const needle = rule.pattern.trim().toLowerCase();
      if (
        needle &&
        (stripped.toLowerCase().includes(needle) ||
          normalizedText.includes(needle) ||
          collapsedDigits.includes(needle))
      ) {
        matched = true;
      }
    } else if (rule.ruleType === "regex") {
      try {
        const re = validateSafeModerationRegex(rule.pattern);
        if (re.test(stripped) || re.test(normalizedText) || re.test(collapsedDigits)) {
          matched = true;
        }
      } catch {
        // Ignore invalid persisted regexes safely
      }
    }

    if (matched) {
      matchedReasons.push(`Rule '${rule.name}': ${rule.description || rule.pattern}`);
      matchedRuleIds.push(rule.id);
      if (ACTION_PRIORITY[rule.action] > ACTION_PRIORITY[strongestAction]) {
        strongestAction = rule.action;
      }
      if (rule.action === "redact_and_warn") {
        if (rule.ruleType === "keyword") {
          const esc = rule.pattern.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          if (esc) redacted = redacted.replace(new RegExp(esc, "gi"), "[hidden]");
        } else if (rule.ruleType === "regex") {
          try {
            const g = new RegExp(rule.pattern, "gi");
            redacted = redacted.replace(g, "[hidden]");
          } catch {
            // noop
          }
        }
      }
    }
  }

  const flagged = matchedReasons.length > 0;
  if (!flagged) {
    return {
      allowed: true,
      finalContent: params.content,
      flagged: false,
      action: "warn_and_flag",
      matchedReasons: [],
      matchedRuleIds: [],
      warningCode: null,
      providerWarning: null,
      customerWarning: null,
    };
  }

  return {
    allowed: strongestAction !== "block_message",
    finalContent: strongestAction === "redact_and_warn" ? redacted : params.content,
    flagged: true,
    action: strongestAction,
    matchedReasons,
    matchedRuleIds,
    warningCode: "OFF_PLATFORM_CONTACT_WARNING",
    providerWarning: PROVIDER_ANTI_LEAKAGE_WARNING,
    customerWarning: CUSTOMER_ANTI_LEAKAGE_WARNING,
  };
}

export async function recordModerationFlag(input: {
  threadType: "venue_inquiry" | "vendor_inquiry";
  threadId: string;
  messageId: string;
  senderId: string;
  senderRole: "customer" | "provider";
  partnerType: PartnerType;
  partnerId: string;
  matchedReasons: string[];
  matchedRuleIds: string[];
  messagePreview: string;
}) {
  const db = getDb();
  const [flag] = await db
    .insert(chatModerationFlags)
    .values({
      threadType: input.threadType,
      threadId: input.threadId,
      messageId: input.messageId,
      senderId: input.senderId,
      senderRole: input.senderRole,
      partnerType: input.partnerType,
      partnerId: input.partnerId,
      matchedReasons: input.matchedReasons,
      matchedRuleIds: input.matchedRuleIds,
      messagePreview: input.messagePreview.slice(0, 280),
      status: "open",
    })
    .returning();

  await runAfterResponse(async () => {
    const admins = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          inArray(accounts.role, ["super_admin", "ops_admin"]),
          eq(accounts.isActive, true)
        )
      );

    if (admins.length === 0) return;

    const baseAppUrl = (process.env.TELEGRAM_WEBAPP_URL || "https://yabota.et").replace(
      /\/+$/,
      ""
    );
    const title = "Anti-Leakage Flagged Message";
    const summaryReason = input.matchedReasons[0] || "Leakage pattern detected";
    const preview = input.messagePreview.slice(0, 100);
    const body = `[${input.senderRole} • ${input.partnerType}] ${summaryReason}: "${preview}"`;
    const href = "/admin?tab=settlements";

    await Promise.allSettled(
      admins.flatMap((admin) => [
        createNotification({
          accountId: admin.id,
          kind: "moderation_flag",
          title,
          body,
          href,
        }),
        notifyAccountViaTelegram(admin.id, {
          title,
          body,
          actionText: "Inspect Flagged Chat",
          actionUrl: `${baseAppUrl}${href}`,
        }),
      ])
    );
  });

  return flag;
}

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
      ? db.select({ id: venues.id, name: venues.name, managementMode: venues.managementMode }).from(venues).where(inArray(venues.id, venueIds))
      : Promise.resolve([]),
    vendorIds.length
      ? db.select({ id: vendors.id, name: vendors.name, category: vendors.category }).from(vendors).where(inArray(vendors.id, vendorIds))
      : Promise.resolve([]),
    customerIds.length
      ? db.select({ id: accounts.id, name: accounts.name, phone: accounts.phone }).from(accounts).where(inArray(accounts.id, customerIds))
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
