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

/** Checks the file's leading bytes against the declared type (the browser-sent type is untrusted). */
function matchesFileSignature(buf: Buffer, mime: string): boolean {
  const ascii = (start: number, end: number) => buf.subarray(start, end).toString("latin1");
  switch (mime) {
    case "image/jpeg":
    case "image/jpg":
      return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case "image/png":
      return buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/webp":
      return buf.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
    case "image/avif":
      return buf.length >= 12 && ascii(4, 8) === "ftyp" && /^avi[fs]$/.test(ascii(8, 12));
    case "application/pdf":
      return buf.length >= 5 && ascii(0, 5) === "%PDF-";
    default:
      return false;
  }
}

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

    // Reject oversized bodies before req.formData() buffers them into memory.
    // Allow a little room for the multipart boundaries and field headers.
    const declaredLength = Number(req.headers.get("content-length") ?? "");
    if (Number.isFinite(declaredLength) && declaredLength > MAX_RECEIPT_BYTES + 64 * 1024) {
      return NextResponse.json(
        { error: "Uploaded file exceeds the 10MB size limit" },
        { status: 413 }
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
    if (!matchesFileSignature(buffer, mimeType)) {
      return NextResponse.json(
        { error: "The file content doesn't match its type. Upload a JPEG, PNG, WebP, AVIF image or a PDF." },
        { status: 400 }
      );
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const key = `receipts/${auth.account.id}/${Date.now()}-${safeName}`;

    try {
      await uploadToS3({ buffer, key, contentType: mimeType });
    } catch (s3Err) {
      const msg = s3Err instanceof Error ? s3Err.message : "";
      if (msg.includes("S3 storage is not configured")) {
        // Local-disk fallback is for development only. In production the files would
        // be lost on the next deploy, so fail loudly instead.
        if (process.env.VERCEL === "1" || process.env.NODE_ENV === "production") {
          console.error("[/api/uploads/receipt] S3 storage is not configured");
          return NextResponse.json(
            { error: "Receipt uploads are temporarily unavailable. Please try again later." },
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
    console.error("[/api/uploads/receipt]", err);
    return NextResponse.json({ error: "Failed to upload receipt. Please try again." }, { status: 500 });
  }
}
