import { and, asc, eq, inArray } from "drizzle-orm";
import { HttpError } from "@/lib/auth/http-error";
import { getDb } from "@/lib/db/client";
import {
  accounts,
  partnerFaqs,
  venueMembers,
  type ChatModerationRule,
  type PartnerFaq,
  type PartnerType,
} from "@/lib/db/schema";
import { getAccountById } from "./account-service";
import { publishDataChanged } from "../realtime/notify";
import { evaluateChatMessage } from "./chat-moderation-service";
import { assertPartnerSubscriptionUnlocked } from "./subscription-guard";
import { getVendorById } from "./vendor-service";
import { getVenueById } from "./venue-service";
import { checkVenueAccess, isPlatformOpsRole } from "./venue-staff-service";

export const MAX_PARTNER_FAQS = 8;
export const MAX_FAQ_QUESTION_LENGTH = 160;
export const MAX_FAQ_ANSWER_LENGTH = 1000;

export const FAQ_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateFaqContent(input: {
  question?: unknown;
  answer?: unknown;
}): { question: string; answer: string } {
  const question = typeof input.question === "string" ? input.question.trim() : "";
  const answer = typeof input.answer === "string" ? input.answer.trim() : "";

  if (!question) {
    throw new HttpError(400, "FAQ question is required.");
  }
  if (!answer) {
    throw new HttpError(400, "FAQ auto-reply answer is required.");
  }
  if (question.length > MAX_FAQ_QUESTION_LENGTH) {
    throw new HttpError(
      400,
      `FAQ question cannot exceed ${MAX_FAQ_QUESTION_LENGTH} characters.`
    );
  }
  if (answer.length > MAX_FAQ_ANSWER_LENGTH) {
    throw new HttpError(
      400,
      `FAQ answer cannot exceed ${MAX_FAQ_ANSWER_LENGTH} characters.`
    );
  }

  return { question, answer };
}

export async function assertFaqPassesModeration(
  question: string,
  answer: string,
  rulesOverride?: ChatModerationRule[]
): Promise<void> {
  const [questionMod, answerMod] = await Promise.all([
    evaluateChatMessage({
      content: question,
      isDealConfirmedPaid: false,
      rulesOverride,
    }),
    evaluateChatMessage({
      content: answer,
      isDealConfirmedPaid: false,
      rulesOverride,
    }),
  ]);

  if (!questionMod.allowed || questionMod.flagged || !answerMod.allowed || answerMod.flagged) {
    throw new HttpError(
      400,
      "FAQ auto-replies cannot include direct phone numbers, handles, email addresses, or off-platform payment accounts before booking confirmation."
    );
  }
}

export async function assertCanManagePartnerFaqs(
  partnerType: PartnerType,
  partnerId: string,
  callerId: string
): Promise<void> {
  if (!FAQ_UUID_RE.test(partnerId)) {
    throw new HttpError(
      404,
      partnerType === "venue" ? "Venue not found" : "Vendor not found"
    );
  }

  const caller = await getAccountById(callerId);

  if (partnerType === "venue") {
    const venue = await getVenueById(partnerId);
    if (!venue) {
      throw new HttpError(404, "Venue not found");
    }
    const access = await checkVenueAccess(partnerId, callerId, "manager", true);
    if (!access.authorized) {
      throw new HttpError(403, "Forbidden: venue manager access required");
    }
    await assertPartnerSubscriptionUnlocked("venue", partnerId, caller?.role);
    return;
  }

  const vendor = await getVendorById(partnerId);
  if (!vendor) {
    throw new HttpError(404, "Vendor not found");
  }
  if (vendor.ownerId !== callerId && !isPlatformOpsRole(caller?.role)) {
    throw new HttpError(403, "Forbidden: vendor owner access required");
  }
  await assertPartnerSubscriptionUnlocked("vendor", partnerId, caller?.role);
}

