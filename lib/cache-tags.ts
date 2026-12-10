import { revalidateTag, unstable_cache } from "next/cache";

export const CATALOG_CACHE_TAGS = {
  venues: "venues-catalog",
  vendors: "vendors-catalog",
} as const;

function isTestEnv(): boolean {
  return typeof process !== "undefined" && Boolean(process.env.VITEST);
}

/**
 * Safely invalidates a Next.js cache tag without throwing in non-Next test/CLI contexts.
 */
export function revalidateCatalogTag(tag: string): void {
  if (isTestEnv()) return;
  try {
    revalidateTag(tag);
  } catch {
    // No-op when called outside Next.js request/runtime context
  }
}

/**
 * Wraps an async catalog query in Next.js `unstable_cache` with tag-based invalidation,
 * falling back to direct execution in Vitest/CLI environments.
 */
export function withCatalogCache<T>(
  fn: () => Promise<T>,
  keyParts: string[],
  tags: string[],
  revalidateSeconds = 60
): Promise<T> {
  if (isTestEnv()) {
    return fn();
  }
  try {
    const cached = unstable_cache(fn, keyParts, {
      tags,
      revalidate: revalidateSeconds,
    });
    return cached();
  } catch {
    return fn();
  }
}
