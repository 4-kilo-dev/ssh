"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Bell, Check, LockKeyhole } from "lucide-react";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { t } from "@/lib/i18n";
import { FormState, ListState, type FormStatus } from "@/components/StatePatterns";
import { AccountPasswordCard } from "@/components/AccountPasswordCard";
import { StatusBadge } from "@/components/StatusBadge";
import { categoryLabel, Heading, splitLines } from "./shared";

interface OwnedVendor {
  id: string;
  name: string;
  category: string;
  area: string | null;
  status: "pending" | "active" | "suspended";
  applicationStatus: "pending" | "needs_changes" | "approved" | "rejected";
  reviewNote: string | null;
}

interface NotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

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
    return (
      <section className="card" style={{ padding: "32px", textAlign: "center" }}>
        <p className="muted">Loading account session...</p>
      </section>
    );
  }

  if (sessionStatus === "unauthenticated" || !account) {
    return (
      <div className="page-stack narrow-form">
        <Heading
          title={t("vendorApplyTitle", locale)}
          description="Sign in or create an account to submit your vendor listing for review."
        />
        <section className="card access-denied">
          <LockKeyhole size={27} aria-hidden="true" />
          <h2>Account required</h2>
          <p className="muted">
            Sign in with your phone number and password (or create a new account) before submitting your business details.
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
    <div className="page-stack narrow-form">
      <Heading
        title={t("vendorApplyTitle", locale)}
        description="Submit your business details to apply for a vendor listing on Addis Gathering."
      />
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card" onSubmit={submit} noValidate>
          <div className="form-grid-2col">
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

            <div className="form-grid-full">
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

            <div className="form-grid-full">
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

          <div className="form-actions">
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

export function VendorApplicationStatus() {
  const { locale } = useDemo();
  const [loading, setLoading] = useState(true);
  const [vendor, setVendor] = useState<OwnedVendor | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/vendors?mine=true")
      .then((res) => (res.ok ? res.json() : { vendors: [] }))
      .then((data) => {
        if (!cancelled) {
          const list = Array.isArray(data.vendors) ? data.vendors : [];
          setVendor(list[0] ?? null);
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
    return (
      <section className="card" style={{ padding: "32px", textAlign: "center" }}>
        <p className="muted">Loading application status...</p>
      </section>
    );
  }

  if (!vendor) {
    return (
      <section className="card">
        <Heading
          title={t("applicationStatus", locale)}
          description="You have not submitted a vendor listing yet."
        />
        <Link className="btn btn-primary" href="/vendor/apply">
          {t("vendorApplyTitle", locale)}
        </Link>
      </section>
    );
  }

  const badgeStatus =
    vendor.applicationStatus === "needs_changes"
      ? "Needs changes"
      : vendor.applicationStatus === "approved"
      ? "Approved"
      : vendor.applicationStatus === "rejected"
      ? "Rejected"
      : "Pending";

  const description =
    badgeStatus === "Pending"
      ? "Your listing is under review by Addis Gathering operations and is not yet visible in the public directory."
      : badgeStatus === "Needs changes"
      ? "Our team requested updates to your listing. Update your details and save to resubmit for review."
      : badgeStatus === "Rejected"
      ? "This application was declined. Contact support if you need additional details."
      : vendor.status === "suspended"
      ? "Your vendor listing is currently suspended."
      : "Your vendor listing is approved and active in the public directory.";

  return (
    <div className="page-stack vendor-content-page vendor-application-page">
      <Heading title={t("applicationStatus", locale)} description={vendor.name} />
      <section className="card detail-record">
        <div className="card-title-row">
          <div>
            <p className="eyebrow">{categoryLabel(vendor.category, locale)}</p>
            <h2>{vendor.name}</h2>
            <p>{vendor.area || "Addis Ababa"}</p>
          </div>
          <StatusBadge status={badgeStatus} locale={locale} />
        </div>
        <p>{description}</p>
        {vendor.reviewNote && (
          <div className="response-box">
            <h3>Reviewer note</h3>
            <p>{vendor.reviewNote}</p>
          </div>
        )}
        <div className="form-actions">
          <Link className="btn btn-primary" href="/vendor/profile">
            {t("vendorListingEditorTitle", locale)}
          </Link>
          <Link className="btn btn-secondary" href="/vendor">
            {t("vendorProfileBack", locale)}
          </Link>
        </div>
      </section>
    </div>
  );
}

export function VendorNotifications() {
  const { locale } = useDemo();
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [query, setQuery] = useState("");

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/notifications?limit=50");
      if (res.ok) {
        const data = await res.json();
        setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
        setUnread(typeof data.unread === "number" ? data.unread : 0);
      }
    } catch {
      // Ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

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
    <div className="page-stack vendor-content-page vendor-notifications-page">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
        <Heading
          title={t("notificationsTitle", locale)}
          description={unread > 0 ? `${unread} unread notification(s)` : "Updates on inquiries, reviews, and billing."}
        />
        {unread > 0 && (
          <button type="button" className="btn btn-secondary" onClick={markAllRead}>
            <Check size={15} aria-hidden="true" /> Mark all as read
          </button>
        )}
      </div>
      <label className="label" htmlFor="vendor-notice-search">
        {t("search", locale)}
      </label>
      <input
        id="vendor-notice-search"
        className="field"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("searchPlaceholder", locale)}
      />
      <ListState
        locale={locale}
        items={filtered.length}
        loading={loading}
        noResults={Boolean(query)}
        emptyKey="emptyNotifications"
      >
        <div className="stacked-list">
          {filtered.map((item) => (
            <article className="card notification-card" key={item.id}>
              <Bell size={18} aria-hidden="true" />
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
      </ListState>
    </div>
  );
}

export function VendorSettings() {
  const { locale, setLocale } = useDemo();
  const { refresh: refreshSession } = useSession();
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [prefs, setPrefs] = useState<Record<string, boolean>>({
    booking: true,
    inquiry: true,
    payment: true,
    vendor: true,
  });
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.status === "authenticated" && data.account) {
          setName(data.account.name || "");
          setPhone(data.account.phone || "");
          setEmail(data.account.email || "");
          if (data.account.notificationPreferences) {
            setPrefs(data.account.notificationPreferences);
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setStatus("error");
      setMessage(t("enterName", locale));
      return;
    }
    setStatus("loading");
    setMessage("");
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          notificationPreferences: prefs,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to save settings");
      await refreshSession();
      setStatus("success");
      setMessage("Settings saved.");
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Unable to save settings");
    }
  }

  if (loading) {
    return (
      <section className="card" style={{ padding: "32px", textAlign: "center" }}>
        <p className="muted">Loading account settings...</p>
      </section>
    );
  }

  return (
    <div className="page-stack vendor-content-page vendor-settings-page narrow-form">
      <Heading
        title={t("vendorAccountSettingsTitle", locale)}
        description="Manage your vendor account details, language, and notification preferences."
      />
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card" onSubmit={submit}>
          <div className="form-grid-2col">
            <div>
              <label className="label" htmlFor="vendor-account-name">
                {t("fullName", locale)} *
              </label>
              <input
                id="vendor-account-name"
                className="field"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="vendor-account-phone">
                {t("phoneNumber", locale)}
              </label>
              <input
                id="vendor-account-phone"
                className="field"
                value={phone}
                readOnly
              />
            </div>
            <div>
              <label className="label" htmlFor="vendor-account-email">
                {t("emailLabel", locale)}
              </label>
              <input
                id="vendor-account-email"
                className="field"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="vendor-language">
                {t("language", locale)}
              </label>
              <select
                id="vendor-language"
                className="field"
                value={locale}
                onChange={(e) => setLocale(e.target.value as "en" | "am")}
              >
                <option value="en">{t("languageEnglish", locale)}</option>
                <option value="am">{t("languageAmharic", locale)}</option>
              </select>
            </div>
          </div>
          <fieldset className="form-section">
            <legend>{t("vendorNotificationSettings", locale)}</legend>
            <div className="form-grid-2col">
              {[
                ["booking", "prefBookings"],
                ["inquiry", "prefInquiries"],
                ["payment", "prefPayments"],
                ["vendor", "prefVendors"],
              ].map(([key, label]) => (
                <label className="checkbox-card" key={key}>
                  <input
                    type="checkbox"
                    checked={!!prefs[key]}
                    onChange={(e) => setPrefs((old) => ({ ...old, [key]: e.target.checked }))}
                  />
                  <span>{t(label, locale)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
            {status === "loading" ? t("saving", locale) : t("saveChanges", locale)}
          </button>
        </form>
      </FormState>
      <AccountPasswordCard />
    </div>
  );
}
