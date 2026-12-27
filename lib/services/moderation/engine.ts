import type { ModerationRuleAction } from "../../db/schema";

export const PROVIDER_ANTI_LEAKAGE_WARNING =
  "Partner Agreement Notice: Exchanging phone numbers, handles, or off-platform payment accounts before booking confirmation violates your Yabota Partner Agreement.";

export const CUSTOMER_ANTI_LEAKAGE_WARNING =
  "Safety Notice: Please keep communication and payment reporting on Yabota. Yabota will not be held liable for any loss of money resulting from off-platform agreements or transfers.";

export const DIGIT_WORDS: Record<string, string> = {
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

export const DIGIT_WORD_REGEX = new RegExp(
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
export function findUnsafeRegexConstruct(pattern: string): string | null {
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
        if (
          q.risky &&
          lastClosedGroup &&
          (lastClosedGroup.hasQuantifier || lastClosedGroup.hasAlternation)
        ) {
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

export const BUILTIN_PATTERNS: Array<{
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

export const ACTION_PRIORITY: Record<ModerationRuleAction, number> = {
  warn_and_flag: 1,
  redact_and_warn: 2,
  block_message: 3,
};
