"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { FormState, ListState, type FormStatus } from "@/components/StatePatterns";
import { StatusBadge } from "@/components/StatusBadge";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { Vendor, VendorStatus, Venue } from "@/lib/mock-data";
import { useDemo } from "@/lib/store";
import { categoryLabel, Field, PageTitle, useLoading, venueTypeLabel } from "./shared";

export function AdminVenueList() {
  const { locale, venues } = useDemo();
  const [query, setQuery] = useState("");
  const loading = useLoading();
  const filtered = venues.filter((venue) =>
    `${venue.name} ${venue.area} ${venue.type}`.toLowerCase().includes(query.toLowerCase())
  );
  return (
    <div className="page-stack">
      <PageTitle title={t("venuesAdmin", locale)} description={t("venueManagementHelp", locale)} />
      <div className="admin-list-toolbar">
        <label className="sr-only" htmlFor="venue-admin-search">
          {t("searchRecords", locale)}
        </label>
        <input
          id="venue-admin-search"
          className="field"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("searchPlaceholder", locale)}
        />
        <Link className="btn btn-primary" href="/admin/venues/new">
          {t("newVenue", locale)}
        </Link>
      </div>
      <ListState locale={locale} items={filtered.length} loading={loading} noResults={!!query} emptyKey="emptyVenues">
        <div className="admin-record-list">
          {filtered.map((venue, index) => (
            <article className="card admin-record" key={`${venue.id}-${index}`}>
              <div>
                <p className="eyebrow">
                  {venueTypeLabel(venue.type, locale)} · {venue.area}
                </p>
                <h2>{venue.name}</h2>
                <p className="muted">
                  {formatNumber(venue.capacity, locale)} {t("guests", locale)} · {formatETB(venue.price, locale)}{" "}
                  {t("startingAt", locale)}
                </p>
                <p className="small-note">
                  {formatNumber(venue.packages.length, locale)} {t("packages", locale)} · {venue.amenities.join(" · ")}
                </p>
              </div>
              <div className="admin-record-actions">
                <Link className="btn btn-secondary" href={`/admin/venues/${venue.id}`}>
                  {t("editVenue", locale)}
                </Link>
                <Link className="btn btn-quiet" href={`/admin/venues/${venue.id}/packages`}>
                  {t("venuePackages", locale)}
                </Link>
              </div>
            </article>
          ))}
        </div>
      </ListState>
    </div>
  );
}

