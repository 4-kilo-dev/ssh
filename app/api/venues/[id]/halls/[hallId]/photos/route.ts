import { NextResponse } from "next/server";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { authenticateSession } from "@/lib/auth/require-auth";
import {
  addHallPhoto,
  getHallById,
  removeHallPhoto,
} from "@/lib/services/hall-service";
import { assertPartnerSubscriptionUnlockedForAccount } from "@/lib/services/subscription-guard";
import { getVenueById } from "@/lib/services/venue-service";
import { checkVenueAccess } from "@/lib/services/venue-staff-service";
import {
  deleteFromS3,
  extractHallMediaKey,
  normalizeHallPhotoUrl,
  uploadToS3,
} from "@/lib/storage/s3";

const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
]);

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

type RouteParams = {
  params: Promise<{ id: string; hallId: string }>;
};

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

async function resolveUploadedHallPhotoUrl(
  req: Request,
  venueId: string,
  hallId: string
): Promise<{ photoUrl?: string; errorResponse?: NextResponse }> {
  const contentTypeHeader = req.headers.get("content-type") || "";

  if (contentTypeHeader.includes("multipart/form-data")) {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return {
        errorResponse: NextResponse.json(
          { error: "No file provided in form data" },
          { status: 400 }
        ),
      };
    }

    const mimeType = (file.type || "image/jpeg").toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      return {
        errorResponse: NextResponse.json(
          { error: "Only JPEG, PNG, WebP, or AVIF images are allowed" },
          { status: 400 }
        ),
      };
    }

    if (file.size > MAX_PHOTO_BYTES) {
      return {
        errorResponse: NextResponse.json(
          { error: "Uploaded image exceeds the 10MB size limit" },
          { status: 413 }
        ),
      };
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.byteLength > MAX_PHOTO_BYTES) {
      return {
        errorResponse: NextResponse.json(
          { error: "Uploaded image exceeds the 10MB size limit" },
          { status: 413 }
        ),
      };
    }

    const safeName = (file.name || "photo.jpg")
      .replace(/[^a-zA-Z0-9.-]/g, "_")
      .replace(/\.{2,}/g, "_");
    const key = `venues/${venueId}/halls/${hallId}/${Date.now()}-${safeName}`;
    return {
      photoUrl: normalizeHallPhotoUrl(
        await uploadToS3({ buffer, key, contentType: mimeType })
      ),
    };
  }

  const body = await req.json().catch(() => ({}));
  const { preset, photoUrl: directUrl } = body;

  if (preset && typeof preset === "string") {
    const normalized = preset.toLowerCase().trim();
    const relPath = PRESET_IMAGE_MAP[normalized];
    if (!relPath) {
      return {
        errorResponse: NextResponse.json(
          {
            error: `Unknown preset '${preset}'. Available: ${Object.keys(PRESET_IMAGE_MAP).join(", ")}`,
          },
          { status: 400 }
        ),
      };
    }

    const absPath = path.resolve(process.cwd(), relPath);
    if (!existsSync(absPath)) {
      return {
        errorResponse: NextResponse.json(
          { error: `Asset file not found on disk: ${relPath}` },
          { status: 404 }
        ),
      };
    }

    const buffer = readFileSync(absPath);
    const ext = path.extname(relPath).slice(1) || "jpg";
    const mimeType = ext === "png" ? "image/png" : "image/jpeg";
    const key = `venues/${venueId}/halls/${hallId}/${normalized}-${Date.now()}.${ext}`;
    return {
      photoUrl: normalizeHallPhotoUrl(
        await uploadToS3({ buffer, key, contentType: mimeType })
      ),
    };
  }

  if (directUrl && typeof directUrl === "string") {
    if (!isSafePhotoUrl(directUrl)) {
      return {
        errorResponse: NextResponse.json(
          { error: "Invalid photoUrl: must be an http(s) URL or local /images/ path" },
          { status: 400 }
        ),
      };
    }
    return { photoUrl: normalizeHallPhotoUrl(directUrl) };
  }

  return {
    errorResponse: NextResponse.json(
      {
        error:
          "Either multipart form-data 'file', JSON 'preset' (e.g. 'bellevue'), or 'photoUrl' is required",
      },
      { status: 400 }
    ),
  };
}

/**
 * GET /api/venues/[id]/halls/[hallId]/photos
 * Public endpoint: lists all photos attached to a specific hall.
 */
