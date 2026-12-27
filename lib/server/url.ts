/**
 * Shared server-side URL & photo-URL safety helpers.
 */

export function getBaseAppUrl(): string {
  return (process.env.TELEGRAM_WEBAPP_URL || "https://yabota.et").replace(/\/+$/, "");
}

export function resolveRequestOrigin(req: Request): string {
  const url = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || url.host;
  return `${proto}://${host}`;
}

export function isSafePhotoUrl(raw: string): boolean {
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
