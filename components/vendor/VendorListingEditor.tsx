"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Eye, Save } from "lucide-react";
import { useDemo } from "@/lib/store";
import { formatETB, formatNumber } from "@/lib/format";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { categoryLabel, getPreviewVendor, Heading, splitLines } from "./shared";

export function VendorListingEditor() {
  const demo = useDemo();
  const { locale } = demo;
  const source = getPreviewVendor(demo);
  const [name, setName] = useState(source?.name || "");
  const [category, setCategory] = useState(source?.category || demo.categories[0] || "Photography");
  const [description, setDescription] = useState(source?.description || "");
  const [services, setServices] = useState(source?.services.join(", ") || "");
  const [price, setPrice] = useState(source ? String(source.startingPrice) : "");
  const [area, setArea] = useState(source?.area || "");
  const [contact, setContact] = useState(source?.contact || "");
  const [photos, setPhotos] = useState(source?.media?.join("\n") || "");
  const [videos, setVideos] = useState(source?.videos?.join("\n") || "");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!source) return;
    setName(source.name);
    setCategory(source.category);
    setDescription(source.description);
    setServices(source.services.join(", "));
    setPrice(String(source.startingPrice));
    setArea(source.area);
    setContact(source.contact || "");
    setPhotos(source.media?.join("\n") || "");
    setVideos(source.videos?.join("\n") || "");
  }, [source]);

  if (!source) {
    return (
      <section className="card">
        <Heading title={t("vendorNotFound", locale)} />
      </section>
    );
  }
  const current = source;

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
    window.setTimeout(() => {
      const applicationStatus =
        current.applicationStatus === "Needs changes" ? "Pending" : current.applicationStatus;
      demo.saveVendor({
        ...current,
        name: name.trim(),
        category,
        description: description.trim(),
        services: services.split(",").map((value) => value.trim()).filter(Boolean),
        startingPrice: Number(price),
        area: area.trim(),
        contact: contact.trim() || undefined,
        media: splitLines(photos),
        videos: splitLines(videos),
        applicationStatus,
        status: current.status,
      });
      setStatus("success");
      setMessage(t("vendorSaved", locale));
    }, 250);
  }

  return (
    <div className="page-stack narrow-form">
      <Heading title={t("vendorListingEditorTitle", locale)} description={t("vendorListingEditorHelp", locale)} />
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
                {demo.categories.map((value) => (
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

            <div>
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
              <label className="label" htmlFor="vendor-edit-contact">
                {t("vendorContactLabel", locale)}
              </label>
              <input
                id="vendor-edit-contact"
                className="field"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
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
              <label className="label" htmlFor="vendor-edit-photos">
                {t("vendorPhotoLinks", locale)}
              </label>
              <textarea
                id="vendor-edit-photos"
                className="field textarea"
                value={photos}
                onChange={(e) => setPhotos(e.target.value)}
              />
            </div>

            <div>
              <label className="label" htmlFor="vendor-edit-videos">
                {t("vendorVideoLinks", locale)}
              </label>
              <textarea
                id="vendor-edit-videos"
                className="field textarea"
                value={videos}
                onChange={(e) => setVideos(e.target.value)}
              />
            </div>
          </div>

          <div className="form-actions">
            <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
              <Save size={15} aria-hidden="true" />
              {t("saveChanges", locale)}
            </button>
            <Link className="btn btn-secondary" href="/vendor/listing-preview">
              <Eye size={15} aria-hidden="true" />
              {t("vendorPreviewTitle", locale)}
            </Link>
          </div>
        </form>
      </FormState>
    </div>
  );
}

export function VendorListingPreview() {
  const demo = useDemo();
  const { locale } = demo;
  const vendor = getPreviewVendor(demo);
  if (!vendor) {
    return (
      <section className="card">
        <Heading title={t("vendorNotFound", locale)} />
      </section>
    );
  }
  return (
    <div className="page-stack">
      <Heading title={t("vendorPreviewTitle", locale)} description={t("sampleStaticContent", locale)} />
      <article className="card vendor-preview-card">
        <p className="eyebrow">
          {categoryLabel(vendor.category, locale)} · {vendor.area}
        </p>
        <h2>{vendor.name}</h2>
        <p>{vendor.description}</p>
        <div className="tag-list">
          {vendor.services.map((service) => (
            <span className="tag" key={service}>
              {service}
            </span>
          ))}
        </div>
        <p>
          {t("startingAt", locale)} <strong>{formatETB(vendor.startingPrice, locale)}</strong>
        </p>
        <p>
          {demo.contactVendorAfterAcceptance
            ? t("contactHiddenVendor", locale)
            : vendor.contact || t("contactDemoValue", locale)}
        </p>
        {vendor.media?.length ? (
          <div className="vendor-gallery">
            {vendor.media.map((image, index) => (
              <img
                src={image}
                alt={`${vendor.name} sample ${formatNumber(index + 1, locale)}`}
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
        <div className="form-actions">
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
