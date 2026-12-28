"use client";

import React, { useState } from "react";
import { Link } from "@/lib/nav";
import { ArrowRight, Heart, Search, ShieldCheck, SlidersHorizontal, Users, X } from "lucide-react";
import type { Vendor } from "@/lib/mock-data";
import { useDemo } from "@/lib/store";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { ListState } from "@/components/StatePatterns";
import { vendorImage } from "@/lib/images";
import "../venues-v2/venues-v2.css";
import { Heading, localCategory, useListLoading } from "./shared";

type VendorSortKey = "recommended" | "priceLow" | "priceHigh" | "name";

export function VendorCard({ vendor }: { vendor: Vendor }) {
  const { locale, savedVendors, toggleSaved } = useDemo();
  const isSaved = savedVendors.includes(vendor.id);
  const boosted = (vendor as Vendor & { boostStatus?: string }).boostStatus === "boosted";
  const imageSrc = vendor.media?.[0] || vendorImage(vendor.category);
  return (
    <article className="venue-card vendor-market-card card">
      <div className="venue-image-wrap-rel">
        <Link
          href={`/vendors/${vendor.id}`}
          className="venue-image-link"
          aria-label={`${t("viewDetails", locale)}: ${vendor.name}`}
        >
          <img
            className="venue-image"
            src={imageSrc}
            alt={`${vendor.name} — ${localCategory(vendor.category, locale)}`}
            loading="lazy"
            onError={(event) => {
              event.currentTarget.src = "/images/vendor-generic-1.svg";
            }}
          />
          <span className="photo-chip">
            <Users size={13} aria-hidden="true" />
            {vendor.area}
          </span>
          {vendor.verified && (
            <span className="card-toprated">
              <ShieldCheck size={12} aria-hidden="true" />
              Verified
            </span>
          )}
        </Link>
        <button
          type="button"
          className="card-save-btn"
          aria-pressed={isSaved}
          aria-label={`${isSaved ? "Remove saved vendor" : "Save vendor"} ${vendor.name}`}
          onClick={() => toggleSaved(vendor.id)}
        >
          <Heart size={17} fill={isSaved ? "currentColor" : "none"} aria-hidden="true" />
        </button>
      </div>
      <div className="venue-card-body">
        <div className="card-title-row">
          <div>
            <p className="eyebrow">{localCategory(vendor.category, locale)}</p>
            <h2>
              <Link href={`/vendors/${vendor.id}`}>{vendor.name}</Link>
            </h2>
          </div>
        </div>
        <p className="muted line-clamp-3">{vendor.description}</p>
        <div className="venue-facts">
          <span>
            <Users size={15} aria-hidden="true" />
            {vendor.area}
          </span>
          <span>
            {vendor.startingPrice > 0 ? (
              <>
                {t("startingAt", locale)} <strong>{formatETB(vendor.startingPrice, locale)}</strong>
              </>
            ) : (
              <strong>Price on request</strong>
            )}
          </span>
        </div>
        <div className="tag-list">
          {boosted && <span className="tag">Featured</span>}
          {vendor.services.slice(0, 3).map((service) => (
            <span className="tag" key={service}>
              {service}
            </span>
          ))}
        </div>
        <Link className="btn btn-primary full-width venue-card-cta" href={`/vendors/${vendor.id}`}>
          {t("viewDetails", locale)} <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

export function CustomerVendorBrowser() {
  const { locale, vendors, categories } = useDemo();
  const loading = useListLoading();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [area, setArea] = useState("");
  const [service, setService] = useState("");
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [sort, setSort] = useState<VendorSortKey>("recommended");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const areas = Array.from(new Set(vendors.map((vendor) => vendor.area))).sort();
  const services = Array.from(new Set(vendors.flatMap((vendor) => vendor.services))).sort();
  const filtered = vendors.filter((vendor) => {
    const matchesSearch = `${vendor.name} ${vendor.category} ${vendor.area} ${vendor.services.join(" ")}`
      .toLowerCase()
      .includes(query.toLowerCase());
    const matchesPrice =
      (!minimum || vendor.startingPrice >= Number(minimum)) &&
      (!maximum || vendor.startingPrice <= Number(maximum));
    return (
      vendor.status === "Active" &&
      matchesSearch &&
      (!category || vendor.category === category) &&
      (!area || vendor.area === area) &&
      (!service || vendor.services.includes(service)) &&
      matchesPrice
    );
  }).sort((a, b) => {
    switch (sort) {
      case "priceLow":
        return (a.startingPrice || Infinity) - (b.startingPrice || Infinity);
      case "priceHigh":
        return (b.startingPrice || 0) - (a.startingPrice || 0);
      case "name":
        return a.name.localeCompare(b.name);
      case "recommended":
      default: {
        const score = (vendor: Vendor) =>
          ((vendor as Vendor & { boostStatus?: string }).boostStatus === "boosted" ? 2 : 0) +
          (vendor.verified ? 1 : 0);
        return score(b) - score(a);
      }
    }
  });
  const hasFilter = Boolean(query || category || area || service || minimum || maximum);
  function clearFilters() {
    setQuery("");
    setCategory("");
    setArea("");
    setService("");
    setMinimum("");
    setMaximum("");
  }

  const filterContent = (withClear = true) => (
    <>
      <h2 className="v2-filters-title">
        <SlidersHorizontal size={18} aria-hidden="true" />
        {t("filters", locale)}
      </h2>
      <div className="v2-filters">
        <div className="v2-group">
          <label className="label" htmlFor="vendor-search-filter">{t("search", locale)}</label>
          <div className="v2-search">
            <Search size={16} aria-hidden="true" />
            <input id="vendor-search-filter" className="field" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("vendorSearchPlaceholder", locale)} />
          </div>
        </div>
        <fieldset className="v2-group">
          <legend className="v2-legend">{t("filterByCategory", locale)}</legend>
          <select id="vendor-category" className="field" value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">{t("allCategories", locale)}</option>
            {categories.map((value) => <option key={value} value={value}>{localCategory(value, locale)}</option>)}
          </select>
        </fieldset>
        <fieldset className="v2-group">
          <legend className="v2-legend">{t("allAreas", locale)}</legend>
          <select id="vendor-area" className="field" value={area} onChange={(event) => setArea(event.target.value)}>
            <option value="">{t("allAreas", locale)}</option>
            {areas.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </fieldset>
        <fieldset className="v2-group">
          <legend className="v2-legend">{t("services", locale)}</legend>
          <select id="vendor-service" className="field" value={service} onChange={(event) => setService(event.target.value)}>
            <option value="">{t("services", locale)}</option>
            {services.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </fieldset>
        <fieldset className="v2-group">
          <legend className="v2-legend">{t("priceRange", locale)}</legend>
          <div className="v2-price-pair">
            <label htmlFor="vendor-min-price">{t("minPrice", locale)}<input id="vendor-min-price" className="field" type="number" min="0" value={minimum} onChange={(event) => setMinimum(event.target.value)} placeholder={t("minPrice", locale)} /></label>
            <label htmlFor="vendor-max-price">{t("maxPrice", locale)}<input id="vendor-max-price" className="field" type="number" min="0" value={maximum} onChange={(event) => setMaximum(event.target.value)} placeholder={t("maxPrice", locale)} /></label>
          </div>
        </fieldset>
      </div>
      {withClear && <button className="btn btn-secondary full-width v2-clear" type="button" onClick={clearFilters}><X size={15} aria-hidden="true" />{t("clearFilters", locale)}</button>}
    </>
  );

  return (
    <div className="page-stack">
      <div className="venue-discovery-intro">
        <div className="breadcrumbs">
          <Link href="/">{t("home", locale)}</Link>
          <span aria-hidden="true">/</span>
          <span>{t("vendors", locale)}</span>
        </div>
        <form className="venue-discovery-search" role="search" onSubmit={(event) => event.preventDefault()}>
          <Search size={20} aria-hidden="true" />
          <label className="sr-only" htmlFor="vendor-discovery-search">
            {t("search", locale)}
          </label>
          <input
            id="vendor-discovery-search"
            className="field"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("vendorSearchPlaceholder", locale)}
          />
        </form>
        <Heading title={t("vendors", locale)} description={t("vendorDirectory", locale)} />
      </div>
      <div className="discovery-layout vendor-discovery-layout">
        <div className="mobile-filter-bar vendor-filter-bar">
          <button className="btn btn-secondary" type="button" onClick={() => setMobileFiltersOpen(true)} aria-haspopup="dialog" aria-expanded={mobileFiltersOpen}>
            <SlidersHorizontal size={17} aria-hidden="true" /> {t("filters", locale)}{hasFilter ? " · Active" : ""}
          </button>
          <span className="small-note">{formatNumber(filtered.length, locale)} {t("vendors", locale)}</span>
        </div>
        <section className="results-section" aria-label={t("vendors", locale)}>
          <div className="results-toolbar">
            <div>
              <p className="eyebrow">{t("results", locale)}</p>
              <h2>
                {formatNumber(filtered.length, locale)} {t("vendors", locale)}
              </h2>
            </div>
            <button className="btn btn-secondary desktop-vendor-filter-button" type="button" onClick={() => setMobileFiltersOpen(true)} aria-haspopup="dialog" aria-expanded={mobileFiltersOpen}>
              <SlidersHorizontal size={17} aria-hidden="true" /> {t("filters", locale)}
            </button>
            <div className="v2-sort">
              <label htmlFor="vendor-sort">Sort</label>
              <select id="vendor-sort" className="field" value={sort} onChange={(event) => setSort(event.target.value as VendorSortKey)}>
                <option value="recommended">Recommended</option>
                <option value="priceLow">Price: Low to High</option>
                <option value="priceHigh">Price: High to Low</option>
                <option value="name">Name (A–Z)</option>
              </select>
            </div>
          </div>
          <ListState
            locale={locale}
            items={filtered.length}
            loading={loading}
            noResults={hasFilter}
            emptyKey="emptyVendors"
          >
            <div className="vendor-market-grid">
              {filtered.map((vendor) => (
                <VendorCard key={vendor.id} vendor={vendor} />
              ))}
            </div>
          </ListState>
        </section>
      </div>
      {mobileFiltersOpen && <div className="mobile-filter-drawer vendor-filter-drawer" role="dialog" aria-modal="true" aria-label={t("filters", locale)}>
        <button className="mobile-filter-backdrop" type="button" aria-label={t("cancel", locale)} onClick={() => setMobileFiltersOpen(false)} />
        <section className="mobile-filter-sheet">
          <span className="mobile-filter-sheet-handle" aria-hidden="true" />
          <header className="mobile-filter-sheet-head"><h2>{t("filters", locale)}</h2><button className="icon-link" type="button" aria-label={t("cancel", locale)} onClick={() => setMobileFiltersOpen(false)}><X size={20} aria-hidden="true" /></button></header>
          <div className="mobile-filter-sheet-body">{filterContent(false)}</div>
          <footer className="mobile-filter-sheet-foot"><button className="btn btn-secondary" type="button" onClick={clearFilters}><X size={15} aria-hidden="true" /> {t("clearFilters", locale)}</button><button className="btn btn-primary" type="button" onClick={() => setMobileFiltersOpen(false)}>Show {formatNumber(filtered.length, locale)} {t("vendors", locale)}</button></footer>
        </section>
      </div>}
    </div>
  );
}
