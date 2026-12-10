"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavBase } from "@/lib/nav";
import { useRealtimeSubscription } from "@/lib/realtime/client-bus";
import { ArrowRight, Bell, Check, Heart, MapPin } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { venueImage, vendorImage } from "@/lib/images";
import { PageHeading } from "./shared";

interface NotificationRow {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

export function CustomerSavedVendors() {
  const { locale, setSavedState } = useDemo();
  const isWeb = useNavBase() === "";
  const [loading, setLoading] = useState(true);
  const [venueItems, setVenueItems] = useState<any[]>([]);
  const [vendorItems, setVendorItems] = useState<any[]>([]);
  const [query, setQuery] = useState("");

  const loadSaved = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/saved");
      if (res.ok) {
        const data = await res.json();
        setVenueItems(Array.isArray(data.venueItems) ? data.venueItems : []);
        setVendorItems(Array.isArray(data.vendorItems) ? data.vendorItems : []);
        setSavedState({
          venues: Array.isArray(data.venues) ? data.venues : [],
          vendors: Array.isArray(data.vendors) ? data.vendors : [],
        });
      }
    } catch {
      // Ignore
    } finally {
      if (!silent) setLoading(false);
    }
  }, [setSavedState]);

  useEffect(() => {
    loadSaved(false);
  }, [loadSaved]);

  useRealtimeSubscription(["saved", "venues", "vendors"], () => {
    loadSaved(true);
  }, { enabled: isWeb });

  const removeSaved = async (type: "venue" | "vendor", id: string) => {
    const res = await fetch("/api/saved", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, id, saved: false }),
    });
    if (res.ok) {
      const data = await res.json();
      setVenueItems(Array.isArray(data.venueItems) ? data.venueItems : []);
      setVendorItems(Array.isArray(data.vendorItems) ? data.vendorItems : []);
      setSavedState({
        venues: Array.isArray(data.venues) ? data.venues : [],
        vendors: Array.isArray(data.vendors) ? data.vendors : [],
      });
    }
  };

  const q = query.toLowerCase();
  const filteredVenues = venueItems.filter((v) =>
    `${v.name} ${v.area} ${v.type}`.toLowerCase().includes(q)
  );
  const filteredVendors = vendorItems.filter((v) =>
    `${v.name} ${v.category} ${v.area || ""}`.toLowerCase().includes(q)
  );

  return (
    <div className="page-stack saved-page">
      <PageHeading title={t("saved", locale)} description="Saved venues and vendors for your event." />
      <div className="saved-search">
        <input
          id="saved-vendor-search"
          className="field"
          aria-label={t("search", locale)}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("searchPlaceholder", locale)}
        />
      </div>

      {loading ? (
        <section className="card" style={{ padding: "24px", textAlign: "center" }}>
          <p className="muted">Loading saved items...</p>
        </section>
      ) : filteredVenues.length === 0 && filteredVendors.length === 0 ? (
        <section className="card empty-state">
          <h2>No saved venues or vendors yet</h2>
          <p className="muted">Tap the heart icon on any venue or vendor listing to keep track of your favorites.</p>
          <div className="form-actions">
            <Link className="btn btn-primary" href="/venues">
              {t("exploreVenues", locale)}
            </Link>
            <Link className="btn btn-secondary" href="/vendors">
              {t("exploreVendors", locale)}
            </Link>
          </div>
        </section>
      ) : (
        <div className="page-stack">
          {filteredVenues.length > 0 && (
            <section className="page-stack">
              <h2>Saved Venues ({filteredVenues.length})</h2>
              <div className="stacked-list saved-items-list">
                {filteredVenues.map((venue) => (
                  <article className="card inquiry-row saved-item" key={venue.id}>
                    <img className="saved-item-media" src={venueImage(venue)} alt="" aria-hidden="true" />
                    <div>
                      <p className="eyebrow">{venue.type}</p>
                      <h3>{venue.name}</h3>
                      <p>
                        <MapPin size={15} aria-hidden="true" />
                        {venue.area} · {formatNumber(venue.maxCapacity || 0, locale)} {t("guests", locale)} ·{" "}
                        {Number(venue.minPriceEtb ?? venue.startingPriceEtb ?? 0) > 0
                          ? formatETB(Number(venue.minPriceEtb ?? venue.startingPriceEtb ?? 0), locale)
                          : "Price on request"}
                      </p>
                    </div>
                    <div className="inquiry-row-side">
                      <Link className="btn btn-secondary" href={`/venues/${venue.id}`}>
                        {t("viewDetails", locale)}
                      </Link>
                      <button
                        className="btn btn-secondary"
                        type="button"
                        onClick={() => removeSaved("venue", venue.id)}
                      >
                        <Heart size={15} aria-hidden="true" />
                        {t("removeSaved", locale)}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {filteredVendors.length > 0 && (
            <section className="page-stack">
              <h2>Saved Vendors ({filteredVendors.length})</h2>
              <div className="stacked-list saved-items-list">
                {filteredVendors.map((vendor) => (
                  <article className="card inquiry-row saved-item" key={vendor.id}>
                    <img className="saved-item-media" src={vendorImage(vendor.category)} alt="" aria-hidden="true" />
                    <div>
                      <p className="eyebrow">{vendor.category}</p>
                      <h3>{vendor.name}</h3>
                      <p>
                        <MapPin size={15} aria-hidden="true" />
                        {vendor.area || "Addis Ababa"}
                        {vendor.startingPriceEtb
                          ? ` · ${formatETB(vendor.startingPriceEtb, locale)}`
                          : vendor.priceRange
                          ? ` · ${vendor.priceRange}`
                          : ""}
                      </p>
                    </div>
                    <div className="inquiry-row-side">
                      <Link className="btn btn-secondary" href={`/vendors/${vendor.id}`}>
                        {t("viewDetails", locale)}
                      </Link>
                      <button
                        className="btn btn-secondary"
                        type="button"
                        onClick={() => removeSaved("vendor", vendor.id)}
                      >
                        <Heart size={15} aria-hidden="true" />
                        {t("removeSaved", locale)}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export function CustomerNotifications() {
  const { locale } = useDemo();
  const isWeb = useNavBase() === "";
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [unread, setUnread] = useState(0);
  const [query, setQuery] = useState("");

  const loadNotifications = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    fetch("/api/notifications?limit=50")
      .then((res) => (res.ok ? res.json() : { notifications: [], unread: 0 }))
      .then((data) => {
        setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
        setUnread(typeof data.unread === "number" ? data.unread : 0);
      })
      .catch(() => {})
      .finally(() => {
        if (!silent) setLoading(false);
      });
  }, []);

  useEffect(() => {
    loadNotifications(false);
  }, [loadNotifications]);

  useRealtimeSubscription(
    ["notifications", "bookings", "payments", "inquiries", "tickets"],
    () => loadNotifications(true),
    { enabled: isWeb }
  );

  const markAllRead = async () => {
    const res = await fetch("/api/notifications/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      setUnread(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
    }
  };

  const filtered = notifications.filter((item) =>
    `${item.title} ${item.body}`.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="page-stack">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
        <PageHeading
          title={t("notificationsTitle", locale)}
          description={unread > 0 ? `${unread} unread notification(s)` : "Booking, inquiry, and payment updates."}
        />
        {unread > 0 && (
          <button type="button" className="btn btn-secondary" onClick={markAllRead}>
            <Check size={15} aria-hidden="true" /> Mark all as read
          </button>
        )}
      </div>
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
      {loading ? (
        <section className="card" style={{ padding: "24px", textAlign: "center" }}>
          <p className="muted">Loading notifications...</p>
        </section>
      ) : filtered.length === 0 ? (
        <section className="card empty-state">
          <p className="muted">{t("emptyNotifications", locale)}</p>
        </section>
      ) : (
        <div className="stacked-list">
          {filtered.map((item) => (
            <article className="card notification-card" key={item.id}>
              <Bell size={17} aria-hidden="true" />
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                  <h2>{item.title}</h2>
                  <span className="small-note">{new Date(item.createdAt).toLocaleString()}</span>
                </div>
                <p>{item.body}</p>
                <div style={{ display: "flex", gap: "8px", alignItems: "center", marginTop: "6px" }}>
                  {!item.readAt && <span className="tag">Unread</span>}
                  {item.href && (
                    <Link className="text-link" href={item.href}>
                      Open <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
