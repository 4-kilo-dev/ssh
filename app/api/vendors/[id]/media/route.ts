import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { authenticateSession } from "@/lib/auth/require-auth";
import { uploadToS3 } from "@/lib/storage/s3";
import { getVendorById, updateVendor } from "@/lib/services/vendor-service";

const MAX_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

async function canManageVendor(id: string, req: Request) {
  const auth = await authenticateSession(req);
  if (!auth.account) return { auth, vendor: null, allowed: false };
  const vendor = await getVendorById(id);
  const allowed = Boolean(vendor && (vendor.ownerId === auth.account.id || auth.account.role === "super_admin" || auth.account.role === "ops_admin"));
  return { auth, vendor, allowed };
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const { auth, vendor, allowed } = await canManageVendor(id, req);
    if (!auth.account) return NextResponse.json({ error: auth.error }, { status: auth.status });
    if (!vendor) return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
    if (!allowed) return NextResponse.json({ error: "Not authorized to manage this vendor" }, { status: 403 });

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) return NextResponse.json({ error: "No photo provided" }, { status: 400 });
    const contentType = (file.type || "").toLowerCase();
    if (!IMAGE_TYPES.has(contentType)) return NextResponse.json({ error: "Upload a JPEG, PNG, WebP, or AVIF image" }, { status: 400 });
    if (file.size > MAX_BYTES) return NextResponse.json({ error: "Photo must be 10MB or smaller" }, { status: 413 });

    const buffer = Buffer.from(await file.arrayBuffer());
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const key = `vendor-media/${id}/${Date.now()}-${safeName}`;
    let url: string;
    try {
      url = await uploadToS3({ buffer, key, contentType });
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (!message.includes("S3 storage is not configured") || process.env.VERCEL === "1") throw err;
      const localPath = path.resolve(process.cwd(), ".local-uploads", key);
      mkdirSync(path.dirname(localPath), { recursive: true });
      writeFileSync(localPath, buffer);
      url = `/api/vendors/${id}/media/file?key=${encodeURIComponent(key)}`;
    }

    const media = [...(Array.isArray(vendor.media) ? vendor.media : []), url];
    const updated = await updateVendor({ vendorId: id, callerId: auth.account.id, media });
    return NextResponse.json({ status: "ok", media: updated.media, vendor: updated }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to upload vendor photo" }, { status: 400 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const { auth, vendor, allowed } = await canManageVendor(id, req);
    if (!auth.account) return NextResponse.json({ error: auth.error }, { status: auth.status });
    if (!vendor) return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
    if (!allowed) return NextResponse.json({ error: "Not authorized to manage this vendor" }, { status: 403 });
    const url = new URL(req.url).searchParams.get("url");
    if (!url) return NextResponse.json({ error: "Photo URL is required" }, { status: 400 });
    const media = (Array.isArray(vendor.media) ? vendor.media : []).filter((photo) => photo !== url);
    const updated = await updateVendor({ vendorId: id, callerId: auth.account.id, media });
    return NextResponse.json({ status: "ok", media: updated.media, vendor: updated });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to remove vendor photo" }, { status: 400 });
  }
}
