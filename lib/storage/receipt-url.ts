/**
 * Validation for user-supplied receipt and chat attachment URLs.
 *
 * Clients upload files through POST /api/uploads/receipt, which stores them under
 * `receipts/<uploaderAccountId>/<ms>-<name>` and returns a same-origin URL. Payments
 * and chat messages may only reference such a URL, and only one uploaded by the
 * caller. This stops users from:
 * - pointing a record at another user's receipt key to gain read access to it
 *   (the receipt proxy authorizes viewers by matching stored URLs), and
 * - storing arbitrary external URLs that other users' browsers would then load.
 */
const RECEIPT_KEY_RE = /^receipts\/([0-9a-fA-F-]{36})\/[0-9]+-[a-zA-Z0-9._-]+$/;
const RECEIPT_PROXY_PATH = "/api/uploads/receipt/file";

/**
 * Returns the canonical receipt URL for `raw`, `null` when `raw` is empty, or throws
 * when it is not a receipt uploaded by `uploaderAccountId`.
 */
export function normalizeOwnedReceiptUrl(
  raw: string | null | undefined,
  uploaderAccountId: string,
  field = "receiptImageUrl"
): string | null {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (!trimmed) return null;

  let key: string | null = null;
  try {
    const url = new URL(trimmed, "http://receipt.local");
    if (url.origin === "http://receipt.local" && url.pathname === RECEIPT_PROXY_PATH) {
      key = url.searchParams.get("key");
    }
  } catch {
    key = null;
  }

  const match = key ? RECEIPT_KEY_RE.exec(key) : null;
  if (!match || key!.includes("..")) {
    throw new Error(`${field} must be a file uploaded through the receipt upload endpoint`);
  }
  if (match[1].toLowerCase() !== uploaderAccountId.toLowerCase()) {
    throw new Error(`Forbidden: ${field} must reference a file you uploaded`);
  }

  return `${RECEIPT_PROXY_PATH}?key=${encodeURIComponent(key!)}`;
}