export function AdminVenueForm({ venueId }: { venueId?: string }) {
  const demo = useDemo();
  const { locale } = demo;
  const current = demo.venues.find((item) => item.id === venueId);
  const [name, setName] = useState(current?.name || "");
  const [type, setType] = useState(current?.type || "Wedding hall");
  const [area, setArea] = useState(current?.area || "Bole");
  const [capacity, setCapacity] = useState(String(current?.capacity || ""));
  const [price, setPrice] = useState(String(current?.price || ""));
  const [description, setDescription] = useState(current?.description || "");
  const [amenities, setAmenities] = useState(current?.amenities.join(", ") || "");
  const [mapLink, setMapLink] = useState(current?.mapLink || "");
  const [contact, setContact] = useState(current?.contact || "");
  const [policies, setPolicies] = useState(current?.policies || "");
  const [photos, setPhotos] = useState((current?.photos || []).join("\n"));
  const [videos, setVideos] = useState((current?.videos || []).join("\n"));
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = t("nameRequired", locale);
    if (!area.trim()) next.area = t("required", locale);
    if (Number(capacity) < 1 || !Number.isFinite(Number(capacity))) next.capacity = t("numberError", locale);
    if (price.trim() === "" || !Number.isFinite(Number(price)) || Number(price) < 0) next.price = t("numberError", locale);
    if (!description.trim()) next.description = t("messageRequired", locale);
    setErrors(next);
    if (Object.keys(next).length) {
      setStatus("error");
      setMessage(t("errorKeep", locale));
      return;
    }
    setStatus("loading");
    setMessage("");
    window.setTimeout(() => {
      const venue: Venue = {
        id: current?.id || `venue-${Date.now()}`,
        name: name.trim(),
        type,
        area: area.trim(),
        capacity: Number(capacity),
        price: Number(price),
        description: description.trim(),
        amenities: amenities.split(",").map((item) => item.trim()).filter(Boolean),
        packages: current?.packages || [
          { name: "Essential", price: Number(price), description: t("basicPackage", locale) },
          { name: "Gather", price: Number(price) * 1.4, description: t("standardPackage", locale) },
          { name: "Full celebration", price: Number(price) * 1.9, description: t("premiumPackage", locale) },
        ],
        rating: current?.rating || 4.5,
        imageLabel: current?.imageLabel || `${area} event space`,
        mapLink: mapLink.trim(),
        policies: policies.trim(),
        photos: photos.split("\n").map((item) => item.trim()).filter(Boolean),
        videos: videos.split("\n").map((item) => item.trim()).filter(Boolean),
        contact: contact.trim(),
      };
      demo.saveVenue(venue);
      setStatus("success");
      setMessage(t("actionSaved", locale));
    }, 240);
  }

  return (
    <div className="page-stack">
      <PageTitle title={t(current ? "editVenue" : "newVenue", locale)} description={t("venueManagementHelp", locale)} />
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card admin-form-grid" onSubmit={submit} noValidate>
          <Field label={t("venueName", locale)} id="venue-name" value={name} onChange={setName} error={errors.name} />
          <div>
            <label className="label" htmlFor="venue-type">
              {t("type", locale)}
            </label>
            <select id="venue-type" className="field" value={type} onChange={(event) => setType(event.target.value)}>
              {["Wedding hall", "Garden venue", "Conference space", "Hotel ballroom"].map((value) => (
                <option key={value} value={value}>
                  {venueTypeLabel(value, locale)}
                </option>
              ))}
            </select>
          </div>
          <Field label={t("area", locale)} id="venue-area" value={area} onChange={setArea} error={errors.area} />
          <Field label={t("capacity", locale)} id="venue-capacity" type="number" value={capacity} onChange={setCapacity} error={errors.capacity} min="1" />
          <Field label={t("startingPriceLabel", locale)} id="venue-price" type="number" value={price} onChange={setPrice} error={errors.price} min="0" />
          <div className="admin-form-full">
            <label className="label" htmlFor="venue-description">
              {t("descriptionLabel", locale)}
            </label>
            <textarea
              id="venue-description"
              className={`field textarea ${errors.description ? "field-error" : ""}`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              aria-invalid={!!errors.description}
            />
            {errors.description && <p className="field-error-text">{errors.description}</p>}
          </div>
          <div className="admin-form-full">
            <label className="label" htmlFor="venue-amenities">
              {t("adminAmenities", locale)}
            </label>
            <input id="venue-amenities" className="field" value={amenities} onChange={(event) => setAmenities(event.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="venue-map-link">
              {t("adminMapLink", locale)}
            </label>
            <input id="venue-map-link" className="field" value={mapLink} onChange={(event) => setMapLink(event.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="venue-contact">
              {t("adminContact", locale)}
            </label>
            <input id="venue-contact" className="field" value={contact} onChange={(event) => setContact(event.target.value)} />
          </div>
          <div className="admin-form-full">
            <label className="label" htmlFor="venue-policies">
              {t("adminPolicies", locale)}
            </label>
            <textarea id="venue-policies" className="field textarea" value={policies} onChange={(event) => setPolicies(event.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="venue-photos">
              {t("adminPhotos", locale)}
            </label>
            <textarea id="venue-photos" className="field textarea" value={photos} onChange={(event) => setPhotos(event.target.value)} />
            <p className="small-note">{t("galleryLinksHelp", locale)}</p>
          </div>
          <div>
            <label className="label" htmlFor="venue-videos">
              {t("adminVideos", locale)}
            </label>
            <textarea id="venue-videos" className="field textarea" value={videos} onChange={(event) => setVideos(event.target.value)} />
            <p className="small-note">{t("galleryLinksHelp", locale)}</p>
          </div>
          <div className="admin-form-full">
            <div className="inline-notice">{t("sampleGalleryNote", locale)}</div>
            <div className="form-actions">
              <Link href="/admin/calendar" className="btn btn-secondary">
                {t("manageAvailability", locale)}
              </Link>
              <Link href="/admin/venues" className="btn btn-secondary">
                {t("cancel", locale)}
              </Link>
              <button type="submit" className="btn btn-primary" disabled={status === "loading"}>
                {t("saveChanges", locale)}
              </button>
            </div>
            {status === "success" && (
              <div className="form-actions">
                {current && (
                  <Link className="btn btn-secondary" href={`/admin/venues/${current.id}/packages`}>
                    {t("venuePackages", locale)}
                  </Link>
                )}
                <Link className="text-link" href="/admin/venues">
                  {t("venuesAdmin", locale)}
                </Link>
              </div>
            )}
          </div>
        </form>
      </FormState>
    </div>
  );
}

export function AdminPackages({ venueId }: { venueId: string }) {
  const demo = useDemo();
  const { locale } = demo;
  const venue = demo.venues.find((item) => item.id === venueId);
  const [packages, setPackages] = useState(venue?.packages || []);
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  if (!venue) {
    return (
      <section className="card">
        <h1>{t("notFound", locale)}</h1>
        <Link href="/admin/venues">{t("venuesAdmin", locale)}</Link>
      </section>
    );
  }
  const currentVenue = venue;
  function save(event: React.FormEvent) {
    event.preventDefault();
    if (packages.some((item) => !item.name.trim() || item.price < 0)) {
      setStatus("error");
      setMessage(t("errorKeep", locale));
      return;
    }
    setStatus("loading");
    window.setTimeout(() => {
      demo.saveVenue({ ...currentVenue, packages });
      setStatus("success");
      setMessage(t("actionSaved", locale));
    }, 200);
  }
  return (
    <div className="page-stack">
      <PageTitle title={`${t("venuePackages", locale)} · ${venue.name}`} description={t("packageManagerHelp", locale)} />
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card" onSubmit={save}>
          {packages.map((item, index) => (
            <div className="package-edit-row" key={`${item.name}-${index}`}>
              <label className="label" htmlFor={`package-name-${index}`}>
                {t("packageName", locale)}
              </label>
              <input
                id={`package-name-${index}`}
                className="field"
                value={item.name}
                onChange={(event) =>
                  setPackages((rows) => rows.map((row, i) => (i === index ? { ...row, name: event.target.value } : row)))
                }
              />
              <label className="label" htmlFor={`package-price-${index}`}>
                {t("price", locale)}
              </label>
              <input
                id={`package-price-${index}`}
                type="number"
                min="0"
                className="field"
                value={item.price}
                onChange={(event) =>
                  setPackages((rows) =>
                    rows.map((row, i) => (i === index ? { ...row, price: Number(event.target.value) } : row))
                  )
                }
              />
              <label className="label" htmlFor={`package-desc-${index}`}>
                {t("description", locale)}
              </label>
              <input
                id={`package-desc-${index}`}
                className="field"
                value={item.description}
                onChange={(event) =>
                  setPackages((rows) =>
                    rows.map((row, i) => (i === index ? { ...row, description: event.target.value } : row))
                  )
                }
              />
            </div>
          ))}
          <div className="form-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setPackages((rows) => [...rows, { name: "", price: 0, description: "" }])}
            >
              {t("addPackage", locale)}
            </button>
            <button type="submit" className="btn btn-primary" disabled={status === "loading"}>
              {t("saveChanges", locale)}
            </button>
          </div>
        </form>
      </FormState>
    </div>
  );
}

export function AdminVendorList() {
  const { locale, vendors } = useDemo();
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const loading = useLoading();
  const filtered = vendors.filter(
    (vendor) =>
      (!filter || vendor.status === filter) &&
      `${vendor.name} ${vendor.area} ${vendor.category}`.toLowerCase().includes(query.toLowerCase())
  );
  return (
    <div className="page-stack">
      <PageTitle title={t("vendorsAdmin", locale)} description={t("vendorModerationHelp", locale)} />
      <div className="admin-list-toolbar">
        <input
          className="field"
          aria-label={t("searchRecords", locale)}
          placeholder={t("searchPlaceholder", locale)}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          className="field"
          aria-label={t("vendorStatus", locale)}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="">{t("allStatuses", locale)}</option>
          {["Pending", "Active", "Suspended"].map((value) => (
            <option key={value} value={value}>
              {t(value.toLowerCase(), locale)}
            </option>
          ))}
        </select>
      </div>
      <ListState locale={locale} items={filtered.length} loading={loading} noResults={!!query || !!filter} emptyKey="emptyVendors">
        <div className="admin-record-list">
          {filtered.map((vendor) => (
            <article className="card admin-record" key={vendor.id}>
              <div>
                <p className="eyebrow">
                  {categoryLabel(vendor.category, locale)} · {vendor.area}
                </p>
                <h2>{vendor.name}</h2>
                <p className="muted">{vendor.description}</p>
                <p>
                  {formatETB(vendor.startingPrice, locale)} · {vendor.services.join(" · ")}
                </p>
              </div>
              <div className="admin-record-actions">
                <StatusBadge status={vendor.status} locale={locale} />
                {vendor.applicationStatus && <StatusBadge status={vendor.applicationStatus} locale={locale} />}
                <Link className="btn btn-secondary" href={`/admin/vendors/${vendor.id}`}>
                  {t("reviewApplication", locale)}
                </Link>
              </div>
            </article>
          ))}
        </div>
      </ListState>
    </div>
  );
}

export function AdminVendorDetail({ vendorId }: { vendorId: string }) {
  const demo = useDemo();
  const { locale } = demo;
  const router = useRouter();
  const vendor = demo.vendors.find((item) => item.id === vendorId);
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  if (!vendor) {
    return (
      <section className="card">
        <h1>{t("notFound", locale)}</h1>
        <Link href="/admin/vendors">{t("vendorsAdmin", locale)}</Link>
      </section>
    );
  }
  const currentVendor = vendor;
  function update(
    nextStatus: VendorStatus,
    applicationStatus: Vendor["applicationStatus"] = currentVendor.applicationStatus
  ) {
    const updated = { ...currentVendor, status: nextStatus, applicationStatus };
    demo.saveVendor(updated);
    setStatus("success");
    setMessage(t("actionSaved", locale));
  }
  function remove() {
    setStatus("loading");
    setTimeout(() => {
      demo.removeVendor(currentVendor.id);
      router.push("/admin/vendors");
    }, 220);
  }
  return (
    <div className="page-stack">
      <div className="breadcrumbs">
        <Link href="/admin/vendors">{t("vendorsAdmin", locale)}</Link>
        <span>/</span>
        <span>{vendor.name}</span>
      </div>
      <PageTitle title={t("vendorDetails", locale)} description={t("vendorModerationHelp", locale)} />
      <FormState status={status} locale={locale} message={message}>
        <section className="card vendor-admin-detail">
          <div className="card-title-row">
            <div>
              <p className="eyebrow">
                {categoryLabel(vendor.category, locale)} · {vendor.area}
              </p>
              <h2>{vendor.name}</h2>
            </div>
            <div className="admin-status-group">
              <StatusBadge status={vendor.status} locale={locale} />
              {vendor.applicationStatus && <StatusBadge status={vendor.applicationStatus} locale={locale} />}
            </div>
          </div>
          <p>{vendor.description}</p>
          <p>
            {vendor.services.join(" · ")} · {formatETB(vendor.startingPrice, locale)}
          </p>
          <div className="inline-notice">
            <ShieldAlert size={15} aria-hidden="true" />
            {t("applicationReviewNotice", locale)}
          </div>
          <div className="form-actions">
            {vendor.status !== "Active" && (
              <button type="button" className="btn btn-primary" onClick={() => update("Active", "Approved")}>
                {t("approveApplication", locale)}
              </button>
            )}
            {vendor.applicationStatus !== "Needs changes" && (
              <button type="button" className="btn btn-secondary" onClick={() => update("Pending", "Needs changes")}>
                {t("requestChanges", locale)}
              </button>
            )}
            {vendor.applicationStatus !== "Rejected" && (
              <button type="button" className="btn btn-danger" onClick={() => update("Suspended", "Rejected")}>
                {t("rejectApplication", locale)}
              </button>
            )}
            {vendor.status === "Active" && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => update("Suspended", vendor.applicationStatus)}
              >
                {t("suspendVendor", locale)}
              </button>
            )}
            <button type="button" className="btn btn-danger" onClick={remove} disabled={status === "loading"}>
              {t("removeVendor", locale)}
            </button>
          </div>
          <VendorListingEditorLegacy vendor={vendor} />
        </section>
      </FormState>
    </div>
  );
}

function VendorListingEditorLegacy({ vendor }: { vendor: Vendor }) {
  const demo = useDemo();
  const { locale } = demo;
  const [name, setName] = useState(vendor.name);
  const [description, setDescription] = useState(vendor.description);
  const [price, setPrice] = useState(String(vendor.startingPrice));
  const [area, setArea] = useState(vendor.area);
  const [category, setCategory] = useState(vendor.category);
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  return (
    <div className="vendor-listing-editor">
      <h3>{t("listingEditor", locale)}</h3>
      <FormState status={status} locale={locale} message={message}>
        <form
          className="admin-form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim() || !Number(price) || !area.trim()) {
              setStatus("error");
              setMessage(t("errorKeep", locale));
              return;
            }
            setStatus("loading");
            window.setTimeout(() => {
              demo.saveVendor({
                ...vendor,
                name: name.trim(),
                description: description.trim(),
                startingPrice: Number(price),
                area: area.trim(),
                category,
              });
              setStatus("success");
              setMessage(t("actionSaved", locale));
            }, 220);
          }}
        >
          <Field label={t("businessName", locale)} id="vendor-business-name" value={name} onChange={setName} />
          <div>
            <label className="label" htmlFor="vendor-category">
              {t("category", locale)}
            </label>
            <select
              id="vendor-category"
              className="field"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              {demo.categories.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </div>
          <Field label={t("area", locale)} id="vendor-area" value={area} onChange={setArea} />
          <Field
            label={t("startingPriceLabel", locale)}
            id="vendor-start-price"
            type="number"
            value={price}
            onChange={setPrice}
            min="0"
          />
          <div className="admin-form-full">
            <label className="label" htmlFor="vendor-description">
              {t("descriptionLabel", locale)}
            </label>
            <textarea
              id="vendor-description"
              className="field textarea"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="admin-form-full">
            <button className="btn btn-secondary" type="submit" disabled={status === "loading"}>
              {t("saveChanges", locale)}
            </button>
          </div>
        </form>
      </FormState>
    </div>
  );
}

export function AdminCategories() {
  const demo = useDemo();
  const { locale } = demo;
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const filtered = demo.categories.filter((item) => item.toLowerCase().includes(query.toLowerCase()));
  const loading = useLoading();
  function save(event: React.FormEvent) {
    event.preventDefault();
    if (!value.trim()) {
      setStatus("error");
      setMessage(t("nameRequired", locale));
      return;
    }
    const next = editing
      ? demo.categories.map((item) => (item === editing ? value.trim() : item))
      : [...demo.categories, value.trim()];
    if (!editing && demo.categories.some((item) => item.toLowerCase() === value.trim().toLowerCase())) {
      setStatus("error");
      setMessage(t("duplicateCategory", locale));
      return;
    }
    setStatus("loading");
    setTimeout(() => {
      demo.saveCategories(next);
      setValue("");
      setEditing("");
      setStatus("success");
      setMessage(t("actionSaved", locale));
    }, 180);
  }
  return (
    <div className="page-stack">
      <PageTitle title={t("categories", locale)} description={t("categoryManagerHelp", locale)} />
      <FormState status={status} locale={locale} message={message}>
        <form className="card admin-inline-form" onSubmit={save}>
          <label className="label" htmlFor="category-name">
            {t("category", locale)}
          </label>
          <input
            id="category-name"
            className="field"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={status === "loading"}>
            {editing ? t("saveChanges", locale) : t("createCategory", locale)}
          </button>
          {editing && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setEditing("");
                setValue("");
              }}
            >
              {t("cancel", locale)}
            </button>
          )}
        </form>
      </FormState>
      <label className="label" htmlFor="category-search">
        {t("search", locale)}
      </label>
      <input
        id="category-search"
        className="field"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("searchPlaceholder", locale)}
      />
      <ListState locale={locale} items={filtered.length} loading={loading} noResults={!!query} emptyKey="noCategories">
        <div className="admin-record-list">
          {filtered.map((item) => (
            <article className="card admin-record" key={item}>
              <h2>{categoryLabel(item, locale)}</h2>
              <div className="admin-record-actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() => {
                    setEditing(item);
                    setValue(item);
                  }}
                >
                  {t("edit", locale)}
                </button>
                <button
                  className="btn btn-danger"
                  type="button"
                  onClick={() => demo.saveCategories(demo.categories.filter((category) => category !== item))}
                >
                  {t("remove", locale)}
                </button>
              </div>
            </article>
          ))}
        </div>
      </ListState>
    </div>
  );
}
