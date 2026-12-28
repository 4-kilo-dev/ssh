import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "../../db/client";
import {
  accounts,
  chatModerationFlags,
  chatModerationRules,
  type ChatModerationRule,
  type ModerationRuleAction,
  type PartnerType,
} from "../../db/schema";
import { CATALOG_CACHE_TAGS, withCatalogCache } from "@/lib/cache-tags";
import { runAfterResponse } from "@/lib/server/after-task";
import { notifyAccountViaTelegram } from "@/lib/telegram-bot";
import { createNotification } from "../notification-service";
import {
  ACTION_PRIORITY,
  BUILTIN_PATTERNS,
  CUSTOMER_ANTI_LEAKAGE_WARNING,
  normalizeForModeration,
  PROVIDER_ANTI_LEAKAGE_WARNING,
  stripSafeStructuredTokens,
  validateSafeModerationRegex,
} from "./engine";

export async function getCachedActiveModerationRules(): Promise<ChatModerationRule[]> {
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

  const rules = params.rulesOverride ?? (await getCachedActiveModerationRules());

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
