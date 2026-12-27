/**
 * Lightweight client-side in-memory cache with in-flight request deduplication
 * and prefix-based invalidation (paired with realtime WS domain events).
 */

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const DEFAULT_TTL_MS = 30_000;
const responseCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

export interface FetchCachedOptions {
  ttlMs?: number;
  force?: boolean;
  init?: RequestInit;
}

export async function fetchCachedJson<T>(
  url: string,
  options: FetchCachedOptions = {}
): Promise<T> {
  const { ttlMs = DEFAULT_TTL_MS, force = false, init } = options;
  const now = Date.now();

  if (!force) {
    const cached = responseCache.get(url) as CacheEntry<T> | undefined;
    if (cached && cached.expiresAt > now) {
      return cached.data;
    }

    const existing = inflightRequests.get(url) as Promise<T> | undefined;
    if (existing) {
      return existing;
    }
  }

  const requestPromise = (async () => {
    const response = await fetch(url, init);
    if (!response.ok) {
      throw new Error(`Request failed (${response.status}) for ${url}`);
    }
    const data = (await response.json()) as T;
    responseCache.set(url, {
      data,
      expiresAt: Date.now() + ttlMs,
    });
    return data;
  })().finally(() => {
    inflightRequests.delete(url);
  });

  inflightRequests.set(url, requestPromise);
  return requestPromise;
}

export function getCachedJson<T>(url: string): { data: T; isStale: boolean } | null {
  const cached = responseCache.get(url) as CacheEntry<T> | undefined;
  if (!cached) return null;
  return { data: cached.data, isStale: cached.expiresAt <= Date.now() };
}

export function invalidateClientCache(prefixOrUrl?: string): void {
  if (!prefixOrUrl) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key === prefixOrUrl || key.startsWith(prefixOrUrl)) {
      responseCache.delete(key);
    }
  }
}
