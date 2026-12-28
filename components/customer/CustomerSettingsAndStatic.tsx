"use client";

import React, { useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import { ArrowRight, UserRound } from "lucide-react";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { AccountPasswordCard } from "@/components/AccountPasswordCard";
import { PageHeading } from "./shared";

export function CustomerSettings() {
  const { locale, setLocale } = useDemo();
  const { refresh: refreshSession, clear: clearSession } = useSession();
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
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverAccount, setServerAccount] = useState<{
    id: string;
    name: string;
    phone: string;
    email?: string | null;
    role: string;
    telegramId?: string | null;
  } | null>(null);
  const [accountLoading, setAccountLoading] = useState(true);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data?.status === "authenticated" && data.account) {
          setServerAccount(data.account);
          setName(data.account.name || "");
          setPhone(data.account.phone || "");
          setEmail(data.account.email || "");
          if (data.account.notificationPreferences) {
            setPrefs(data.account.notificationPreferences);
          }
        }
      })
      .catch(() => {})
      .finally(() => setAccountLoading(false));
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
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
    try {
      const response = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          notificationPreferences: prefs,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to save profile");
      setServerAccount(data.account);
      await refreshSession();
      setStatus("success");
      setMessage("Profile saved to your account.");
    } catch (reason) {
      setStatus("error");
      setMessage(reason instanceof Error ? reason.message : "Unable to save profile");
    }
  }

  async function signOut() {
    if (serverAccount) await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    clearSession();
    setServerAccount(null);
    setStatus("success");
    setMessage("You have been signed out.");
  }

  if (accountLoading) {
    return (
      <div className="page-stack narrow-form">
        <section className="card" style={{ padding: "32px", textAlign: "center" }}>
          <p className="muted">Loading your profile...</p>
        </section>
      </div>
    );
  }

  if (!serverAccount) {
    return (
      <div className="page-stack narrow-form">
        <PageHeading
          title={t("profileSettingsTitle", locale)}
          description="Manage your Addis Gathering account."
        />
        <section className="card form-card">
          <p>Please sign in to view and manage your account profile.</p>
          <Link className="btn btn-primary" href="/login?redirect=/profile">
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
        description="Manage your Addis Gathering account details and notification preferences."
      />
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card" onSubmit={submit} noValidate>
          <div className="form-section">
            <h2>
              <UserRound size={17} aria-hidden="true" />
              {t("profile", locale)}
            </h2>
            <p className="small-note">
              Signed in as {serverAccount.role.replace("_", " ")}
              {serverAccount.telegramId ? " · Telegram connected" : ""}.
            </p>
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
                  className="field"
                  type="tel"
                  value={phone}
                  readOnly
                />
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
                  onChange={(event) => setLocale(event.target.value as "en" | "am")}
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
              {status === "loading" ? t("saving", locale) : t("saveChanges", locale)}
            </button>
            <button className="btn btn-secondary" type="button" onClick={signOut}>
              Sign out
            </button>
          </div>
        </form>
      </FormState>
      <AccountPasswordCard />
    </div>
  );
}

export function StaticCustomerPage({ page }: { page: "about" | "faq" | "terms" | "privacy" }) {
  const { locale, staticContent } = useDemo();
  if (page === "faq") {
    return (
      <div className="page-stack">
        <PageHeading title={t("faqPageTitle", locale)} />
        <article className="card">
          <h2>How do venue bookings work?</h2>
          <p>
            Choose a venue, space, and date to send a booking request. Sending a request does not hold the date — your hall is held once the venue accepts and your required deposit is verified.
          </p>
          <h2>How do vendor inquiries work?</h2>
          <p>
            Browse photographers, caterers, decorators, and other service providers in Addis Ababa and send an inquiry directly to receive quotes and availability.
          </p>
        </article>
      </div>
    );
  }
  if (page === "about") {
    return (
      <div className="page-stack">
        <PageHeading title={t("aboutPageTitle", locale)} />
        <article className="card">
          <p>
            Addis Gathering helps event hosts in Addis Ababa discover venues, check hall availability, submit reservation requests, and coordinate trusted local event vendors in one place.
          </p>
        </article>
      </div>
    );
  }
  const key = page === "terms" ? `terms_${locale}` : `privacy_${locale}`;
  return (
    <div className="page-stack">
      <PageHeading title={t(page === "terms" ? "termsPageTitle" : "privacyPageTitle", locale)} />
      <article className="card">
        <p>{staticContent[key]}</p>
      </article>
    </div>
  );
}

export function ContactPage() {
  const { locale } = useDemo();
  const { account } = useSession();
  const [name, setName] = useState(account?.name || "");
  const [email, setEmail] = useState("");
  const [messageText, setMessageText] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [feedback, setFeedback] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (account?.name && !name) {
      setName(account.name);
    }
  }, [account?.name, name]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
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
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          message: messageText.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          res.status >= 500
            ? "Unable to send your message right now. Please try again."
            : data.error || "Unable to send message"
        );
      }
      setMessageText("");
      setStatus("success");
      setFeedback("Your message has been sent to our team. We will get back to you soon.");
    } catch (err) {
      setStatus("error");
      setFeedback(
        err instanceof TypeError
          ? "Unable to connect. Check your internet connection and try again."
          : err instanceof Error
          ? err.message
          : "Unable to send message"
      );
    }
  }

  return (
    <div className="page-stack narrow-form">
      <PageHeading
        title={t("contactPageTitle", locale)}
        description="Questions about a venue, vendor listing, or booking? Send us a message."
      />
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
            {status === "loading" ? t("saving", locale) : t("submit", locale)}{" "}
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        </form>
      </FormState>
    </div>
  );
}
