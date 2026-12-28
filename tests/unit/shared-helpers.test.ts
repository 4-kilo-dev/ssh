import { describe, expect, it } from "vitest";
import { normalizeRequiredMobilePhone } from "@/lib/phone";
import { getBaseAppUrl, isSafePhotoUrl, resolveRequestOrigin } from "@/lib/server/url";
import { validateEtbNonNegativeInt } from "@/lib/validation";
import { formatEtbAmount } from "@/lib/format";

describe("shared consolidated helpers", () => {
  it("normalizes Ethiopian and E.164 mobile phone numbers", () => {
    expect(normalizeRequiredMobilePhone("0911 22 33 44")).toBe("+251911223344");
    expect(normalizeRequiredMobilePhone("+251911223344")).toBe("+251911223344");
    expect(normalizeRequiredMobilePhone("+1 415-555-2671")).toBe("+14155552671");
    expect(normalizeRequiredMobilePhone("invalid")).toBeNull();
  });

  it("handles base URL, request origin, and safe photo URL checks", () => {
    expect(getBaseAppUrl().endsWith("/")).toBe(false);

    const req = new Request("http://localhost:17690/api/admin/accounts/reset-link", {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "addis.example.com",
      },
    });
    expect(resolveRequestOrigin(req)).toBe("https://addis.example.com");

    expect(isSafePhotoUrl("/images/bellevue.jpg")).toBe(true);
    expect(isSafePhotoUrl("/api/media/venues/123/photo.jpg")).toBe(true);
    expect(isSafePhotoUrl("https://cdn.example.com/hall.webp")).toBe(true);
    expect(isSafePhotoUrl("/images/../secret.txt")).toBe(false);
    expect(isSafePhotoUrl("javascript:alert(1)")).toBe(false);
  });

  it("validates non-negative whole ETB integers", () => {
    expect(validateEtbNonNegativeInt(0, "Price")).toBe(0);
    expect(validateEtbNonNegativeInt(25000, "Price")).toBe(25000);
    expect(() => validateEtbNonNegativeInt(-1, "Price")).toThrow(
      "Price must be a non-negative integer (ETB)"
    );
    expect(() => validateEtbNonNegativeInt(10.5, "Price")).toThrow(
      "Price must be a non-negative integer (ETB)"
    );
  });

  it("formats ETB amounts cleanly including null/undefined/NaN", () => {
    expect(formatEtbAmount(57021)).toBe("ETB 57,021");
    expect(formatEtbAmount(null)).toBe("ETB 0");
    expect(formatEtbAmount(undefined)).toBe("ETB 0");
    expect(formatEtbAmount(Number.NaN)).toBe("ETB 0");
  });
});
