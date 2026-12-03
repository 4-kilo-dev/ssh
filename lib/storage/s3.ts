/**
 * S3-compatible Object Storage Client.
 *
 * Implements AWS Signature Version 4 (SigV4) using standard Node.js crypto and fetch.
 * Works seamlessly with MinIO (self-hosted VPS) or AWS S3 / Cloudflare R2 without extra dependencies.
 */
import { createHmac, createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export interface UploadOptions {
  buffer: Buffer | Uint8Array;
  key: string;
  contentType?: string;
}

function readDotEnvFallback(): Record<string, string> {
  const out: Record<string, string> = {};
  const candidates = [path.resolve(process.cwd(), ".env"), "/home/venue/addisvenue/.env"];
  for (const envPath of candidates) {
    try {
      if (!existsSync(envPath)) continue;
      const raw = readFileSync(envPath, "utf8");
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eqIdx = trimmed.indexOf("=");
        if (eqIdx <= 0) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        if (out[key]) continue;
        let val = trimmed.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (val) out[key] = val;
      }
    } catch {
      // Ignore filesystem errors and rely on process.env
    }
  }
  return out;
}

function getEnvConfig() {
  let endpoint = process.env.S3_ENDPOINT?.trim();
  let bucket = process.env.S3_BUCKET_NAME?.trim();
  let accessKey = process.env.S3_ACCESS_KEY?.trim();
  let secretKey = process.env.S3_SECRET_KEY?.trim();
  let region = process.env.S3_REGION?.trim();
  let publicUrlRaw = process.env.S3_PUBLIC_URL?.trim();

  if (!endpoint || !accessKey || !secretKey || !bucket || !region || !publicUrlRaw) {
    const fallback = readDotEnvFallback();
    endpoint = endpoint || fallback.S3_ENDPOINT;
    bucket = bucket || fallback.S3_BUCKET_NAME;
    accessKey = accessKey || fallback.S3_ACCESS_KEY;
    secretKey = secretKey || fallback.S3_SECRET_KEY;
    region = region || fallback.S3_REGION;
    publicUrlRaw = publicUrlRaw || fallback.S3_PUBLIC_URL;
  }

  bucket = bucket || "venues";
  region = region || "us-east-1";

  if (!endpoint || !accessKey || !secretKey) {
    throw new Error(
      "S3 storage is not configured: S3_ENDPOINT, S3_ACCESS_KEY, and S3_SECRET_KEY are required"
    );
  }

  const normalizedEndpoint = endpoint.replace(/\/+$/, "");
  const publicUrl = (publicUrlRaw || `${normalizedEndpoint}/${bucket}`).replace(
    /\/+$/,
    ""
  );

  return { endpoint: normalizedEndpoint, bucket, accessKey, secretKey, region, publicUrl };
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

/**
 * Uploads a file buffer directly to S3/MinIO using SigV4.
 * Returns the permanent public access URL.
 */
export async function uploadToS3(options: UploadOptions): Promise<string> {
  const { buffer, key, contentType = "image/jpeg" } = options;
  const config = getEnvConfig();
  const service = "s3";

  const cleanKey = key.replace(/^\/+/, "");
  const payloadHash = createHash("sha256").update(buffer).digest("hex");

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);

  const url = new URL(config.endpoint);
  const host = url.host;
  const canonicalUri = `/${config.bucket}/${cleanKey}`;
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = `PUT\n${canonicalUri}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;

  const credentialScope = `${dateStamp}/${config.region}/${service}/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${createHash("sha256").update(canonicalRequest).digest("hex")}`;

  const kDate = hmacSha256("AWS4" + config.secretKey, dateStamp);
  const kRegion = createHmac("sha256", kDate).update(config.region).digest();
  const kService = createHmac("sha256", kRegion).update(service).digest();
  const kSigning = createHmac("sha256", kService).update("aws4_request").digest();
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  const authHeader = `AWS4-HMAC-SHA256 Credential=${config.accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const uploadEndpoint = `${config.endpoint}/${config.bucket}/${cleanKey}`;
  const res = await fetch(uploadEndpoint, {
    method: "PUT",
    headers: {
      Host: host,
      "x-amz-date": amzDate,
      "x-amz-content-sha256": payloadHash,
      Authorization: authHeader,
      "Content-Type": contentType,
    },
    body: buffer,
  });

  if (!res.ok) {
    const errorText = await res.text().catch(() => "");
    throw new Error(`S3 upload failed (${res.status} ${res.statusText}): ${errorText}`);
  }

  return `${config.publicUrl}/${cleanKey}`;
}

/**
 * Infers the MIME content type from a receipt/attachment key and optional response header.
 */
export function inferReceiptContentType(key: string, headerType?: string | null): string {
  const normalizedHeader = headerType?.split(";")[0]?.trim().toLowerCase();
  if (normalizedHeader && normalizedHeader !== "application/octet-stream") {
    return normalizedHeader;
  }

  const lower = key.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".avif")) return "image/avif";
  return "image/jpeg";
}

