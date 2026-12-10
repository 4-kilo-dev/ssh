import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchCachedJson, invalidateClientCache } from "@/lib/client-cache";

describe("client-cache", () => {
  afterEach(() => {
    invalidateClientCache();
    vi.unstubAllGlobals();
  });

  it("caches responses within TTL and deduplicates concurrent requests", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ venues: [{ id: "v1" }] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const [a, b] = await Promise.all([
      fetchCachedJson<{ venues: Array<{ id: string }> }>("/api/venues"),
      fetchCachedJson<{ venues: Array<{ id: string }> }>("/api/venues"),
    ]);

    expect(a).toEqual({ venues: [{ id: "v1" }] });
    expect(b).toEqual({ venues: [{ id: "v1" }] });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const c = await fetchCachedJson<{ venues: Array<{ id: string }> }>("/api/venues");
    expect(c).toEqual({ venues: [{ id: "v1" }] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("bypasses cache on force=true and clears matching prefixes on invalidateClientCache", async () => {
    let count = 0;
    const fetchMock = vi.fn().mockImplementation(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ count: ++count }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const first = await fetchCachedJson<{ count: number }>("/api/venues");
    expect(first.count).toBe(1);

    const forced = await fetchCachedJson<{ count: number }>("/api/venues", { force: true });
    expect(forced.count).toBe(2);

    invalidateClientCache("/api/venues");
    const afterInvalidate = await fetchCachedJson<{ count: number }>("/api/venues");
    expect(afterInvalidate.count).toBe(3);
  });
});
