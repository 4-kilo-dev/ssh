"use client";

import React, { useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import { ArrowRight, UserRound } from "lucide-react";
import { useDemo } from "@/lib/store";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { DemoPaymentNotice, PageHeading } from "./shared";

export function CustomerSettings() {
  const demo = useDemo();
  const { locale } = demo;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [prefs, setPrefs] = useState(demo.notificationPreferences);
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverAccount, setServerAccount] = useState<{
    id: string;
    name: string;
    phone: string;
    role: string;
    telegramId?: string | null;
  } | null>(null);
  const [accountLoading, setAccountLoading] = useState(true);

  useEffect(() => {
    setPrefs(demo.notificationPreferences);
    fetch("/api/auth/me")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data?.status === "authenticated" && data.account) {
          setServerAccount(data.account);
          setName(data.account.name);
          setPhone(data.account.phone);
        }
      })
      .catch(() => {})
      .finally(() => setAccountLoading(false));
  }, [demo.notificationPreferences]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!serverAccount) {
      setStatus("error");
      setMessage("Please sign in before editing your profile.");
      return;
    }
    if (!name.trim()) next.name = t("enterName", locale);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = t("emailError", locale);
    setErrors(next);
    if (Object.keys(next).length) {
      setStatus("error");
      setMessage(t("nextStepHint", locale));
      return;
    }
    setStatus("loading");
    setMessage("");
    fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to save profile");
        setServerAccount(data.account);
      })
      .then(() => {
        demo.saveNotificationPreferences(prefs);
        setStatus("success");
        setMessage("Profile saved to your account.");
      })
      .catch((reason) => {
        setStatus("error");
        setMessage(reason instanceof Error ? reason.message : "Unable to save profile");
      });
  }

  async function signOut() {
    if (serverAccount) await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    demo.setRole("customer");
    setServerAccount(null);
    setStatus("success");
    setMessage("You have been signed out.");
  }

  if (!accountLoading && !serverAccount) {
    return (
      <div className="page-stack narrow-form">
        <PageHeading
          title={t("profileSettingsTitle", locale)}
          description="Your profile is stored in the Addis Gathering backend."
        />
        <section className="card form-card">
          <p>Please sign in to view and manage your account profile.</p>
          <Link className="btn btn-primary" href="/sign-in">
            Sign in
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="page-stack narrow-form">
      <PageHeading
        title={t("profileSettingsTitle", locale)}
        description="Manage your Addis Gathering account connected to the Addis Gathering backend."
      />
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card" onSubmit={submit} noValidate>
          <div className="form-section">
            <h2>
              <UserRound size={17} aria-hidden="true" />
              {t("profile", locale)}
            </h2>
            {serverAccount && (
              <p className="small-note">
                Signed in as a verified {serverAccount.role.replace("_", " ")} account
                {serverAccount.telegramId ? " · Telegram connected" : ""}.
              </p>
            )}
            <div className="form-grid-2col">
              <div>
                <label className="label" htmlFor="settings-name">
                  {t("fullName", locale)} *
                </label>
                <input
                  id="settings-name"
                  className={`field ${errors.name ? "field-error" : ""}`}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                {errors.name && <p className="field-error-text">{errors.name}</p>}
              </div>
              <div>
                <label className="label" htmlFor="settings-phone">
                  {t("phoneNumber", locale)} *
                </label>
                <input
                  id="settings-phone"
                  className={`field ${errors.phone ? "field-error" : ""}`}
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  readOnly={!!serverAccount}
                />
                {errors.phone && <p className="field-error-text">{errors.phone}</p>}
              </div>
              <div>
                <label className="label" htmlFor="settings-email">
                  {t("emailLabel", locale)}
                </label>
                <input
                  id="settings-email"
                  className={`field ${errors.email ? "field-error" : ""}`}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                {errors.email && <p className="field-error-text">{errors.email}</p>}
              </div>
              <div>
                <label className="label" htmlFor="settings-language">
                  {t("language", locale)}
                </label>
                <select
                  id="settings-language"
                  className="field"
                  value={locale}
                  onChange={(event) => demo.setLocale(event.target.value as "en" | "am")}
                >
                  <option value="en">{t("languageEnglish", locale)}</option>
                  <option value="am">{t("languageAmharic", locale)}</option>
                </select>
              </div>
            </div>
          </div>
          <fieldset className="form-section">
            <legend>{t("notificationPreferences", locale)}</legend>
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
                    onChange={(event) => setPrefs((old) => ({ ...old, [key]: event.target.checked }))}
                  />
                  <span>{t(label, locale)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="form-actions">
            <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
              {t("saveChanges", locale)}
            </button>
            <button className="btn btn-secondary" type="button" onClick={signOut}>
              Sign out
            </button>
          </div>
        </form>
      </FormState>
    </div>
  );
}

export function StaticCustomerPage({ page }: { page: "about" | "faq" | "terms" | "privacy" }) {
  const demo = useDemo();
  const { locale } = demo;
  if (page === "faq") {
    return (
      <div className="page-stack">
        <PageHeading title={t("faqPageTitle", locale)} />
        <article className="card">
          <h2>{t("faqQuestion", locale)}</h2>
          <p>{t("faqAnswer", locale)}</p>
          <DemoPaymentNotice />
        </article>
      </div>
    );
  }
  if (page === "about") {
    return (
      <div className="page-stack">
        <PageHeading title={t("aboutPageTitle", locale)} />
        <article className="card">
          <p>{t("aboutPageText", locale)}</p>
          <p className="inline-notice">{t("sampleStaticContent", locale)}</p>
        </article>
      </div>
    );
  }
  const key = page === "terms" ? `terms_${locale}` : `privacy_${locale}`;
  return (
    <div className="page-stack">
      <PageHeading title={t(page === "terms" ? "termsPageTitle" : "privacyPageTitle", locale)} />
      <article className="card">
        <p>{demo.staticContent[key] || t("sampleStaticContent", locale)}</p>
        <p className="inline-notice">{t("sampleStaticContent", locale)}</p>
      </article>
    </div>
  );
}

export function ContactPage() {
  const { locale } = useDemo();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [messageText, setMessageText] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [feedback, setFeedback] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = t("enterName", locale);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = t("emailError", locale);
    if (!messageText.trim()) next.message = t("messageRequired", locale);
    setErrors(next);
    if (Object.keys(next).length) {
      setStatus("error");
      setFeedback(t("nextStepHint", locale));
      return;
    }
    setStatus("loading");
    setFeedback("");
    window.setTimeout(() => {
      setStatus("success");
      setFeedback(t("contactSuccess", locale));
    }, 230);
  }

  return (
    <div className="page-stack narrow-form">
      <PageHeading title={t("contactPageTitle", locale)} description={t("contactPageHelp", locale)} />
      <FormState status={status} locale={locale} message={feedback}>
        <form className="card form-card" onSubmit={submit} noValidate>
          <div className="form-grid-2col">
            <div>
              <label className="label" htmlFor="contact-name">
                {t("fullName", locale)} *
              </label>
              <input
                id="contact-name"
                className={`field ${errors.name ? "field-error" : ""}`}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              {errors.name && <p className="field-error-text">{errors.name}</p>}
            </div>
            <div>
              <label className="label" htmlFor="contact-email">
                {t("emailLabel", locale)}
              </label>
              <input
                id="contact-email"
                className={`field ${errors.email ? "field-error" : ""}`}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              {errors.email && <p className="field-error-text">{errors.email}</p>}
            </div>
            <div className="form-grid-full">
              <label className="label" htmlFor="contact-message">
                {t("contactMessageLabel", locale)} *
              </label>
              <textarea
                id="contact-message"
                className={`field textarea ${errors.message ? "field-error" : ""}`}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
              />
              {errors.message && <p className="field-error-text">{errors.message}</p>}
            </div>
          </div>
          <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
            {t("submit", locale)} <ArrowRight size={15} aria-hidden="true" />
          </button>
          <p className="small-note">{t("contactPageHelp", locale)}</p>
        </form>
      </FormState>
    </div>
  );
}
