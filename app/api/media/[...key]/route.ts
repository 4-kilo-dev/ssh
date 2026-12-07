import { NextResponse } from "next/server";
import { getFromS3 } from "@/lib/storage/s3";

const SAFE_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;
const VENUE_MEDIA_KEY_RE = /^venues\/[0-9a-fA-F-]{36}\/[a-zA-Z0-9._-]+$/;
const HALL_MEDIA_KEY_RE =
  /^venues\/[0-9a-fA-F-]{36}\/halls\/[0-9a-fA-F-]{36}\/[a-zA-Z0-9._-]+$/;

type RouteParams = {
  params: Promise<{ key: string[] }>;
};

export async function GET(_req: Request, { params }: RouteParams) {
  try {
    const { key: segments } = await params;
    if (
      !Array.isArray(segments) ||
      (segments.length !== 3 && segments.length !== 5) ||
      segments.some((seg) => !SAFE_SEGMENT_RE.test(seg) || seg.includes(".."))
    ) {
      return NextResponse.json({ error: "Invalid media key" }, { status: 400 });
    }

    const key = segments.join("/");
    if ((!VENUE_MEDIA_KEY_RE.test(key) && !HALL_MEDIA_KEY_RE.test(key)) || key.includes("..")) {
      return NextResponse.json({ error: "Invalid media key" }, { status: 400 });
    }

    const { buffer, contentType } = await getFromS3(key);
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load media";
    if (msg.toLowerCase().includes("not found")) {
      return NextResponse.json({ error: "Media file not found" }, { status: 404 });
    }
    if (msg.includes("S3 storage is not configured")) {
      return NextResponse.json({ error: msg }, { status: 503 });
    }
    return NextResponse.json({ error: "Failed to load media" }, { status: 500 });
  }
}