export async function GET(_req: Request, { params }: RouteParams) {
  try {
    const { id, hallId } = await params;
    const hall = await getHallById(hallId);
    if (!hall || hall.venueId !== id) {
      return NextResponse.json({ error: "Hall not found" }, { status: 404 });
    }
    return NextResponse.json({ status: "ok", photos: hall.photos || [] });
  } catch (err) {
    console.error("[/api/venues/[id]/halls/[hallId]/photos]", err);
    return NextResponse.json({ error: "Failed to get hall photos" }, { status: 500 });
  }
}

/**
 * POST /api/venues/[id]/halls/[hallId]/photos
 * Uploads a photo to MinIO / S3 and attaches it to the hall.
 * Caller must be an authorized manager/owner/concierge staff for the venue or super_admin.
 */
export async function POST(req: Request, { params }: RouteParams) {
  try {
    const { id, hallId } = await params;
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json(
        { error: auth.error || "Authentication required" },
        { status: auth.status }
      );
    }

    const [venue, hall] = await Promise.all([getVenueById(id), getHallById(hallId)]);
    if (!venue || !hall || hall.venueId !== id) {
      return NextResponse.json({ error: "Hall not found" }, { status: 404 });
    }

    const access = await checkVenueAccess(id, auth.account.id, "manager");
    if (!access.authorized && auth.account.role !== "super_admin") {
      return NextResponse.json(
        { error: "Unauthorized: only venue managers or super_admin can add hall photos" },
        { status: 403 }
      );
    }

    await assertPartnerSubscriptionUnlockedForAccount("venue", id, auth.account.id);

    const { photoUrl, errorResponse } = await resolveUploadedHallPhotoUrl(req, id, hallId);
    if (errorResponse || !photoUrl) {
      return errorResponse!;
    }

    const updated = await addHallPhoto(
      id,
      hallId,
      auth.account.id,
      photoUrl,
      auth.account.role
    );

    return NextResponse.json(
      {
        status: "ok",
        photoUrl,
        photos: updated.photos,
        hall: updated,
      },
      { status: 201 }
    );
  } catch (err) {
    return apiErrorResponse(err, "Failed to upload hall photo");
  }
}

/**
 * DELETE /api/venues/[id]/halls/[hallId]/photos
 * Removes a photo from the hall and best-effort deletes its S3 object if owned under this hall's prefix.
 */
export async function DELETE(req: Request, { params }: RouteParams) {
  try {
    const { id, hallId } = await params;
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json(
        { error: auth.error || "Authentication required" },
        { status: auth.status }
      );
    }

    const [venue, hall] = await Promise.all([getVenueById(id), getHallById(hallId)]);
    if (!venue || !hall || hall.venueId !== id) {
      return NextResponse.json({ error: "Hall not found" }, { status: 404 });
    }

    const access = await checkVenueAccess(id, auth.account.id, "manager");
    if (!access.authorized && auth.account.role !== "super_admin") {
      return NextResponse.json(
        { error: "Unauthorized: only venue managers or super_admin can delete hall photos" },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const body = await req.json().catch(() => ({}));
    const photoUrl = searchParams.get("photoUrl") || body.photoUrl;

    if (!photoUrl || typeof photoUrl !== "string") {
      return NextResponse.json({ error: "photoUrl parameter is required" }, { status: 400 });
    }

    const normalizedTarget = normalizeHallPhotoUrl(photoUrl);
    const existingPhotos = Array.isArray(hall.photos) ? hall.photos : [];
    const existsOnHall = existingPhotos.some(
      (p) => p === photoUrl || normalizeHallPhotoUrl(p) === normalizedTarget
    );
    if (!existsOnHall) {
      return NextResponse.json({ error: "Photo not found on this hall" }, { status: 404 });
    }

    const updated = await removeHallPhoto(
      id,
      hallId,
      auth.account.id,
      photoUrl,
      auth.account.role
    );

    const hallPrefix = `venues/${id}/halls/${hallId}/`;
    try {
      const key = extractHallMediaKey(photoUrl);
      if (key && key.startsWith(hallPrefix)) {
        await deleteFromS3(key);
      }
    } catch {
      // Ignore S3 deletion error on external or relative URLs
    }

    return NextResponse.json({ status: "ok", photos: updated.photos, hall: updated });
  } catch (err) {
    return apiErrorResponse(err, "Failed to delete hall photo");
  }
}
