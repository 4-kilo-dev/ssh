import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { eq, like, or } from "drizzle-orm";
import { authenticateSession } from "@/lib/auth/require-auth";
import { getDb } from "@/lib/db/client";
import {
  inquiryConversations,
  inquiryMessages,
  paymentTransactions,
  vendorInquiries,
  vendorInquiryMessages,
  vendors,
} from "@/lib/db/schema";
import { checkVenueAccess } from "@/lib/services/venue-staff-service";
import { getFromS3, inferReceiptContentType } from "@/lib/storage/s3";

const RECEIPT_KEY_RE = /^receipts\/([0-9a-fA-F-]{36})\/([0-9]+-([a-zA-Z0-9._-]+))$/;

async function isAuthorizedForReceiptKey(
  key: string,
  uploaderId: string,
  account: { id: string; role: string }
): Promise<boolean> {
  if (
    account.role === "super_admin" ||
    account.role === "ops_admin" ||
    account.id === uploaderId
  ) {
    return true;
  }

  const db = getDb();
  const rawPattern = `%${key}%`;
  const encodedPattern = `%${encodeURIComponent(key)}%`;

  const matchedPayments = await db
    .select({
      payerAccountId: paymentTransactions.payerAccountId,
      venueId: paymentTransactions.venueId,
      vendorInquiryId: paymentTransactions.vendorInquiryId,
    })
    .from(paymentTransactions)
    .where(
      or(
        like(paymentTransactions.receiptImageUrl, rawPattern),
        like(paymentTransactions.receiptImageUrl, encodedPattern)
      )
    );

  for (const row of matchedPayments) {
    if (row.payerAccountId === account.id) return true;
    if (row.venueId) {
      const access = await checkVenueAccess(row.venueId, account.id, "receptionist");
      if (access.authorized) return true;
    }
    if (row.vendorInquiryId) {
      const [inq] = await db
        .select({
          customerId: vendorInquiries.customerId,
          vendorId: vendorInquiries.vendorId,
        })
        .from(vendorInquiries)
        .where(eq(vendorInquiries.id, row.vendorInquiryId))
        .limit(1);
      if (inq) {
        if (inq.customerId === account.id) return true;
        const [vendor] = await db
          .select({ ownerId: vendors.ownerId })
          .from(vendors)
          .where(eq(vendors.id, inq.vendorId))
          .limit(1);
        if (vendor?.ownerId === account.id) return true;
      }
    }
  }

  const matchedVenueMsgs = await db
    .select({
      customerId: inquiryConversations.customerId,
      venueId: inquiryConversations.venueId,
    })
    .from(inquiryMessages)
    .innerJoin(
      inquiryConversations,
      eq(inquiryMessages.conversationId, inquiryConversations.id)
    )
    .where(
      or(
        like(inquiryMessages.attachmentUrl, rawPattern),
        like(inquiryMessages.attachmentUrl, encodedPattern)
      )
    );

  for (const row of matchedVenueMsgs) {
    if (row.customerId === account.id) return true;
    const access = await checkVenueAccess(row.venueId, account.id, "receptionist");
    if (access.authorized) return true;
  }

  const matchedVendorMsgs = await db
    .select({
      customerId: vendorInquiries.customerId,
      vendorId: vendorInquiries.vendorId,
    })
    .from(vendorInquiryMessages)
    .innerJoin(
      vendorInquiries,
      eq(vendorInquiryMessages.inquiryId, vendorInquiries.id)
    )
    .where(
      or(
        like(vendorInquiryMessages.attachmentUrl, rawPattern),
        like(vendorInquiryMessages.attachmentUrl, encodedPattern)
      )
    );

  for (const row of matchedVendorMsgs) {
    if (row.customerId === account.id) return true;
    const [vendor] = await db
      .select({ ownerId: vendors.ownerId })
      .from(vendors)
      .where(eq(vendors.id, row.vendorId))
      .limit(1);
    if (vendor?.ownerId === account.id) return true;
  }

  return false;
}

export async function GET(req: Request) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const key = new URL(req.url).searchParams.get("key") || "";
    const match = RECEIPT_KEY_RE.exec(key);
    if (!match || key.includes("..")) {
      return NextResponse.json({ error: "Invalid receipt key" }, { status: 400 });
    }

    const uploaderId = match[1];
    const filename = match[3];

    const allowed = await isAuthorizedForReceiptKey(key, uploaderId, auth.account);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let buffer: Buffer;
    let contentType: string;

    try {
      const s3Res = await getFromS3(key);
      buffer = s3Res.buffer;
      contentType = s3Res.contentType;
    } catch (s3Err) {
      const msg = s3Err instanceof Error ? s3Err.message : "";
      if (msg.includes("Receipt file not found")) {
        return NextResponse.json({ error: "Receipt file not found" }, { status: 404 });
      }
      if (
        msg.includes("S3 storage is not configured") &&
        process.env.VERCEL !== "1" &&
        process.env.NODE_ENV !== "production"
      ) {
        const localPath = path.resolve(process.cwd(), ".local-uploads", key);
        if (!existsSync(localPath)) {
          return NextResponse.json({ error: "Receipt file not found" }, { status: 404 });
        }
        buffer = readFileSync(localPath);
        contentType = inferReceiptContentType(key);
      } else {
        throw s3Err;
      }
    }

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `inline; filename="${filename}"`,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[/api/uploads/receipt/file]", err);
    return NextResponse.json({ error: "Failed to load receipt" }, { status: 500 });
  }
}
