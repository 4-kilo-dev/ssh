import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { eq } from "drizzle-orm";
import { setupTestDatabase, type TestDbInstance } from "../helpers/db";
import { venues } from "../../lib/db/schema";
import { createAccount } from "../../lib/services/account-service";
import { createSession, SESSION_COOKIE_NAME } from "../../lib/auth/session";
import { createVenue } from "../../lib/services/venue-service";
import {
  POST as uploadVenuePhotoRoute,
  GET as getVenuePhotosRoute,
  DELETE as deleteVenuePhotoRoute,
} from "../../app/api/venues/[id]/photos/route";
import { GET as getMediaRoute } from "../../app/api/media/[...key]/route";

describe("Venue Photos API & S3 Storage", () => {
  let testDb: TestDbInstance;

  beforeAll(async () => {
    testDb = await setupTestDatabase();
  });

  afterAll(async () => {
    await testDb.cleanup();
  });

  function makeAuthHeaders(sessionToken: string): HeadersInit {
    return {
      "Content-Type": "application/json",
      cookie: `${SESSION_COOKIE_NAME}=${sessionToken}`,
    };
  }

  it("proves POST /api/venues/[id]/photos uploads the Bellevue photo, serves it via /api/media, and normalizes legacy HTTP URLs", async () => {
    vi.stubEnv("S3_ENDPOINT", "http://mock-s3.local:9000");
    vi.stubEnv("S3_ACCESS_KEY", "test-access-key");
    vi.stubEnv("S3_SECRET_KEY", "test-secret-key");
    vi.stubEnv("S3_BUCKET_NAME", "venues");
    vi.stubEnv("S3_PUBLIC_URL", "http://mock-s3.local:9000/venues");

    const storedObjects = new Map<string, { body: Uint8Array; contentType: string }>();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method || "GET").toUpperCase();
      const headers = (init?.headers || {}) as Record<string, string>;

      if (method === "PUT") {
        expect(headers.Authorization || headers.authorization || "").toMatch(/^AWS4-HMAC-SHA256 /);
        const rawBody = init?.body;
        const bytes =
          rawBody instanceof Uint8Array
            ? new Uint8Array(rawBody)
            : rawBody instanceof ArrayBuffer
              ? new Uint8Array(rawBody)
              : new Uint8Array(Buffer.from(String(rawBody ?? "")));
        storedObjects.set(urlStr, {
          body: bytes,
          contentType: headers["Content-Type"] || headers["content-type"] || "image/jpeg",
        });
        return new Response(null, { status: 200 });
      }
      if (method === "GET") {
        const entry = storedObjects.get(urlStr);
        if (!entry) return new Response("Not found", { status: 404 });
        return new Response(new Uint8Array(entry.body), {
          status: 200,
          headers: { "Content-Type": entry.contentType },
        });
      }
      if (method === "DELETE") {
        storedObjects.delete(urlStr);
        return new Response(null, { status: 204 });
      }
      return new Response("Method not allowed", { status: 405 });
    });

    try {
      const manager = await createAccount({
        name: "Bellevue Manager",
        phone: "+251911990001",
        role: "venue_manager",
      });
      const session = await createSession(manager.id);

      const venue = await createVenue({
        managerId: manager.id,
        name: "Bellevue Hotel Test",
        area: "Central Megenagna",
        type: "Hotel ballroom",
      });

      // 1. Unauthenticated upload fails with 401
      const unauthReq = new Request(`http://localhost/api/venues/${venue.id}/photos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset: "bellevue" }),
      });
      const unauthRes = await uploadVenuePhotoRoute(unauthReq, {
        params: Promise.resolve({ id: venue.id }),
      });
      expect(unauthRes.status).toBe(401);

      // 2. Foreign manager upload fails with 403
      const foreignMgr = await createAccount({
        name: "Foreign Manager",
        phone: "+251911990002",
        role: "venue_manager",
      });
      const foreignSession = await createSession(foreignMgr.id);
      const foreignReq = new Request(`http://localhost/api/venues/${venue.id}/photos`, {
        method: "POST",
        headers: makeAuthHeaders(foreignSession.sessionToken),
        body: JSON.stringify({ preset: "bellevue" }),
      });
      const foreignRes = await uploadVenuePhotoRoute(foreignReq, {
        params: Promise.resolve({ id: venue.id }),
      });
      expect(foreignRes.status).toBe(403);

      // 3. Authorized manager uploads the Bellevue picture preset -> normalized to /api/media/venues/...
      const uploadReq = new Request(`http://localhost/api/venues/${venue.id}/photos`, {
        method: "POST",
        headers: makeAuthHeaders(session.sessionToken),
        body: JSON.stringify({ preset: "bellevue" }),
      });
      const uploadRes = await uploadVenuePhotoRoute(uploadReq, {
        params: Promise.resolve({ id: venue.id }),
      });
      expect(uploadRes.status).toBe(201);
      const uploadData = await uploadRes.json();

      expect(uploadData.status).toBe("ok");
      expect(uploadData.photoUrl).toMatch(new RegExp(`^/api/media/venues/${venue.id}/bellevue-`));
      expect(uploadData.photos.length).toBe(1);
      expect(uploadData.photos[0]).toBe(uploadData.photoUrl);

      // 4. GET /api/venues/[id]/photos returns the normalized photo URL
      const getReq = new Request(`http://localhost/api/venues/${venue.id}/photos`);
      const getRes = await getVenuePhotosRoute(getReq, {
        params: Promise.resolve({ id: venue.id }),
      });
      expect(getRes.status).toBe(200);
      const getData = await getRes.json();
      expect(getData.photos).toEqual([uploadData.photoUrl]);

      // 5. GET /api/media/[...key] streams the uploaded venue image bytes cleanly & blocks non-venue prefixes
      const filename = uploadData.photoUrl.split("/").pop()!;
      const mediaRes = await getMediaRoute(
        new Request(`http://localhost${uploadData.photoUrl}`),
        { params: Promise.resolve({ key: ["venues", venue.id, filename] }) }
      );
      expect(mediaRes.status).toBe(200);
      expect(mediaRes.headers.get("content-type")).toBe("image/jpeg");
      expect(mediaRes.headers.get("cache-control")).toContain("immutable");
      expect((await mediaRes.arrayBuffer()).byteLength).toBeGreaterThan(1000);

      const blockedPrivateRes = await getMediaRoute(
        new Request("http://localhost/api/media/receipts/00000000-0000-0000-0000-000000000001/123-slip.jpg"),
        { params: Promise.resolve({ key: ["receipts", "00000000-0000-0000-0000-000000000001", "123-slip.jpg"] }) }
      );
      expect(blockedPrivateRes.status).toBe(400);

      // 6. Legacy plain HTTP URL stored in Postgres is normalized on read and deletable via /api/media/...
      const legacyHttpUrl = `http://178.105.14.11:29000/venues/venues/${venue.id}/99999-legacy.jpeg`;
      const normalizedLegacyUrl = `/api/media/venues/${venue.id}/99999-legacy.jpeg`;
      await testDb.db
        .update(venues)
        .set({ photos: [legacyHttpUrl, uploadData.photoUrl] })
        .where(eq(venues.id, venue.id));

      const legacyReadRes = await getVenuePhotosRoute(
        new Request(`http://localhost/api/venues/${venue.id}/photos`),
        { params: Promise.resolve({ id: venue.id }) }
      );
      expect((await legacyReadRes.json()).photos).toEqual([normalizedLegacyUrl, uploadData.photoUrl]);

      const delLegacyRes = await deleteVenuePhotoRoute(
        new Request(`http://localhost/api/venues/${venue.id}/photos`, {
          method: "DELETE",
          headers: makeAuthHeaders(session.sessionToken),
          body: JSON.stringify({ photoUrl: normalizedLegacyUrl }),
        }),
        { params: Promise.resolve({ id: venue.id }) }
      );
      expect(delLegacyRes.status).toBe(200);
      expect((await delLegacyRes.json()).photos).toEqual([uploadData.photoUrl]);

      // 7. DELETE /api/venues/[id]/photos removes the uploaded photo and deletes the S3 object
      const deleteReq = new Request(`http://localhost/api/venues/${venue.id}/photos`, {
        method: "DELETE",
        headers: makeAuthHeaders(session.sessionToken),
        body: JSON.stringify({ photoUrl: uploadData.photoUrl }),
      });
      const deleteRes = await deleteVenuePhotoRoute(deleteReq, {
        params: Promise.resolve({ id: venue.id }),
      });
      expect(deleteRes.status).toBe(200);
      const deleteData = await deleteRes.json();
      expect(deleteData.photos.length).toBe(0);
      expect(storedObjects.size).toBe(0);
    } finally {
      fetchSpy.mockRestore();
      vi.unstubAllEnvs();
    }
  });
});
