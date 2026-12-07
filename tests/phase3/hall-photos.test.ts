import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { eq } from "drizzle-orm";
import { setupTestDatabase, type TestDbInstance } from "../helpers/db";
import { halls } from "../../lib/db/schema";
import { createAccount } from "../../lib/services/account-service";
import { createSession, SESSION_COOKIE_NAME } from "../../lib/auth/session";
import { createVenue } from "../../lib/services/venue-service";
import { createHall } from "../../lib/services/hall-service";
import { createSlotBlock } from "../../lib/services/slot-block-service";
import { addDays, todayInAddis } from "../../lib/services/venue-calendar-service";
import {
  GET as getHallPhotosRoute,
  POST as uploadHallPhotoRoute,
  DELETE as deleteHallPhotoRoute,
} from "../../app/api/venues/[id]/halls/[hallId]/photos/route";
import { GET as getVenueHallsRoute } from "../../app/api/venues/[id]/halls/route";
import { GET as getVenueRoute } from "../../app/api/venues/[id]/route";
import { GET as getVenueAvailabilityRoute } from "../../app/api/venues/[id]/availability/route";
import { GET as getMediaRoute } from "../../app/api/media/[...key]/route";

describe("Hall Photos API, Media Proxy & Per-Hall Availability", () => {
  let testDb: TestDbInstance;

  beforeAll(async () => {
    testDb = await setupTestDatabase();
  });

  afterAll(async () => {
    await testDb.cleanup();
  });

  function makeCookieHeader(sessionToken: string): Record<string, string> {
    return {
      cookie: `${SESSION_COOKIE_NAME}=${sessionToken}`,
    };
  }

  function makeJsonHeaders(sessionToken: string): HeadersInit {
    return {
      "Content-Type": "application/json",
      ...makeCookieHeader(sessionToken),
    };
  }

  it("uploads, serves, normalizes, deletes hall photos via /api/media and reports per-hall availability", async () => {
    vi.stubEnv("S3_ENDPOINT", "http://mock-s3.local:9000");
    vi.stubEnv("S3_ACCESS_KEY", "test-access-key");
    vi.stubEnv("S3_SECRET_KEY", "test-secret-key");
    vi.stubEnv("S3_BUCKET_NAME", "venues");
    vi.stubEnv("S3_PUBLIC_URL", "http://mock-s3.local:9000/venues");

    const storedObjects = new Map<string, { body: Uint8Array; contentType: string }>();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const urlStr =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      const method = (init?.method || "GET").toUpperCase();
      const headers = (init?.headers || {}) as Record<string, string>;

      if (method === "PUT") {
        expect(headers.Authorization || headers.authorization || "").toMatch(
          /^AWS4-HMAC-SHA256 /
        );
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
        name: "Hall Photo Manager",
        phone: "+251911991001",
        role: "venue_manager",
      });
      const session = await createSession(manager.id);

      const venue = await createVenue({
        managerId: manager.id,
        name: "Skylight Grand Test",
        area: "Bole",
        type: "Hotel ballroom",
      });

      const hallA = await createHall(manager.id, {
        venueId: venue.id,
        name: "Addis Ballroom",
        capacity: 500,
        setting: "indoor",
        pricePerDayEtb: 120000,
      });

      const hallB = await createHall(manager.id, {
        venueId: venue.id,
        name: "Garden Pavilion",
        capacity: 220,
        setting: "covered-outdoor",
        pricePerDayEtb: 65000,
      });

      // 1. Unauthenticated upload fails with 401
      const unauthReq = new Request(
        `http://localhost/api/venues/${venue.id}/halls/${hallA.id}/photos`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ preset: "bellevue" }),
        }
      );
      const unauthRes = await uploadHallPhotoRoute(unauthReq, {
        params: Promise.resolve({ id: venue.id, hallId: hallA.id }),
      });
      expect(unauthRes.status).toBe(401);

      // 2. Foreign manager upload fails with 403
      const foreignMgr = await createAccount({
        name: "Foreign Hall Manager",
        phone: "+251911991002",
        role: "venue_manager",
      });
      const foreignSession = await createSession(foreignMgr.id);
      const foreignReq = new Request(
        `http://localhost/api/venues/${venue.id}/halls/${hallA.id}/photos`,
        {
          method: "POST",
          headers: makeJsonHeaders(foreignSession.sessionToken),
          body: JSON.stringify({ preset: "bellevue" }),
        }
      );
      const foreignRes = await uploadHallPhotoRoute(foreignReq, {
        params: Promise.resolve({ id: venue.id, hallId: hallA.id }),
      });
      expect(foreignRes.status).toBe(403);

      // 3. Mismatched venue/hall fails with 404
      const foreignVenue = await createVenue({
        managerId: foreignMgr.id,
        name: "Other Venue",
        area: "CMC",
        type: "Garden venue",
      });
      const mismatchReq = new Request(
        `http://localhost/api/venues/${foreignVenue.id}/halls/${hallA.id}/photos`,
        {
          method: "POST",
          headers: makeJsonHeaders(session.sessionToken),
          body: JSON.stringify({ preset: "bellevue" }),
        }
      );
      const mismatchRes = await uploadHallPhotoRoute(mismatchReq, {
        params: Promise.resolve({ id: foreignVenue.id, hallId: hallA.id }),
      });
      expect(mismatchRes.status).toBe(404);

      // 4a. Multipart FormData upload (including `..` filename sanitization) -> 201
      const fakeJpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
      const formData = new FormData();
      formData.append(
        "file",
        new File([fakeJpegBytes], "grand..hall photo.jpeg", { type: "image/jpeg" })
      );
      const multipartReq = new Request(
        `http://localhost/api/venues/${venue.id}/halls/${hallA.id}/photos`,
        {
          method: "POST",
          headers: makeCookieHeader(session.sessionToken),
          body: formData,
        }
      );
      const multipartRes = await uploadHallPhotoRoute(multipartReq, {
        params: Promise.resolve({ id: venue.id, hallId: hallA.id }),
      });
      expect(multipartRes.status).toBe(201);
      const multipartData = await multipartRes.json();
      expect(multipartData.photoUrl).toMatch(
        new RegExp(`^/api/media/venues/${venue.id}/halls/${hallA.id}/`)
      );
      expect(multipartData.photoUrl).not.toContain("..");

      // 4b. JSON preset upload -> 201
      const presetReq = new Request(
        `http://localhost/api/venues/${venue.id}/halls/${hallA.id}/photos`,
        {
          method: "POST",
          headers: makeJsonHeaders(session.sessionToken),
          body: JSON.stringify({ preset: "bellevue" }),
        }
      );
      const presetRes = await uploadHallPhotoRoute(presetReq, {
        params: Promise.resolve({ id: venue.id, hallId: hallA.id }),
      });
      expect(presetRes.status).toBe(201);
      const presetData = await presetRes.json();
      expect(presetData.photoUrl).toMatch(
        new RegExp(`^/api/media/venues/${venue.id}/halls/${hallA.id}/bellevue-`)
      );
      expect(presetData.photos).toEqual([multipartData.photoUrl, presetData.photoUrl]);

      // 5. GET endpoints return normalized hall photos
      const getPhotosRes = await getHallPhotosRoute(
        new Request(`http://localhost/api/venues/${venue.id}/halls/${hallA.id}/photos`),
        { params: Promise.resolve({ id: venue.id, hallId: hallA.id }) }
      );
      expect(getPhotosRes.status).toBe(200);
      expect((await getPhotosRes.json()).photos).toEqual([
        multipartData.photoUrl,
        presetData.photoUrl,
      ]);

      const getHallsRes = await getVenueHallsRoute(
        new Request(`http://localhost/api/venues/${venue.id}/halls`),
        { params: Promise.resolve({ id: venue.id }) }
      );
      expect(getHallsRes.status).toBe(200);
      const getHallsData = await getHallsRes.json();
      const loadedHallA = getHallsData.halls.find((h: any) => h.id === hallA.id);
      expect(loadedHallA.photos).toEqual([multipartData.photoUrl, presetData.photoUrl]);

      const getVenueRes = await getVenueRoute(
        new Request(`http://localhost/api/venues/${venue.id}`),
        { params: Promise.resolve({ id: venue.id }) }
      );
      expect(getVenueRes.status).toBe(200);
      const getVenueData = await getVenueRes.json();
      const venueHallA = getVenueData.halls.find((h: any) => h.id === hallA.id);
      expect(venueHallA.photos).toEqual([multipartData.photoUrl, presetData.photoUrl]);

      // 6. GET /api/media/[...key] streams 5-segment hall photo & blocks receipts / traversal
      const presetFilename = presetData.photoUrl.split("/").pop()!;
      const mediaRes = await getMediaRoute(
        new Request(`http://localhost${presetData.photoUrl}`),
        {
          params: Promise.resolve({
            key: ["venues", venue.id, "halls", hallA.id, presetFilename],
          }),
        }
      );
      expect(mediaRes.status).toBe(200);
      expect(mediaRes.headers.get("content-type")).toBe("image/jpeg");
      expect(mediaRes.headers.get("cache-control")).toContain("immutable");
      expect((await mediaRes.arrayBuffer()).byteLength).toBeGreaterThan(1000);

      const blockedReceiptRes = await getMediaRoute(
        new Request(
          "http://localhost/api/media/receipts/00000000-0000-0000-0000-000000000001/123-slip.jpg"
        ),
        {
          params: Promise.resolve({
            key: ["receipts", "00000000-0000-0000-0000-000000000001", "123-slip.jpg"],
          }),
        }
      );
      expect(blockedReceiptRes.status).toBe(400);

      const blockedTraversalRes = await getMediaRoute(
        new Request(
          `http://localhost/api/media/venues/${venue.id}/halls/${hallA.id}/..%2Fsecret.jpg`
        ),
        {
          params: Promise.resolve({
            key: ["venues", venue.id, "halls", hallA.id, "../secret.jpg"],
          }),
        }
      );
      expect(blockedTraversalRes.status).toBe(400);

      // 7. Legacy plain http:// URL is normalized on read and deletable via /api/media,
      // while https:// custom CDN URLs stay untouched (Option 2 compatibility)
      const legacyHttpUrl = `http://178.105.14.11:29000/venues/venues/${venue.id}/halls/${hallA.id}/99999-legacy.jpeg`;
      const normalizedLegacyUrl = `/api/media/venues/${venue.id}/halls/${hallA.id}/99999-legacy.jpeg`;
      const httpsCustomUrl = "https://cdn.example.com/custom-hall.jpg";

      await testDb.db
        .update(halls)
        .set({
          photos: [
            legacyHttpUrl,
            httpsCustomUrl,
            multipartData.photoUrl,
            presetData.photoUrl,
          ],
        })
        .where(eq(halls.id, hallA.id));

      const legacyReadRes = await getHallPhotosRoute(
        new Request(`http://localhost/api/venues/${venue.id}/halls/${hallA.id}/photos`),
        { params: Promise.resolve({ id: venue.id, hallId: hallA.id }) }
      );
      expect((await legacyReadRes.json()).photos).toEqual([
        normalizedLegacyUrl,
        httpsCustomUrl,
        multipartData.photoUrl,
        presetData.photoUrl,
      ]);

      const delLegacyRes = await deleteHallPhotoRoute(
        new Request(`http://localhost/api/venues/${venue.id}/halls/${hallA.id}/photos`, {
          method: "DELETE",
          headers: makeJsonHeaders(session.sessionToken),
          body: JSON.stringify({ photoUrl: normalizedLegacyUrl }),
        }),
        { params: Promise.resolve({ id: venue.id, hallId: hallA.id }) }
      );
      expect(delLegacyRes.status).toBe(200);
      expect((await delLegacyRes.json()).photos).toEqual([
        httpsCustomUrl,
        multipartData.photoUrl,
        presetData.photoUrl,
      ]);

      // Remove custom https URL (not in S3 prefix)
      const delHttpsRes = await deleteHallPhotoRoute(
        new Request(`http://localhost/api/venues/${venue.id}/halls/${hallA.id}/photos`, {
          method: "DELETE",
          headers: makeJsonHeaders(session.sessionToken),
          body: JSON.stringify({ photoUrl: httpsCustomUrl }),
        }),
        { params: Promise.resolve({ id: venue.id, hallId: hallA.id }) }
      );
      expect(delHttpsRes.status).toBe(200);

      // 8. Deleting both S3-uploaded photos removes DB entries & deletes S3 objects
      const delMultipartRes = await deleteHallPhotoRoute(
        new Request(
          `http://localhost/api/venues/${venue.id}/halls/${hallA.id}/photos?photoUrl=${encodeURIComponent(multipartData.photoUrl)}`,
          {
            method: "DELETE",
            headers: makeCookieHeader(session.sessionToken),
          }
        ),
        { params: Promise.resolve({ id: venue.id, hallId: hallA.id }) }
      );
      expect(delMultipartRes.status).toBe(200);

      const delPresetRes = await deleteHallPhotoRoute(
        new Request(`http://localhost/api/venues/${venue.id}/halls/${hallA.id}/photos`, {
          method: "DELETE",
          headers: makeJsonHeaders(session.sessionToken),
          body: JSON.stringify({ photoUrl: presetData.photoUrl }),
        }),
        { params: Promise.resolve({ id: venue.id, hallId: hallA.id }) }
      );
      expect(delPresetRes.status).toBe(200);
      expect((await delPresetRes.json()).photos).toEqual([]);
      expect(storedObjects.size).toBe(0);

      // 9. Per-hall availability returns independent statuses and normalized hall photos
      await testDb.db
        .update(halls)
        .set({ photos: [legacyHttpUrl] })
        .where(eq(halls.id, hallA.id));

      const targetDate = addDays(todayInAddis(), 5);
      await createSlotBlock({
        managerId: manager.id,
        hallId: hallA.id,
        startTime: new Date(`${targetDate}T08:00:00+03:00`),
        endTime: new Date(`${targetDate}T14:00:00+03:00`),
        reason: "Morning corporate summit",
      });

      const availRes = await getVenueAvailabilityRoute(
        new Request(
          `http://localhost/api/venues/${venue.id}/availability?from=${targetDate}&to=${targetDate}`
        ),
        { params: Promise.resolve({ id: venue.id }) }
      );
      expect(availRes.status).toBe(200);
      const availData = await availRes.json();

      const calHallA = availData.halls.find((h: any) => h.id === hallA.id);
      const calHallB = availData.halls.find((h: any) => h.id === hallB.id);
      expect(calHallA.photos).toEqual([normalizedLegacyUrl]);
      expect(calHallB.photos).toEqual([]);

      const dayEntry = availData.days[0];
      const availHallA = dayEntry.halls.find((h: any) => h.hallId === hallA.id);
      const availHallB = dayEntry.halls.find((h: any) => h.hallId === hallB.id);

      expect(availHallA.free).toEqual({
        morning: false,
        evening: true,
        fullDay: false,
      });
      expect(availHallB.free).toEqual({
        morning: true,
        evening: true,
        fullDay: true,
      });
    } finally {
      fetchSpy.mockRestore();
      vi.unstubAllEnvs();
    }
  });
});
