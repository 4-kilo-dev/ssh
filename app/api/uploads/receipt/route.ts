import { NextResponse } from "next/server";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { authenticateSession } from "@/lib/auth/require-auth";
import { uploadToS3 } from "@/lib/storage/s3";

const MAX_RECEIPT_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
  "application/pdf",
]);

export async function POST(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "multipart/form-data with 'file' field is required" },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "No file provided in form data" }, { status: 400 });
    }

    const mimeType = (file.type || "image/jpeg").toLowerCase();
    if (!ALLOWED_MIMES.has(mimeType)) {
      return NextResponse.json(
        { error: "Only JPEG, PNG, WebP, AVIF images or PDF documents are allowed" },
        { status: 400 }
      );
    }

    if (file.size > MAX_RECEIPT_BYTES) {
      return NextResponse.json(
        { error: "Uploaded file exceeds the 10MB size limit" },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.byteLength > MAX_RECEIPT_BYTES) {
      return NextResponse.json(
        { error: "Uploaded file exceeds the 10MB size limit" },
        { status: 413 }
      );
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const key = `receipts/${auth.account.id}/${Date.now()}-${safeName}`;

    try {
      await uploadToS3({ buffer, key, contentType: mimeType });
    } catch (s3Err) {
      const msg = s3Err instanceof Error ? s3Err.message : "";
      if (msg.includes("S3 storage is not configured")) {
        if (process.env.VERCEL === "1") {
          return NextResponse.json(
            {
              error:
                "Receipt storage (S3) is not configured on this deployment yet. Add S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY, and S3_BUCKET_NAME in Vercel Environment Variables and redeploy.",
            },
            { status: 503 }
          );
        }
        const localPath = path.resolve(process.cwd(), ".local-uploads", key);
        mkdirSync(path.dirname(localPath), { recursive: true });
        writeFileSync(localPath, buffer);
      } else {
        throw s3Err;
      }
    }

    return NextResponse.json(
      {
        status: "ok",
        key,
        url: `/api/uploads/receipt/file?key=${encodeURIComponent(key)}`,
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to upload receipt";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
