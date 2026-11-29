"use client";

import React, { useState } from "react";
import { Link } from "@/lib/nav";
import { Bell, Heart, MapPin, Search } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatETB } from "@/lib/format";
import { t } from "@/lib/i18n";
import { ListState } from "@/components/StatePatterns";
import { PageHeading, useLoading } from "./shared";

export function CustomerSavedVendors() {
  const demo = useDemo();
  const { locale } = demo;
  const loading = useLoading();
  const [query, setQuery] = useState("");
  const vendors = demo.vendors.filter((vendor) => demo.savedVendors.includes(vendor.id));
  const filtered = vendors.filter((vendor) =>
    `${vendor.name} ${vendor.category} ${vendor.area}`.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="page-stack">
      <PageHeading title={t("savedVendorsTitle", locale)} description={t("savedVendorsHelp", locale)} />
      <label className="label" htmlFor="saved-vendor-search">
        <Search size={15} aria-hidden="true" />
        {t("search", locale)}
      </label>
      <input
        id="saved-vendor-search"
        className="field"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("vendorSearchPlaceholder", locale)}
      />
      <ListState locale={locale} items={filtered.length} loading={loading} noResults={Boolean(query)} emptyKey="emptySavedVendors">
        <div className="stacked-list">
          {filtered.map((vendor) => (
            <article className="card inquiry-row" key={vendor.id}>
              <div>
                <p className="eyebrow">{vendor.category}</p>
                <h2>{vendor.name}</h2>
                <p>
                  <MapPin size={15} aria-hidden="true" />
                  {vendor.area} · {formatETB(vendor.startingPrice, locale)}
                </p>
              </div>
              <div className="inquiry-row-side">
                <Link className="btn btn-secondary" href={`/vendors/${vendor.id}`}>
                  {t("viewDetails", locale)}
                </Link>
                <button className="btn btn-secondary" type="button" onClick={() => demo.toggleSaved(vendor.id)}>
                  <Heart size={15} aria-hidden="true" />
                  {t("removeSaved", locale)}
                </button>
              </div>
            </article>
          ))}
        </div>
      </ListState>
    </div>
  );
}

export function CustomerNotifications() {
  const demo = useDemo();
  const { locale } = demo;
  const loading = useLoading();
  const [query, setQuery] = useState("");
  const notifications: Array<{ id: string; title: string; message: string }> = [];
  const filtered = notifications.filter((item) =>
    `${item.title} ${item.message}`.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="page-stack">
      <PageHeading title={t("notificationsTitle", locale)} />
      <label className="label" htmlFor="customer-notice-search">
        {t("search", locale)}
      </label>
      <input
        id="customer-notice-search"
        className="field"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("searchPlaceholder", locale)}
      />
      <ListState locale={locale} items={filtered.length} loading={loading} noResults={Boolean(query)} emptyKey="emptyNotifications">
        <div className="stacked-list">
          {filtered.map((item) => (
            <article className="card notification-card" key={item.id}>
              <Bell size={17} aria-hidden="true" />
              <div>
                <h2>{item.title}</h2>
                <p>{item.message}</p>
              </div>
            </article>
          ))}
        </div>
      </ListState>
    </div>
  );
}
