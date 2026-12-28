import { redirect } from "next/navigation";

type SearchParamsRecord = Record<string, string | string[] | undefined>;

/**
 * `/` is now the unified venue discovery surface. Redirect `/venues` cleanly
 * while preserving all incoming query parameters so old links & bookmarks keep working.
 */
export default async function VenuesRedirectPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const resolved = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(resolved ?? {})) {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item) params.append(key, item);
      }
    } else if (typeof value === "string" && value.length > 0) {
      params.set(key, value);
    }
  }
  const qs = params.toString();
  redirect(qs ? `/?${qs}` : "/");
}
