"use client";

import React, { useEffect, useState } from "react";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { AccountPasswordCard } from "@/components/AccountPasswordCard";
import { Heading } from "./shared";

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
    return <LoadingSkeleton label="Loading account settings…" rows={4} compact />;
  }

  return (
    <div className="adm-bento vnd-stack vendor-content-page vendor-settings-page narrow-form">
      <Heading
        title={t("vendorAccountSettingsTitle", locale)}
        description="Manage your account details, language, and notification preferences."
      />

      <FormState status={status} locale={locale} message={message}>
        <form className="adm-panel vnd-stack" onSubmit={submit}>
          <div className="vnd-form-grid">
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
              <input id="vendor-account-phone" className="field" value={phone} readOnly />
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

          <fieldset className="form-section" style={{ margin: 0 }}>
            <legend>{t("vendorNotificationSettings", locale)}</legend>
            <div className="vnd-form-grid">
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

          <div>
            <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
              {status === "loading" ? t("saving", locale) : t("saveChanges", locale)}
            </button>
          </div>
        </form>
      </FormState>

      <AccountPasswordCard />
    </div>
  );
}