/**
 * Downloads an object from S3/MinIO using SigV4.
 */
export async function getFromS3(
  key: string
): Promise<{ buffer: Buffer; contentType: string }> {
  const config = getEnvConfig();
  const service = "s3";
  const cleanKey = key.replace(/^\/+/, "");

  const payloadHash = createHash("sha256").update("").digest("hex");
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);

  const url = new URL(config.endpoint);
  const host = url.host;
  const canonicalUri = `/${config.bucket}/${cleanKey}`;
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = `GET\n${canonicalUri}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;

  const credentialScope = `${dateStamp}/${config.region}/${service}/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${createHash("sha256").update(canonicalRequest).digest("hex")}`;

  const kDate = hmacSha256("AWS4" + config.secretKey, dateStamp);
  const kRegion = createHmac("sha256", kDate).update(config.region).digest();
  const kService = createHmac("sha256", kRegion).update(service).digest();
  const kSigning = createHmac("sha256", kService).update("aws4_request").digest();
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  const authHeader = `AWS4-HMAC-SHA256 Credential=${config.accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const getEndpoint = `${config.endpoint}/${config.bucket}/${cleanKey}`;
  const res = await fetch(getEndpoint, {
    method: "GET",
    headers: {
      Host: host,
      "x-amz-date": amzDate,
      "x-amz-content-sha256": payloadHash,
      Authorization: authHeader,
    },
  });

  if (res.status === 404) {
    throw new Error("Receipt file not found");
  }
  if (!res.ok) {
    throw new Error(`S3 download failed (${res.status} ${res.statusText})`);
  }

  return {
    buffer: Buffer.from(await res.arrayBuffer()),
    contentType: inferReceiptContentType(cleanKey, res.headers.get("content-type")),
  };
}

/**
 * Deletes an object from S3/MinIO using SigV4.
 */
export async function deleteFromS3(key: string): Promise<boolean> {
  const config = getEnvConfig();
  const service = "s3";
  const cleanKey = key.replace(/^\/+/, "");

  const payloadHash = createHash("sha256").update("").digest("hex");
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);

  const url = new URL(config.endpoint);
  const host = url.host;
  const canonicalUri = `/${config.bucket}/${cleanKey}`;
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = `DELETE\n${canonicalUri}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;

  const credentialScope = `${dateStamp}/${config.region}/${service}/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${createHash("sha256").update(canonicalRequest).digest("hex")}`;

  const kDate = hmacSha256("AWS4" + config.secretKey, dateStamp);
  const kRegion = createHmac("sha256", kDate).update(config.region).digest();
  const kService = createHmac("sha256", kRegion).update(service).digest();
  const kSigning = createHmac("sha256", kService).update("aws4_request").digest();
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  const authHeader = `AWS4-HMAC-SHA256 Credential=${config.accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const deleteEndpoint = `${config.endpoint}/${config.bucket}/${cleanKey}`;
  const res = await fetch(deleteEndpoint, {
    method: "DELETE",
    headers: {
      Host: host,
      "x-amz-date": amzDate,
      "x-amz-content-sha256": payloadHash,
      Authorization: authHeader,
    },
  });

  return res.ok || res.status === 404;
}
