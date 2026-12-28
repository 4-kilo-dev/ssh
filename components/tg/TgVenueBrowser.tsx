"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { useDemo } from "@/lib/store";
import { Link } from "@/lib/nav";
import { t } from "@/lib/i18n";
import { formatNumber } from "@/lib/format";
import { useVenueFiltersV2, type SortKey } from "@/lib/venue-filters-v2";
import { tv2, type V2CopyKey } from "@/lib/venue-filters-v2-copy";
import { ListState } from "@/components/StatePatterns";
import { VenueListSkeleton } from "@/components/LoadingSkeleton";
import { VenueCard, useDemoLoading } from "@/components/CoreFlow";
import { TgSheet } from "@/components/tg/TgSheet";
import { VenueFiltersV2 } from "@/components/venues-v2/VenueFiltersV2";

/**
 * Mini App venue list. Same shared filter hook, predicate and option lists as
 * the web VenueBrowser, but the filter rail becomes a bottom sheet and results
 * are a single column of the same VenueCard.
 */
export function TgVenueBrowser() {
  const { locale, venues, bookings } = useDemo();
  const params = useSearchParams();
  const loading = useDemoLoading();
  const [sheetOpen, setSheetOpen] = useState(false);

  const controller = useVenueFiltersV2(venues, bookings, {
    query: params.get("q") ?? "",
    area: params.get("area") ?? "",
    types: params.get("type") ? [params.get("type") as string] : [],
  });
  const { filters, results, activeCount, clear, sort, setSort } = controller;

  const sheetFooter = <>
    <button className="btn btn-secondary full-width" type="button" onClick={clear}>
      <X size={15} aria-hidden="true" />{t("clearFilters", locale)}
    </button>
    <button className="btn btn-primary full-width" type="button" onClick={() => setSheetOpen(false)}>
      {t("applyFilters", locale)} · {formatNumber(results.length, locale)}
    </button>
  </>;

  return <div className="page-stack">
    <div className="venue-discovery-intro">
      <div className="breadcrumbs"><Link href="/tg">{t("home", locale)}</Link><span aria-hidden="true">/</span><span>{t("venues", locale)}</span></div>
      <form className="venue-discovery-search" role="search" onSubmit={(event) => event.preventDefault()}>
        <Search size={20} aria-hidden="true" />
        <input className="field" value={filters.query} onChange={(event) => controller.update("query", event.target.value)} placeholder={t("searchPlaceholder", locale)} aria-label={t("search", locale)} />
      </form>
      <header className="page-heading"><div className="eyebrow">{t("homeKicker", locale)}</div><h1>{t("latestVenues", locale)}</h1><p>{t("homeDescription", locale)}</p></header>
    </div>

    <div className="tg-toolbar">
      <button className="btn btn-secondary" type="button" onClick={() => setSheetOpen(true)} aria-haspopup="dialog">
        <SlidersHorizontal size={16} aria-hidden="true" />
        {t("filters", locale)}{activeCount > 0 ? ` (${formatNumber(activeCount, locale)})` : ""}
      </button>
      <div className="v2-sort"><label htmlFor="tg-venue-sort">{tv2("fSort", locale)}</label><select id="tg-venue-sort" className="field" value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>{(["recommended", "priceLow", "priceHigh", "capacityHigh", "capacityLow"] as SortKey[]).map((key) => <option key={key} value={key}>{tv2(`sort.${key}` as V2CopyKey, locale)}</option>)}</select></div>
      <p className="eyebrow" role="status">{loading ? t("listLoading", locale) : <>{formatNumber(results.length, locale)} {t("venues", locale)}</>}</p>
    </div>

    <ListState locale={locale} items={results.length} loading={loading} noResults={activeCount > 0} emptyKey="emptyVenues" loadingContent={<VenueListSkeleton label={t("listLoading", locale)} />}>
      <div className="venue-grid">
        {results.map((venue, index) => <VenueCard key={`${venue.id}-${index}`} venue={venue} />)}
      </div>
    </ListState>

    <TgSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={t("filters", locale)} footer={sheetFooter}>
      <VenueFiltersV2 locale={locale} controller={controller} idPrefix="tg-venue" touch />
    </TgSheet>
  </div>;
}