export async function listPartnerFaqs(
  partnerType: PartnerType,
  partnerId: string,
  options?: { includeInactive?: boolean }
): Promise<PartnerFaq[]> {
  if (!FAQ_UUID_RE.test(partnerId)) {
    return [];
  }

  const db = getDb();
  const conditions = [
    eq(partnerFaqs.partnerType, partnerType),
    eq(partnerFaqs.partnerId, partnerId),
  ];

  if (!options?.includeInactive) {
    conditions.push(eq(partnerFaqs.isActive, true));
  }

  return await db
    .select()
    .from(partnerFaqs)
    .where(and(...conditions))
    .orderBy(asc(partnerFaqs.sortOrder), asc(partnerFaqs.createdAt));
}

export async function getActivePartnerFaqForAutoReply(
  partnerType: PartnerType,
  partnerId: string,
  options: { faqId?: string | null; messageText?: string | null }
): Promise<PartnerFaq | null> {
  if (!FAQ_UUID_RE.test(partnerId)) {
    return null;
  }

  const db = getDb();

  if (options.faqId && FAQ_UUID_RE.test(options.faqId)) {
    const [matchedById] = await db
      .select()
      .from(partnerFaqs)
      .where(
        and(
          eq(partnerFaqs.id, options.faqId),
          eq(partnerFaqs.partnerType, partnerType),
          eq(partnerFaqs.partnerId, partnerId),
          eq(partnerFaqs.isActive, true)
        )
      )
      .limit(1);

    if (matchedById) {
      return matchedById;
    }
  }

  const normalizedMsg = options.messageText?.trim().toLowerCase();
  if (!normalizedMsg) {
    return null;
  }

  const activeFaqs = await listPartnerFaqs(partnerType, partnerId, {
    includeInactive: false,
  });

  return (
    activeFaqs.find((faq) => faq.question.trim().toLowerCase() === normalizedMsg) ?? null
  );
}

export async function resolveVenueAutoReplySenderId(
  venueId: string,
  faq: PartnerFaq,
  fallbackManagerId?: string | null,
  excludeCustomerId?: string
): Promise<string | null> {
  const candidates: Array<string | null | undefined> = [
    fallbackManagerId,
    faq.createdById,
  ];

  for (const candidate of candidates) {
    if (candidate && candidate !== excludeCustomerId) {
      return candidate;
    }
  }

  const db = getDb();

  const members = await db
    .select({ accountId: venueMembers.accountId })
    .from(venueMembers)
    .where(and(eq(venueMembers.venueId, venueId), eq(venueMembers.isActive, true)));

  for (const member of members) {
    if (member.accountId && member.accountId !== excludeCustomerId) {
      return member.accountId;
    }
  }

  const opsAccounts = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(
      and(
        inArray(accounts.role, ["ops_admin", "super_admin"]),
        eq(accounts.isActive, true)
      )
    )
    .limit(5);

  for (const ops of opsAccounts) {
    if (ops.id && ops.id !== excludeCustomerId) {
      return ops.id;
    }
  }

  return null;
}

export async function createPartnerFaq(input: {
  partnerType: PartnerType;
  partnerId: string;
  callerId: string;
  question: unknown;
  answer: unknown;
  isActive?: boolean;
  sortOrder?: number;
}): Promise<PartnerFaq> {
  await assertCanManagePartnerFaqs(input.partnerType, input.partnerId, input.callerId);
  const { question, answer } = validateFaqContent({
    question: input.question,
    answer: input.answer,
  });
  await assertFaqPassesModeration(question, answer);

  const existing = await listPartnerFaqs(input.partnerType, input.partnerId, {
    includeInactive: true,
  });

  if (existing.length >= MAX_PARTNER_FAQS) {
    throw new HttpError(
      400,
      `You can configure up to ${MAX_PARTNER_FAQS} FAQ auto-replies.`
    );
  }

  const sortOrder =
    typeof input.sortOrder === "number" && Number.isInteger(input.sortOrder)
      ? input.sortOrder
      : existing.length;

  const db = getDb();
  const [created] = await db
    .insert(partnerFaqs)
    .values({
      partnerType: input.partnerType,
      partnerId: input.partnerId,
      question,
      answer,
      sortOrder,
      isActive: typeof input.isActive === "boolean" ? input.isActive : true,
      createdById: input.callerId,
    })
    .returning();

  publishDataChanged({
    domains: ["venues", "vendors"],
    venueId: input.partnerType === "venue" ? input.partnerId : undefined,
    vendorId: input.partnerType === "vendor" ? input.partnerId : undefined,
    includePublic: true,
  }).catch(() => {});

  return created;
}

