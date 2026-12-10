import { describe, expect, it } from "vitest";
import {
  assertFaqPassesModeration,
  getActivePartnerFaqForAutoReply,
  listPartnerFaqs,
  MAX_FAQ_ANSWER_LENGTH,
  MAX_FAQ_QUESTION_LENGTH,
  validateFaqContent,
} from "../../lib/services/faq-service";

describe("FAQ Auto-Reply Service (unit)", () => {
  describe("validateFaqContent", () => {
    it("trims valid question and answer", () => {
      const result = validateFaqContent({
        question: "  Do you allow outside catering?  ",
        answer: "  Yes, outside catering is allowed with a 5,000 ETB kitchen fee. ",
      });
      expect(result).toEqual({
        question: "Do you allow outside catering?",
        answer: "Yes, outside catering is allowed with a 5,000 ETB kitchen fee.",
      });
    });

    it("rejects empty or whitespace-only question and answer", () => {
      expect(() =>
        validateFaqContent({ question: "   ", answer: "Valid answer" })
      ).toThrow(/question is required/i);
      expect(() =>
        validateFaqContent({ question: "Valid question?", answer: "   " })
      ).toThrow(/answer is required/i);
      expect(() => validateFaqContent({})).toThrow(/question is required/i);
    });

    it("enforces maximum question and answer lengths", () => {
      expect(() =>
        validateFaqContent({
          question: "q".repeat(MAX_FAQ_QUESTION_LENGTH + 1),
          answer: "Valid answer",
        })
      ).toThrow(/160 characters/);

      expect(() =>
        validateFaqContent({
          question: "Valid question?",
          answer: "a".repeat(MAX_FAQ_ANSWER_LENGTH + 1),
        })
      ).toThrow(/1000 characters/);
    });
  });

  describe("assertFaqPassesModeration", () => {
    it("allows legitimate venue and vendor Q&A with ETB amounts, guest counts, and dates", async () => {
      await expect(
        assertFaqPassesModeration(
          "What is included for 250 guests?",
          "Hall hire from 08:00 to 23:00 is ETB 95,000 with backup generator and tables for 250 guests.",
          []
        )
      ).resolves.toBeUndefined();
    });

    it("blocks Ethiopian phone numbers in FAQ question or answer", async () => {
      await expect(
        assertFaqPassesModeration(
          "How do I confirm quickly?",
          "Reach us directly at +251 911 223 344 anytime.",
          []
        )
      ).rejects.toThrow(/cannot include direct phone numbers/i);

      await expect(
        assertFaqPassesModeration(
          "Call 0911223344 for tours?",
          "Tours are available daily.",
          []
        )
      ).rejects.toThrow(/cannot include direct phone numbers/i);
    });

    it("blocks obfuscated digit-word phone numbers", async () => {
      await expect(
        assertFaqPassesModeration(
          "Contact?",
          "zero nine one one two two three three four four",
          []
        )
      ).rejects.toThrow(/cannot include direct phone numbers/i);
    });

    it("blocks email addresses, Telegram handles, and bank account numbers", async () => {
      await expect(
        assertFaqPassesModeration(
          "Can you email the menu?",
          "Email us at bookings@example.com for the menu.",
          []
        )
      ).rejects.toThrow(/cannot include direct phone numbers/i);

      await expect(
        assertFaqPassesModeration(
          "Where can I see photos?",
          "Message @addisvenue_direct or t.me/addisvenue_direct.",
          []
        )
      ).rejects.toThrow(/cannot include direct phone numbers/i);

      await expect(
        assertFaqPassesModeration(
          "Where do I transfer the deposit?",
          "Send directly to CBE account 1000123456789.",
          []
        )
      ).rejects.toThrow(/cannot include direct phone numbers/i);
    });
  });

  describe("non-UUID slug safety", () => {
    it("returns empty list or null without querying Postgres for demo slugs", async () => {
      await expect(listPartnerFaqs("venue", "venue-1")).resolves.toEqual([]);
      await expect(listPartnerFaqs("vendor", "vendor-1")).resolves.toEqual([]);
      await expect(
        getActivePartnerFaqForAutoReply("venue", "venue-1", {
          messageText: "Do you have parking?",
        })
      ).resolves.toBeNull();
    });
  });
});
