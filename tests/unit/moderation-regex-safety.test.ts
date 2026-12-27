import { describe, expect, it } from "vitest";
import { validateSafeModerationRegex } from "@/lib/services/chat-moderation-service";

describe("validateSafeModerationRegex ReDoS guard", () => {
  const unsafe = [
    "(a+)+$",
    "((a+))+$",
    "(a|a)+$",
    "(\\w|\\d)+$",
    "(?:a*)*b",
    "(a+){2,}",
    "(x|y){1,50}",
    "(?<g>a+)+",
    "(a)\\1",
    "\\d+\\d+\\d+\\d+$",
  ];
  for (const pattern of unsafe) {
    it(`rejects ${pattern}`, () => {
      expect(() => validateSafeModerationRegex(pattern)).toThrow(/Unsafe regex/);
    });
  }

  const safe = [
    "\\b09\\d{8}\\b",
    "\\+?251\\s?9\\d{8}",
    "[\\w.]+@[\\w.]+\\.[a-z]{2,}",
    "(telegram|whatsapp)\\s*me",
    "(ab){2,3}",
    "t\\.me/\\w+",
  ];
  for (const pattern of safe) {
    it(`accepts ${pattern}`, () => {
      expect(() => validateSafeModerationRegex(pattern)).not.toThrow();
    });
  }

  it("every accepted pattern runs fast on a hostile input", () => {
    const hostile = `${"a".repeat(5000)}!`;
    for (const pattern of safe) {
      const re = validateSafeModerationRegex(pattern);
      const start = Date.now();
      re.test(hostile);
      expect(Date.now() - start).toBeLessThan(200);
    }
  });
});
