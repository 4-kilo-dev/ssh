"use client";

import React, { useEffect, useState } from "react";
import { ExternalLink, Eye, ImagePlus, Save, Sparkles, Trash2, Upload } from "lucide-react";
import { Link } from "@/lib/nav";
import { useDemo } from "@/lib/store";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  categoryLabel,
  fetchOwnedVendor,
  Heading,
  splitLines,
  VendorListingSubnav,
  type OwnedVendor,
} from "./shared";

export function VendorListingEditor() {
  const { locale, categories } = useDemo();
  const [loading, setLoading] = useState(true);
  const [vendor, setVendor] = useState<OwnedVendor | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState(categories[0] || "Photography");
  const [description, setDescription] = useState("");
  const [services, setServices] = useState("");
  const [price, setPrice] = useState("");
  const [area, setArea] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [videos, setVideos] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    fetchOwnedVendor()
      .then((found) => {
        if (cancelled) return;
        if (found) {
          setVendor(found);
          setName(found.name);
          setCategory(found.category);
          setDescription(found.description || "");
          setServices(Array.isArray(found.services) ? found.services.join(", ") : "");
          const parsed =
            found.startingPriceEtb ??
            (Number.parseInt(found.priceRange?.replace(/[^0-9]/g, "") || "0", 10) || 0);
          setPrice(parsed > 0 ? String(parsed) : "");
          setArea(found.area || "");
          setPhone(found.phone || "");
          setEmail(found.email || "");
          setPhotos(Array.isArray(found.media) ? found.media : []);
          setVideos(Array.isArray(found.videos) ? found.videos.join("\n") : "");
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return <LoadingSkeleton label="Loading vendor profile…" rows={5} compact />;
  }

  if (!vendor) {
    return (
      <section className="adm-panel vnd-empty">
        <Heading title="No vendor profile yet" description="Submit your business listing to get started." />
        <Link className="btn btn-primary" href="/vendor/apply">
          {t("vendorApplyTitle", locale)}
        </Link>
      </section>
    );
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!vendor) return;
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = t("enterName", locale);
    if (!category) next.category = t("categoryRequired", locale);
    if (!description.trim()) next.description = t("messageRequired", locale);
    if (!services.trim()) next.services = t("messageRequired", locale);
    if (!price || !Number.isFinite(Number(price)) || Number(price) <= 0)
      next.price = t("amountError", locale);
    if (!area.trim()) next.area = t("fieldRequired", locale);
    setErrors(next);
    if (Object.keys(next).length) {
      setStatus("error");
      setMessage(t("nextStepHint", locale));
      return;
    }

    setStatus("loading");
    setMessage("");
    try {
      const res = await fetch(`/api/vendors/${encodeURIComponent(vendor.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          category,
          description: description.trim(),
          services: services
            .split(",")
            .map((value) => value.trim())
            .filter(Boolean),
          startingPriceEtb: Math.round(Number(price)),
          area: area.trim(),
          phone: phone.trim() || null,
          email: email.trim() || null,
          media: photos,
          videos: splitLines(videos),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to save vendor listing");
      setVendor(data.vendor);
      setStatus("success");
      setMessage("Vendor profile updated.");
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Unable to save vendor listing");
    }
  }

  async function uploadPhoto(file: File) {
    if (!vendor) return;
    setUploadingPhoto(true);
    setMessage("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/vendors/${encodeURIComponent(vendor.id)}/media`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to upload photo");
      setPhotos(Array.isArray(data.media) ? data.media : photos);
      setVendor((current) => (current ? { ...current, media: data.media } : current));
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Unable to upload photo");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function removePhoto(photoUrl: string) {
    if (!vendor) return;
    try {
      const res = await fetch(
        `/api/vendors/${encodeURIComponent(vendor.id)}/media?url=${encodeURIComponent(photoUrl)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to remove photo");
      setPhotos(
        Array.isArray(data.media) ? data.media : photos.filter((photo) => photo !== photoUrl)
      );
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Unable to remove photo");
    }
  }

  const categoryOptions = Array.from(new Set([...categories, category].filter(Boolean)));

  return (
    <div className="adm-bento vnd-stack vendor-content-page vendor-listing-editor-page">
      <Heading
        title="My Listing"
        description="Update the details, pricing, and portfolio customers see in the public directory."
        actions={
          <Link className="adm-action-btn" href={`/vendors/${vendor.id}`}>
            <ExternalLink size={14} aria-hidden="true" />
            View Public Page
          </Link>
        }
      />

      <VendorListingSubnav active="profile" applicationStatus={vendor.applicationStatus} />

      <FormState status={status} locale={locale} message={message}>
        <form className="vnd-stack" onSubmit={submit} noValidate>
          <section className="adm-panel vnd-stack">
            <div className="adm-panel-head">
              <div>
                <h2 className="adm-panel-title">Business Details &amp; Pricing</h2>
                <p className="adm-panel-sub">Shown at the top of your listing and search cards</p>
              </div>
            </div>
            <div className="vnd-form-grid">
              <div>
                <label className="label" htmlFor="vendor-edit-name">
                  {t("vendorBusinessName", locale)} *
                </label>
                <input
                  id="vendor-edit-name"
                  className={`field ${errors.name ? "field-error" : ""}`}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  aria-invalid={!!errors.name}
                />
                {errors.name && <p className="field-error-text">{errors.name}</p>}
              </div>

              <div>
                <label className="label" htmlFor="vendor-edit-category">
                  {t("category", locale)} *
                </label>
                <select
                  id="vendor-edit-category"
                  className="field"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {categoryOptions.map((value) => (
                    <option value={value} key={value}>
                      {categoryLabel(value, locale)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="label" htmlFor="vendor-edit-price">
                  {t("vendorStartingPrice", locale)} *
                </label>
                <input
                  id="vendor-edit-price"
                  className={`field ${errors.price ? "field-error" : ""}`}
                  type="number"
                  min="1"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
                {errors.price && <p className="field-error-text">{errors.price}</p>}
              </div>

              <div>
                <label className="label" htmlFor="vendor-edit-area">
                  {t("vendorServiceArea", locale)} *
                </label>
                <input
                  id="vendor-edit-area"
                  className={`field ${errors.area ? "field-error" : ""}`}
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                />
                {errors.area && <p className="field-error-text">{errors.area}</p>}
              </div>
            </div>
          </section>

          <section className="adm-panel vnd-stack">
            <div className="adm-panel-head">
              <div>
                <h2 className="adm-panel-title">Services &amp; Description</h2>
                <p className="adm-panel-sub">Help event hosts understand what is included</p>
              </div>
            </div>
            <div className="vnd-form-grid">
              <div className="vnd-form-full">
                <label className="label" htmlFor="vendor-edit-services">
                  {t("vendorServicesLabel", locale)} *
                </label>
                <input
                  id="vendor-edit-services"
                  className={`field ${errors.services ? "field-error" : ""}`}
                  value={services}
                  onChange={(e) => setServices(e.target.value)}
                  placeholder="Separate services with commas"
                />
                {errors.services && <p className="field-error-text">{errors.services}</p>}
              </div>

              <div className="vnd-form-full">
                <label className="label" htmlFor="vendor-edit-description">
                  {t("vendorDescriptionLabel", locale)} *
                </label>
                <textarea
                  id="vendor-edit-description"
                  className={`field textarea ${errors.description ? "field-error" : ""}`}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
                {errors.description && <p className="field-error-text">{errors.description}</p>}
              </div>
            </div>
          </section>

          <section className="adm-panel vnd-stack">
            <div className="adm-panel-head">
              <div>
                <h2 className="adm-panel-title">Contact Info</h2>
                <p className="adm-panel-sub">Direct business phone and email</p>
              </div>
            </div>
            <div className="vnd-form-grid">
              <div>
                <label className="label" htmlFor="vendor-edit-phone">
                  {t("phoneNumber", locale)}
                </label>
                <input
                  id="vendor-edit-phone"
                  className="field"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <div>
                <label className="label" htmlFor="vendor-edit-email">
                  {t("emailLabel", locale)}
                </label>
                <input
                  id="vendor-edit-email"
                  className="field"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>
          </section>

          <section className="adm-panel vnd-stack">
            <div className="adm-panel-head">
              <div>
                <h2 className="adm-panel-title">Portfolio Photos &amp; Videos</h2>
                <p className="adm-panel-sub">Showcase your best recent events</p>
              </div>
              <label className="btn btn-secondary vnd-upload-label">
                <Upload size={14} aria-hidden="true" />
                {uploadingPhoto ? "Uploading…" : "Upload photo"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  hidden
                  disabled={uploadingPhoto}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void uploadPhoto(file);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
            </div>

            {photos.length > 0 ? (
              <div className="vnd-photo-grid">
                {photos.map((photo, index) => (
                  <div key={`${photo}-${index}`} className="vnd-photo-tile">
                    <img src={photo} alt={`Uploaded vendor photo ${index + 1}`} />
                    <button
                      type="button"
                      className="vnd-photo-remove"
                      aria-label={`Remove photo ${index + 1}`}
                      onClick={() => void removePhoto(photo)}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="vnd-photo-empty">
                <ImagePlus size={20} aria-hidden="true" />
                <span>No photos uploaded yet.</span>
              </div>
            )}

            <div>
              <label className="label" htmlFor="vendor-edit-videos">
                YouTube video links
              </label>
              <textarea
                id="vendor-edit-videos"
                className="field textarea"
                value={videos}
                onChange={(e) => setVideos(e.target.value)}
                placeholder="Enter your YouTube video link (one per line)"
              />
            </div>
          </section>

          <div className="vnd-header-actions">
            <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
              <Save size={15} aria-hidden="true" />
              {status === "loading" ? t("saving", locale) : t("saveChanges", locale)}
            </button>
            <Link className="btn btn-secondary" href="/vendor/listing-preview">
              <Eye size={15} aria-hidden="true" />
              {t("vendorPreviewTitle", locale)}
            </Link>
          </div>
        </form>
      </FormState>

      <section className="adm-panel vnd-header-row" style={{ alignItems: "center" }}>
        <div>
          <strong style={{ fontSize: "14px", display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <Sparkles size={14} style={{ color: "var(--adm-accent)" }} aria-hidden="true" />
            Chat FAQ Auto-Replies
          </strong>
          <p className="vnd-muted" style={{ margin: "4px 0 0" }}>
            Pre-write answers to common customer questions so your chat replies automatically.
          </p>
        </div>
        <Link className="btn btn-secondary" href="/vendor/inquiries#faq-auto-replies">
          Manage FAQ Auto-Replies
        </Link>
      </section>
    </div>
  );
}

export function VendorListingPreview() {
  const { locale } = useDemo();
  const [loading, setLoading] = useState(true);
  const [vendor, setVendor] = useState<OwnedVendor | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchOwnedVendor()
      .then((found) => {
        if (!cancelled) {
          setVendor(found);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return <LoadingSkeleton label="Loading listing…" rows={5} compact />;
  }

  if (!vendor) {
    return (
      <section className="adm-panel vnd-empty">
        <Heading title="No vendor profile yet" />
        <Link className="btn btn-primary" href="/vendor/apply">
          {t("vendorApplyTitle", locale)}
        </Link>
      </section>
    );
  }

  const priceDisplay =
    vendor.startingPriceEtb && vendor.startingPriceEtb > 0
      ? formatETB(vendor.startingPriceEtb, locale)
      : vendor.priceRange || "Price on request";

  return (
    <div className="adm-bento vnd-stack vendor-content-page vendor-listing-preview-page">
      <Heading
        title={t("vendorPreviewTitle", locale)}
        description="See how customers experience your profile before publishing changes."
        actions={
          <Link className="adm-action-btn" href={`/vendors/${vendor.id}`}>
            <ExternalLink size={14} aria-hidden="true" />
            Open Public Page
          </Link>
        }
      />

      <VendorListingSubnav active="preview" applicationStatus={vendor.applicationStatus} />

      <div className="vnd-preview-banner">
        <span>Preview mode — showing your saved listing details.</span>
        <Link className="vnd-inline-link" href="/vendor/profile">
          Edit listing
        </Link>
      </div>

      <article className="adm-panel vnd-stack">
        <div className="vnd-preview-hero">
          <div style={{ display: "grid", gap: "6px", maxWidth: "640px" }}>
            <span className="adm-pill adm-pill-accent" style={{ width: "fit-content" }}>
              {categoryLabel(vendor.category, locale)} · {vendor.area || "Addis Ababa"}
            </span>
            <h2 style={{ margin: 0, fontSize: "24px" }}>{vendor.name}</h2>
            <p className="vnd-muted" style={{ margin: 0, fontSize: "14px", lineHeight: 1.55 }}>
              {vendor.description}
            </p>
          </div>
          <div className="vnd-preview-price">
            <span>{t("startingAt", locale)}</span>
            <strong className="adm-mono">{priceDisplay}</strong>
          </div>
        </div>

        <div className="tag-list">
          {(vendor.services?.length ? vendor.services : [vendor.category]).map((service) => (
            <span className="adm-pill adm-pill-neutral" key={service}>
              {service}
            </span>
          ))}
        </div>

        {(vendor.phone || vendor.email) && (
          <p className="vnd-muted" style={{ margin: 0 }}>
            {[vendor.phone, vendor.email].filter(Boolean).join(" · ")}
          </p>
        )}

        {vendor.media?.length ? (
          <div className="vnd-preview-gallery">
            {vendor.media.map((image, index) => (
              <img
                src={image}
                alt={`${vendor.name} image ${formatNumber(index + 1, locale)}`}
                key={`${image}-${index}`}
              />
            ))}
          </div>
        ) : null}

        {vendor.videos?.length ? (
          <ul style={{ margin: 0, paddingLeft: "18px" }}>
            {vendor.videos.map((video, index) => (
              <li key={`${video}-${index}`}>
                <a className="vnd-inline-link" href={video} target="_blank" rel="noreferrer">
                  {t("videoLink", locale)} {formatNumber(index + 1, locale)}
                </a>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="vnd-header-actions">
          <Link className="btn btn-primary" href="/vendor/profile">
            {t("vendorListingEditorTitle", locale)}
          </Link>
          <Link className="btn btn-secondary" href="/vendor">
            {t("vendorProfileBack", locale)}
          </Link>
        </div>
      </article>
    </div>
  );
}
