import { describe, expect, it, vi } from "vitest";
import { runAfterResponse } from "@/lib/server/after-task";
import {
  CATALOG_CACHE_TAGS,
  revalidateCatalogTag,
  withCatalogCache,
} from "@/lib/cache-tags";
import { getPoolOptions } from "@/lib/db/client";

describe("backend performance helpers", () => {
  it("runAfterResponse executes tasks and swallows errors cleanly", async () => {
    const okFn = vi.fn().mockResolvedValue("done");
    await runAfterResponse(okFn);
    expect(okFn).toHaveBeenCalledTimes(1);

    const errFn = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(runAfterResponse(errFn)).resolves.toBeUndefined();
    expect(errFn).toHaveBeenCalledTimes(1);
  });

  it("exposes expected catalog & config cache tags and safely runs withCatalogCache", async () => {
    expect(CATALOG_CACHE_TAGS).toMatchObject({
      venues: "venues-catalog",
      vendors: "vendors-catalog",
      platformSettings: "platform-settings",
      categoryConfigs: "category-monetization-configs",
      moderationRules: "chat-moderation-rules",
    });

    const loader = vi.fn().mockResolvedValue({ ok: true });
    const result = await withCatalogCache(
      loader,
      ["test-key"],
      [CATALOG_CACHE_TAGS.platformSettings],
      60
    );

    expect(result).toEqual({ ok: true });
    expect(loader).toHaveBeenCalledTimes(1);
    expect(() => revalidateCatalogTag(CATALOG_CACHE_TAGS.platformSettings)).not.toThrow();
  });

  it("sizes pg.Pool conservatively in serverless mode vs local/server mode", () => {
    expect(getPoolOptions(true)).toEqual({
      max: 4,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      allowExitOnIdle: true,
    });
    expect(getPoolOptions(false)).toEqual({
      max: 20,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      allowExitOnIdle: false,
    });
  });
});
