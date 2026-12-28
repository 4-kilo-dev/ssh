/**
 * Dev-only gate for the UI Lab (Live Design Studio).
 * Active in local development or when explicitly opted in via NEXT_PUBLIC_ENABLE_UI_LAB=true.
 */
export function isUiLabEnabled(): boolean {
  return (
    process.env.NODE_ENV === "development" ||
    process.env.NEXT_PUBLIC_ENABLE_UI_LAB === "true"
  );
}
