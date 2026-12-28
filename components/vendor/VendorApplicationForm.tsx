"use client";

import React, { useEffect, useState } from "react";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { Link, useRouter } from "@/lib/nav";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { categoryLabel, Heading, splitLines } from "./shared";

export function VendorApplicationForm() {
  const { locale, categories } = useDemo();
  const { status: sessionStatus, account, refresh: refreshSession } = useSession();
  const router = useRouter();
  const [name, setName] = useState("");
  const [category, setCategory] = useState(categories[0] || "Photography");
  const [description, setDescription] = useState("");
  const [services, setServices] = useState("");
  const [price, setPrice] = useState("");
  const [area, setArea] = useState("");
  const [contact, setContact] = useState("");
  const [phone, setPhone] = useState(account?.phone || "");
  const [photos, setPhotos] = useState("");
  const [videos, setVideos] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (account?.phone && !phone) {
      setPhone(account.phone);
    }
  }, [account?.phone, phone]);

  if (sessionStatus === "checking") {
    return <LoadingSkeleton label="Loading account session…" rows={3} compact />;
  }

  if (sessionStatus === "unauthenticated" || !account) {
    return (
      <div className="vnd-stack narrow-form">
        <Heading
          title={t("vendorApplyTitle", locale)}
          description="Sign in or create an account to submit your vendor listing for review."
        />
        <section className="adm-panel vnd-empty">
          <LockKeyhole size={26} aria-hidden="true" />
          <h2>Account required</h2>
          <p>
            Sign in with your phone number and password (or create a new account) before submitting
            your business details.
          </p>
          <Link className="btn btn-primary" href="/login?redirect=/vendor/apply">
            Sign in or Create Account <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>
      </div>
    );
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = t("enterName", locale);
    if (!category) next.category = t("categoryRequired", locale);
    if (!description.trim()) next.description = t("messageRequired", locale);
    if (!services.trim()) next.services = t("messageRequired", locale);
    if (!price || !Number.isFinite(Number(price)) || Number(price) <= 0)
      next.price = t("amountError", locale);
    if (!area.trim()) next.area = t("fieldRequired", locale);
    if (!/^(?:09\d{8}|\+2519\d{8})$/.test(phone.replace(/\s/g, "")))
      next.phone = t("customerPhoneError", locale);
    setErrors(next);
    if (Object.keys(next).length) {
      setStatus("error");
      setMessage(t("nextStepHint", locale));
      return;
    }

    setStatus("loading");
    setMessage("");
    try {
      const res = await fetch("/api/vendors/apply", {
        method: "POST",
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
          phone: phone.trim(),
          email: contact.trim() || undefined,
          media: splitLines(photos),
          videos: splitLines(videos),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          res.status >= 500
            ? "Unable to submit your application right now. Please try again."
            : data.error || "Unable to submit vendor application"
        );
      }

      await refreshSession();
      setStatus("success");
      setMessage("Your vendor application has been submitted for review.");
      router.push("/vendor/application");
    } catch (err) {
      setStatus("error");
      setMessage(
        err instanceof TypeError
          ? "Unable to connect. Check your internet connection and try again."
          : err instanceof Error
            ? err.message
            : "Unable to submit application"
      );
    }
  }

  return (
    <div className="adm-bento vnd-stack narrow-form">
      <Heading
        title={t("vendorApplyTitle", locale)}
        description="Submit your business details to apply for a vendor listing on Addis Gathering."
      />
      <FormState status={status} locale={locale} message={message}>
        <form className="adm-panel vnd-stack" onSubmit={submit} noValidate>
          <div className="vnd-form-grid">
            <div>
              <label className="label" htmlFor="apply-business">
                {t("vendorBusinessName", locale)} *
              </label>
              <input
                id="apply-business"
                className={`field ${errors.name ? "field-error" : ""}`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={!!errors.name}
              />
              {errors.name && <p className="field-error-text">{errors.name}</p>}
            </div>

            <div>
              <label className="label" htmlFor="apply-category">
                {t("category", locale)} *
              </label>
              <select
                id="apply-category"
                className={`field ${errors.category ? "field-error" : ""}`}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {categories.map((value) => (
                  <option value={value} key={value}>
                    {categoryLabel(value, locale)}
                  </option>
                ))}
              </select>
              {errors.category && <p className="field-error-text">{errors.category}</p>}
            </div>

            <div>
              <label className="label" htmlFor="apply-price">
                {t("vendorStartingPrice", locale)} *
              </label>
              <input
                id="apply-price"
                className={`field ${errors.price ? "field-error" : ""}`}
                type="number"
                min="1"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                aria-invalid={!!errors.price}
              />
              {errors.price && <p className="field-error-text">{errors.price}</p>}
            </div>

            <div>
              <label className="label" htmlFor="apply-area">
                {t("vendorServiceArea", locale)} *
              </label>
              <input
                id="apply-area"
                className={`field ${errors.area ? "field-error" : ""}`}
                value={area}
                onChange={(e) => setArea(e.target.value)}
                aria-invalid={!!errors.area}
              />
              {errors.area && <p className="field-error-text">{errors.area}</p>}
            </div>

            <div>
              <label className="label" htmlFor="apply-phone">
                {t("phoneNumber", locale)} *
              </label>
              <input
                id="apply-phone"
                className={`field ${errors.phone ? "field-error" : ""}`}
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                aria-invalid={!!errors.phone}
              />
              {errors.phone && <p className="field-error-text">{errors.phone}</p>}
            </div>

            <div>
              <label className="label" htmlFor="apply-contact">
                {t("emailLabel", locale)}
              </label>
              <input
                id="apply-contact"
                className="field"
                type="email"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
              />
            </div>

            <div className="vnd-form-full">
              <label className="label" htmlFor="apply-services">
                {t("vendorServicesLabel", locale)} *
              </label>
              <input
                id="apply-services"
                className={`field ${errors.services ? "field-error" : ""}`}
                value={services}
                onChange={(e) => setServices(e.target.value)}
                aria-invalid={!!errors.services}
              />
              {errors.services && <p className="field-error-text">{errors.services}</p>}
            </div>

            <div className="vnd-form-full">
              <label className="label" htmlFor="apply-description">
                {t("vendorDescriptionLabel", locale)} *
              </label>
              <textarea
                id="apply-description"
                className={`field textarea ${errors.description ? "field-error" : ""}`}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                aria-invalid={!!errors.description}
              />
              {errors.description && <p className="field-error-text">{errors.description}</p>}
            </div>

            <div>
              <label className="label" htmlFor="apply-photos">
                {t("vendorPhotoLinks", locale)}
              </label>
              <textarea
                id="apply-photos"
                className="field textarea"
                value={photos}
                onChange={(e) => setPhotos(e.target.value)}
              />
            </div>

            <div>
              <label className="label" htmlFor="apply-videos">
                {t("vendorVideoLinks", locale)}
              </label>
              <textarea
                id="apply-videos"
                className="field textarea"
                value={videos}
                onChange={(e) => setVideos(e.target.value)}
              />
            </div>
          </div>

          <div className="vnd-header-actions">
            <Link className="btn btn-secondary" href="/vendors">
              {t("cancel", locale)}
            </Link>
            <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
              {status === "loading" ? t("saving", locale) : "Submit application"}{" "}
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        </form>
      </FormState>
    </div>
  );
}