export async function updatePartnerFaq(input: {
  faqId: string;
  partnerType: PartnerType;
  partnerId: string;
  callerId: string;
  question?: unknown;
  answer?: unknown;
  isActive?: unknown;
  sortOrder?: unknown;
}): Promise<PartnerFaq> {
  if (!FAQ_UUID_RE.test(input.faqId)) {
    throw new HttpError(404, "FAQ not found");
  }

  await assertCanManagePartnerFaqs(input.partnerType, input.partnerId, input.callerId);

  const db = getDb();
  const [existing] = await db
    .select()
    .from(partnerFaqs)
    .where(
      and(
        eq(partnerFaqs.id, input.faqId),
        eq(partnerFaqs.partnerType, input.partnerType),
        eq(partnerFaqs.partnerId, input.partnerId)
      )
    )
    .limit(1);

  if (!existing) {
    throw new HttpError(404, "FAQ not found");
  }

  const hasContentUpdate =
    input.question !== undefined || input.answer !== undefined;

  const nextQuestion =
    input.question !== undefined ? input.question : existing.question;
  const nextAnswer =
    input.answer !== undefined ? input.answer : existing.answer;

  let validatedQuestion = existing.question;
  let validatedAnswer = existing.answer;

  if (hasContentUpdate) {
    const validated = validateFaqContent({
      question: nextQuestion,
      answer: nextAnswer,
    });
    await assertFaqPassesModeration(validated.question, validated.answer);
    validatedQuestion = validated.question;
    validatedAnswer = validated.answer;
  }

  const patch: Partial<typeof partnerFaqs.$inferInsert> = {
    question: validatedQuestion,
    answer: validatedAnswer,
    updatedAt: new Date(),
  };

  if (typeof input.isActive === "boolean") {
    patch.isActive = input.isActive;
  }
  if (typeof input.sortOrder === "number" && Number.isInteger(input.sortOrder)) {
    patch.sortOrder = input.sortOrder;
  }

  const [updated] = await db
    .update(partnerFaqs)
    .set(patch)
    .where(
      and(
        eq(partnerFaqs.id, input.faqId),
        eq(partnerFaqs.partnerType, input.partnerType),
        eq(partnerFaqs.partnerId, input.partnerId)
      )
    )
    .returning();

  publishDataChanged({
    domains: ["venues", "vendors"],
    venueId: input.partnerType === "venue" ? input.partnerId : undefined,
    vendorId: input.partnerType === "vendor" ? input.partnerId : undefined,
    includePublic: true,
  }).catch(() => {});

  return updated;
}

export async function deletePartnerFaq(input: {
  faqId: string;
  partnerType: PartnerType;
  partnerId: string;
  callerId: string;
}): Promise<void> {
  if (!FAQ_UUID_RE.test(input.faqId)) {
    throw new HttpError(404, "FAQ not found");
  }

  await assertCanManagePartnerFaqs(input.partnerType, input.partnerId, input.callerId);

  const db = getDb();
  const deleted = await db
    .delete(partnerFaqs)
    .where(
      and(
        eq(partnerFaqs.id, input.faqId),
        eq(partnerFaqs.partnerType, input.partnerType),
        eq(partnerFaqs.partnerId, input.partnerId)
      )
    )
    .returning({ id: partnerFaqs.id });

  if (deleted.length === 0) {
    throw new HttpError(404, "FAQ not found");
  }

  publishDataChanged({
    domains: ["venues", "vendors"],
    venueId: input.partnerType === "venue" ? input.partnerId : undefined,
    vendorId: input.partnerType === "vendor" ? input.partnerId : undefined,
    includePublic: true,
  }).catch(() => {});
}
