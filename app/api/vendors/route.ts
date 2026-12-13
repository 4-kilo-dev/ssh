import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { authenticateSession } from "@/lib/auth/require-auth";
import { createVendor, listVendors, listVendorsByOwner } from "@/lib/services/vendor-service";
import { CATALOG_CACHE_TAGS, withCatalogCache } from "@/lib/cache-tags";

export async function POST(req: NextRequest) {
  const auth = await authenticateSession(req);
  if (!auth.account) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  // Only vendor or super_admin roles can register a vendor profile
  if (auth.account.role !== "vendor" && auth.account.role !== "super_admin") {
    return NextResponse.json(
      { error: "Forbidden: vendor or super_admin account required" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const {
      name,
      category,
      description,
      priceRange,
      startingPriceEtb,
      phone,
      email,
      area,
      services,
      media,
      videos,
    } = body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Vendor name is required" }, { status: 400 });
    }
    if (!category || typeof category !== "string" || !category.trim()) {
      return NextResponse.json({ error: "Category is required" }, { status: 400 });
    }

    const vendor = await createVendor({
      ownerId: auth.account.id,
      name: name.trim(),
      category: category.trim(),
      description: description?.trim() ?? null,
      priceRange: priceRange?.trim() ?? null,
      startingPriceEtb:
        startingPriceEtb !== undefined && startingPriceEtb !== null ? Number(startingPriceEtb) : null,
      phone: phone?.trim() ?? null,
      email: email?.trim() ?? null,
      area: area?.trim() ?? null,
      services: Array.isArray(services) ? services : undefined,
      media: Array.isArray(media) ? media : undefined,
      videos: Array.isArray(videos) ? videos : undefined,
    });

    return NextResponse.json({ vendor }, { status: 201 });
  } catch (err: any) {
    return apiErrorResponse(err, "Failed to create vendor");
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);

  // ?mine=true — the signed-in account's own vendor listings
  if (searchParams.get("mine") === "true") {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    try {
      const vendors = await listVendorsByOwner(auth.account.id);
      return NextResponse.json({ vendors });
    } catch (err: any) {
      console.error("[/api/vendors]", err);
      return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }
  }

  const category = searchParams.get("category") || undefined;
  const area = searchParams.get("area") || undefined;
  const verified = searchParams.get("verified");
  const limit = searchParams.get("limit") ? parseInt(searchParams.get("limit")!, 10) : undefined;
  const includeAll = searchParams.get("includeAll") === "true";

  try {
    let includeAllStatuses = false;
    if (includeAll) {
      const auth = await authenticateSession(req);
      if (
        !auth.account ||
        (auth.account.role !== "super_admin" && auth.account.role !== "ops_admin")
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: auth.account ? 403 : auth.status });
      }
      includeAllStatuses = true;
    }

    const vendors = includeAllStatuses
      ? await listVendors({
          category,
          area,
          verifiedOnly: verified === "true",
          includeAllStatuses: true,
          limit,
        })
      : await withCatalogCache(
          () =>
            listVendors({
              category,
              area,
              verifiedOnly: verified === "true",
              includeAllStatuses: false,
              limit,
            }),
          [
            "api-vendors",
            category || "",
            area || "",
            verified || "",
            limit !== undefined ? String(limit) : "",
          ],
          [CATALOG_CACHE_TAGS.vendors],
          60
        );

    const publicVendors = vendors.map((vendor) => ({ ...vendor, phone: null, email: null }));
    return NextResponse.json(
      { vendors: publicVendors },
      {
        headers: includeAllStatuses
          ? { "Cache-Control": "private, no-store" }
          : { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" },
      }
    );
  } catch (err: any) {
    console.error("[/api/vendors]", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
