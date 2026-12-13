import { revalidateTag, unstable_cache } from "next/cache";

export const CATALOG_CACHE_TAGS = {
  venues: "venues-catalog",
  vendors: "vendors-catalog",
  platformSettings: "platform-settings",
  categoryConfigs: "category-monetization-configs",
  moderationRules: "chat-moderation-rules",
} as const;

interface MemoryCacheEntry {
  value: unknown;
  expiresAt: number;
  tags: string[];
}

const memoryCache = new Map<string, MemoryCacheEntry>();

function isTestEnv(): boolean {
  return typeof process !== "undefined" && Boolean(process.env.VITEST);
}

/**
 * Safely invalidates a Next.js cache tag (and warm-lambda in-memory cache)
 * without throwing in non-Next test/CLI contexts.
 */
export function revalidateCatalogTag(tag: string): void {
  for (const [key, entry] of memoryCache.entries()) {
    if (entry.tags.includes(tag)) {
      memoryCache.delete(key);
    }
  }
  if (isTestEnv()) return;
  try {
    revalidateTag(tag);
  } catch {
    // No-op when called outside Next.js request/runtime context
  }
}

/**
 * Wraps an async catalog/config query in an in-lambda memory cache + Next.js `unstable_cache`
 * with tag-based invalidation, falling back to direct execution in Vitest/CLI environments.
 */
export async function withCatalogCache<T>(
  fn: () => Promise<T>,
  keyParts: string[],
  tags: string[],
  revalidateSeconds = 60
): Promise<T> {
  if (isTestEnv()) {
    return fn();
  }

  const memKey = keyParts.join("::");
  const now = Date.now();
  const cachedEntry = memoryCache.get(memKey);
  if (cachedEntry && cachedEntry.expiresAt > now) {
    return cachedEntry.value as T;
  }

  let value: T;
  try {
    const cached = unstable_cache(fn, keyParts, {
      tags,
      revalidate: revalidateSeconds,
    });
    value = await cached();
  } catch {
    value = await fn();
  }

  memoryCache.set(memKey, {
    value,
    expiresAt: Date.now() + Math.min(revalidateSeconds * 1000, 30_000),
    tags: [...tags],
  });

  return value;
}
