"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Eye, ImagePlus, Save, Trash2, Upload } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { categoryLabel, Heading, splitLines } from "./shared";

interface OwnedVendor {
  id: string;
  name: string;
  category: string;
  description: string | null;
  priceRange: string | null;
  startingPriceEtb: number | null;
  phone: string | null;
  email: string | null;
  area: string | null;
  services: string[];
  media: string[];
  videos: string[];
  status: string;
  applicationStatus: string;
}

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
    fetch("/api/vendors?mine=true")
      .then((res) => (res.ok ? res.json() : { vendors: [] }))
      .then((data) => {
        if (cancelled) return;
        const found: OwnedVendor | null = Array.isArray(data.vendors) ? data.vendors[0] ?? null : null;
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
    return <LoadingSkeleton label="Loading vendor profile…" rows={5} />;
  }

  if (!vendor) {
    return (
      <section className="card">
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
      const res = await fetch(`/api/vendors/${encodeURIComponent(vendor.id)}/media`, { method: "POST", body: formData });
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
      const res = await fetch(`/api/vendors/${encodeURIComponent(vendor.id)}/media?url=${encodeURIComponent(photoUrl)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to remove photo");
      setPhotos(Array.isArray(data.media) ? data.media : photos.filter((photo) => photo !== photoUrl));
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Unable to remove photo");
    }
  }

  const categoryOptions = Array.from(new Set([...categories, category].filter(Boolean)));

  return (
    <div className="page-stack vendor-content-page vendor-listing-editor-page narrow-form">
      <Heading
        title={t("vendorListingEditorTitle", locale)}
        description="Update the details customers see on your public vendor listing."
      />
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card" onSubmit={submit} noValidate>
          <div className="form-grid-2col">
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

            <div className="form-grid-full">
              <label className="label" htmlFor="vendor-edit-services">
                {t("vendorServicesLabel", locale)} *
              </label>
              <input
                id="vendor-edit-services"
                className={`field ${errors.services ? "field-error" : ""}`}
                value={services}
                onChange={(e) => setServices(e.target.value)}
              />
              {errors.services && <p className="field-error-text">{errors.services}</p>}
            </div>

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

            <div className="form-grid-full">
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

            <div>
              <label className="label">Photos</label>
              <div style={{ display: "grid", gap: "10px" }}>
                <label className="btn btn-secondary" style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "7px" }}>
                  <Upload size={15} />
                  {uploadingPhoto ? "Uploading…" : "Upload photo"}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden disabled={uploadingPhoto} onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void uploadPhoto(file);
                    e.currentTarget.value = "";
                  }} />
                </label>
                {photos.length > 0 ? (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))", gap: "8px" }}>
                    {photos.map((photo, index) => (
                      <div key={`${photo}-${index}`} style={{ position: "relative", border: "1px solid var(--line)", borderRadius: "8px", overflow: "hidden", background: "var(--surface)" }}>
                        <img src={photo} alt={`Uploaded vendor photo ${index + 1}`} style={{ display: "block", width: "100%", aspectRatio: "1", objectFit: "cover" }} />
                        <button type="button" aria-label={`Remove photo ${index + 1}`} onClick={() => void removePhoto(photo)} style={{ position: "absolute", top: "5px", right: "5px", border: 0, borderRadius: "50%", width: "26px", height: "26px", display: "grid", placeItems: "center", background: "rgba(0,0,0,.7)", color: "white", cursor: "pointer" }}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ padding: "16px", border: "1px dashed var(--line)", borderRadius: "8px", color: "var(--muted)", textAlign: "center", fontSize: "12px" }}>
                    <ImagePlus size={18} style={{ display: "block", margin: "0 auto 5px" }} />
                    No photos uploaded yet.
                  </div>
                )}
              </div>
            </div>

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
          </div>

          <div className="form-actions">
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

      <section
        className="card"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <strong style={{ fontSize: "15px", display: "block" }}>Chat FAQ Auto-Replies</strong>
          <span className="muted" style={{ fontSize: "13px" }}>
            Pre-write answers to common customer questions so your chat replies automatically.
          </span>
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
    fetch("/api/vendors?mine=true")
      .then((res) => (res.ok ? res.json() : { vendors: [] }))
      .then((data) => {
        if (!cancelled) {
          setVendor(Array.isArray(data.vendors) ? data.vendors[0] ?? null : null);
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
    return <LoadingSkeleton label="Loading listing…" rows={6} />;
  }

  if (!vendor) {
    return (
      <section className="card">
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
    <div className="page-stack vendor-content-page vendor-listing-preview-page">
      <Heading
        title={t("vendorPreviewTitle", locale)}
        description="This is how your published listing appears to customers."
      />
      <article className="card vendor-preview-card">
        <div className="vendor-preview-intro">
          <div>
            <p className="eyebrow">
              {categoryLabel(vendor.category, locale)} · {vendor.area || "Addis Ababa"}
            </p>
            <h2>{vendor.name}</h2>
            <p>{vendor.description}</p>
          </div>
          <div className="vendor-preview-price">
            <span>{t("startingAt", locale)}</span>
            <strong>{priceDisplay}</strong>
          </div>
        </div>
        <div className="tag-list">
          {(vendor.services?.length ? vendor.services : [vendor.category]).map((service) => (
            <span className="tag" key={service}>
              {service}
            </span>
          ))}
        </div>
        {(vendor.phone || vendor.email) && (
          <p className="vendor-preview-contact">{[vendor.phone, vendor.email].filter(Boolean).join(" · ")}</p>
        )}
        {vendor.media?.length ? (
          <div className="vendor-gallery vendor-preview-gallery">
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
          <ul>
            {vendor.videos.map((video, index) => (
              <li key={`${video}-${index}`}>
                <a href={video} target="_blank" rel="noreferrer">
                  {t("videoLink", locale)} {formatNumber(index + 1, locale)}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="form-actions vendor-preview-actions">
          <Link className="btn btn-secondary" href="/vendor/profile">
            {t("vendorListingEditorTitle", locale)}
          </Link>
          <Link className="btn btn-primary" href="/vendor">
            {t("vendorProfileBack", locale)}
          </Link>
        </div>
      </article>
    </div>
  );
}
