import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getFromS3, inferReceiptContentType } from "@/lib/storage/s3";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const key = new URL(req.url).searchParams.get("key") || "";
  if (!key.startsWith(`vendor-media/${id}/`) || key.includes("..")) {
    return NextResponse.json({ error: "Invalid vendor media key" }, { status: 400 });
  }
  try {
    let buffer: Buffer;
    let contentType: string;
    try {
      const result = await getFromS3(key);
      buffer = result.buffer;
      contentType = result.contentType;
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (!message.includes("S3 storage is not configured") || process.env.VERCEL === "1") throw err;
      const localPath = path.resolve(process.cwd(), ".local-uploads", key);
      if (!existsSync(localPath)) return NextResponse.json({ error: "Photo not found" }, { status: 404 });
      buffer = readFileSync(localPath);
      contentType = inferReceiptContentType(key);
    }
    return new Response(new Uint8Array(buffer), { status: 200, headers: { "Content-Type": contentType, "Cache-Control": "public, max-age=31536000, immutable" } });
  } catch {
    return NextResponse.json({ error: "Photo not found" }, { status: 404 });
  }
}
