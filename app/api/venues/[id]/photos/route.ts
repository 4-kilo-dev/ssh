import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getVenueById, addVenuePhoto, removeVenuePhoto } from "@/lib/services/venue-service";
import { checkVenueAccess } from "@/lib/services/venue-staff-service";
import {
  deleteFromS3,
  extractVenueMediaKey,
  normalizeVenuePhotoUrl,
  uploadToS3,
} from "@/lib/storage/s3";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
]);

function isSafePhotoUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.startsWith("/images/") || trimmed.startsWith("/api/media/venues/")) {
    return !trimmed.includes("..");
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

type RouteParams = {
  params: Promise<{ id: string }>;
};

const PRESET_IMAGE_MAP: Record<string, string> = {
  bellevue: "public/images/bellevue.jpg",
  golf: "public/images/Golf.jpg",
  vibeshotel: "public/images/vibeshotel.jpg",
  landing: "public/images/landing.jpg",
  landingtwo: "public/images/landingtwo.jpg",
  stayeasy: "public/images/stayeasy.jpg",
  kaleb: "public/images/kaleb.jpg",
  gold: "public/images/gold.jpg",
  get: "public/images/get.jpg",
  deo: "public/images/deo.jpg",
  eli: "public/images/eli.jpg",
  mon: "public/images/mon.jpg",
  ras: "public/images/ras.jpg",
  sap: "public/images/sap.jpg",
};

/**
 * GET /api/venues/[id]/photos
 * Public endpoint: lists all photos attached to the venue.
 */
export async function GET(_req: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const venue = await getVenueById(id);
    if (!venue) {
      return NextResponse.json({ error: "Venue not found" }, { status: 404 });
    }
    return NextResponse.json({ status: "ok", photos: venue.photos || [] });
  } catch (err) {
    console.error("[/api/venues/[id]/photos]", err);
    const message = "Failed to get venue photos";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/venues/[id]/photos
 * Uploads a photo to MinIO / S3 and attaches its public URL to the venue.
 * 
 * Accepts:
 *   1. multipart/form-data with a "file" field (real file upload to S3).
 *   2. application/json with { preset: "bellevue" } (uploads the local asset to S3).
 *   3. application/json with { photoUrl: "https://..." } (direct URL).
 * 
 * Caller must be the owning venue_manager or super_admin.
 */
export async function POST(req: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error || "Authentication required" }, { status: auth.status });
    }

    const venue = await getVenueById(id);
    if (!venue) {
      return NextResponse.json({ error: "Venue not found" }, { status: 404 });
    }

    const access = await checkVenueAccess(id, auth.account.id, "manager");
    if (!access.authorized) {
      return NextResponse.json(
        { error: "Unauthorized: only venue managers or super_admin can add photos" },
        { status: 403 }
      );
    }

    let photoUrl = "";
    const contentTypeHeader = req.headers.get("content-type") || "";

    if (contentTypeHeader.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      if (!file) {
        return NextResponse.json({ error: "No file provided in form data" }, { status: 400 });
      }

      const mimeType = (file.type || "image/jpeg").toLowerCase();
      if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
        return NextResponse.json(
          { error: "Only JPEG, PNG, WebP, or AVIF images are allowed" },
          { status: 400 }
        );
      }

      if (file.size > MAX_PHOTO_BYTES) {
        return NextResponse.json(
          { error: "Uploaded image exceeds the 10MB size limit" },
          { status: 413 }
        );
      }

      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      if (buffer.byteLength > MAX_PHOTO_BYTES) {
        return NextResponse.json(
          { error: "Uploaded image exceeds the 10MB size limit" },
          { status: 413 }
        );
      }

      const safeName = file.name.replace(/[^a-zA-Z0-9.-]/g, "_");
      const key = `venues/${id}/${Date.now()}-${safeName}`;

      photoUrl = normalizeVenuePhotoUrl(
        await uploadToS3({ buffer, key, contentType: mimeType })
      );
    } else {
      const body = await req.json().catch(() => ({}));
      const { preset, photoUrl: directUrl } = body;

      if (preset && typeof preset === "string") {
        const normalized = preset.toLowerCase().trim();
        const relPath = PRESET_IMAGE_MAP[normalized];
        if (!relPath) {
          return NextResponse.json({
            error: `Unknown preset '${preset}'. Available: ${Object.keys(PRESET_IMAGE_MAP).join(", ")}`,
          }, { status: 400 });
        }

        const absPath = path.resolve(process.cwd(), relPath);
        if (!existsSync(absPath)) {
          return NextResponse.json({ error: `Asset file not found on disk: ${relPath}` }, { status: 404 });
        }

        const buffer = readFileSync(absPath);
        const ext = path.extname(relPath).slice(1) || "jpg";
        const mimeType = ext === "png" ? "image/png" : "image/jpeg";
        const key = `venues/${id}/${normalized}-${Date.now()}.${ext}`;

        photoUrl = normalizeVenuePhotoUrl(
          await uploadToS3({ buffer, key, contentType: mimeType })
        );
      } else if (directUrl && typeof directUrl === "string") {
        if (!isSafePhotoUrl(directUrl)) {
          return NextResponse.json(
            { error: "Invalid photoUrl: must be an http(s) URL or local /images/ path" },
            { status: 400 }
          );
        }
        photoUrl = normalizeVenuePhotoUrl(directUrl);
      } else {
        return NextResponse.json({
          error: "Either multipart form-data 'file', JSON 'preset' (e.g. 'bellevue'), or 'photoUrl' is required",
        }, { status: 400 });
      }
    }

    const updated = await addVenuePhoto(id, auth.account.id, photoUrl, auth.account.role);

    return NextResponse.json({
      status: "ok",
      photoUrl,
      photos: updated.photos,
      venue: updated,
    }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, "Failed to upload photo");
  }
}

/**
 * DELETE /api/venues/[id]/photos
 * Removes a photo from the venue.
 */
export async function DELETE(req: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error || "Authentication required" }, { status: auth.status });
    }

    const venue = await getVenueById(id);
    if (!venue) {
      return NextResponse.json({ error: "Venue not found" }, { status: 404 });
    }

    const access = await checkVenueAccess(id, auth.account.id, "manager");
    if (!access.authorized) {
      return NextResponse.json(
        { error: "Unauthorized: only venue managers or super_admin can delete photos" },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const body = await req.json().catch(() => ({}));
    const photoUrl = searchParams.get("photoUrl") || body.photoUrl;

    if (!photoUrl || typeof photoUrl !== "string") {
      return NextResponse.json({ error: "photoUrl parameter is required" }, { status: 400 });
    }

    const normalizedTarget = normalizeVenuePhotoUrl(photoUrl);
    const existingPhotos = Array.isArray(venue.photos) ? venue.photos : [];
    const existsOnVenue = existingPhotos.some(
      (p) => p === photoUrl || normalizeVenuePhotoUrl(p) === normalizedTarget
    );
    if (!existsOnVenue) {
      return NextResponse.json({ error: "Photo not found on this venue" }, { status: 404 });
    }

    const updated = await removeVenuePhoto(id, auth.account.id, photoUrl, auth.account.role);

    // Only delete objects owned under this venue's S3 prefix (`venues/{id}/...`).
    try {
      const key = extractVenueMediaKey(photoUrl);
      if (key && key.startsWith(`venues/${id}/`)) {
        await deleteFromS3(key);
      }
    } catch {
      // Ignore S3 deletion error on external or relative URLs
    }

    return NextResponse.json({ status: "ok", photos: updated.photos, venue: updated });
  } catch (err) {
    return apiErrorResponse(err, "Failed to delete photo");
  }
}
