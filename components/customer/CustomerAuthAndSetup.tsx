"use client";

import React, { useEffect, useState } from "react";
import { Link, useRouter } from "@/lib/nav";
import { ArrowRight } from "lucide-react";
import { useDemo } from "@/lib/store";
import { t } from "@/lib/i18n";
import { FormState, type FormStatus } from "@/components/StatePatterns";
import { customerAccount, PageHeading } from "./shared";

export function CustomerSignIn({ otp = false }: { otp?: boolean }) {
  const { locale, setRole } = useDemo();
  const router = useRouter();
  const [phone, setPhone] = useState("0911000000");
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!otp) {
      if (!/^(?:09\d{8}|\+2519\d{8})$/.test(phone.replace(/\s/g, ""))) {
        setError(t("customerPhoneError", locale));
        setStatus("error");
        setMessage(t("nextStepHint", locale));
        return;
      }
      setError("");
      setStatus("loading");
      setMessage("");
      window.setTimeout(() => {
        setStatus("success");
        setMessage(t("customerOtpDemo", locale));
        window.setTimeout(() => router.push("/verify-otp"), 240);
      }, 240);
      return;
    }
    if (code !== "123456") {
      setError(t("customerOtpError", locale));
      setStatus("error");
      setMessage(t("nextStepHint", locale));
      return;
    }
    setError("");
    setStatus("loading");
    setMessage("");
    window.setTimeout(() => {
      setRole("customer");
      setStatus("success");
      setMessage(t("customerOtpDemo", locale));
      window.setTimeout(() => router.push("/profile/setup"), 240);
    }, 240);
  }

  return (
    <div className="page-stack narrow-form">
      <PageHeading
        title={otp ? t("otpCode", locale) : t("customerSignInTitle", locale)}
        description={otp ? t("customerOtpDemo", locale) : t("customerSignInHelp", locale)}
      />
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card" onSubmit={submit} noValidate>
          {!otp ? (
            <>
              <label className="label" htmlFor="customer-phone">
                {t("phoneNumber", locale)} *
              </label>
              <input
                id="customer-phone"
                className={`field ${error ? "field-error" : ""}`}
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                  setError("");
                }}
                aria-invalid={!!error}
                aria-describedby={error ? "customer-phone-error" : undefined}
              />
              {error && (
                <p className="field-error-text" id="customer-phone-error">
                  {error}
                </p>
              )}
              <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
                {t("continueToOtp", locale)} <ArrowRight size={15} aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              <label className="label" htmlFor="customer-otp">
                {t("otpCode", locale)} *
              </label>
              <input
                id="customer-otp"
                className={`field ${error ? "field-error" : ""}`}
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(event) => {
                  setCode(event.target.value);
                  setError("");
                }}
                aria-invalid={!!error}
                aria-describedby={error ? "customer-otp-error" : "customer-otp-help"}
              />
              {error && (
                <p className="field-error-text" id="customer-otp-error">
                  {error}
                </p>
              )}
              <p className="field-help" id="customer-otp-help">
                {t("customerOtpDemo", locale)}
              </p>
              <div className="form-actions">
                <Link className="btn btn-secondary" href="/sign-in">
                  {t("back", locale)}
                </Link>
                <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
                  {t("verify", locale)}
                </button>
              </div>
            </>
          )}
          <p className="small-note">{t("accessNotice", locale)}</p>
        </form>
      </FormState>
    </div>
  );
}

export function CustomerProfileSetup() {
  const demo = useDemo();
  const { locale } = demo;
  const current = customerAccount(demo);
  const [name, setName] = useState(current.name);
  const [phone, setPhone] = useState(current.phone);
  const [email, setEmail] = useState(current.email || "");
  const [eventDate, setEventDate] = useState(current.eventDate || "");
  const [guests, setGuests] = useState(current.guests ? String(current.guests) : "");
  const [budget, setBudget] = useState(current.budgetRange || "");
  const [area, setArea] = useState(current.preferredArea || "");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setName(current.name);
    setPhone(current.phone);
    setEmail(current.email || "");
    setEventDate(current.eventDate || "");
    setGuests(current.guests ? String(current.guests) : "");
    setBudget(current.budgetRange || "");
    setArea(current.preferredArea || "");
  }, [current]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = t("enterName", locale);
    if (!/^(?:09\d{8}|\+2519\d{8})$/.test(phone.replace(/\s/g, "")))
      next.phone = t("customerPhoneError", locale);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = t("emailError", locale);
    if (guests && (!Number.isInteger(Number(guests)) || Number(guests) < 1))
      next.guests = t("guestsError", locale);
    setErrors(next);
    if (Object.keys(next).length) {
      setStatus("error");
      setMessage(t("nextStepHint", locale));
      return;
    }
    setStatus("loading");
    setMessage("");
    window.setTimeout(() => {
      demo.saveCustomer({
        ...current,
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        eventDate: eventDate || undefined,
        guests: guests ? Number(guests) : undefined,
        budgetRange: budget || undefined,
        preferredArea: area || undefined,
      });
      setStatus("success");
      setMessage(t("profileUpdated", locale));
    }, 250);
  }

  return (
    <div className="page-stack narrow-form">
      <PageHeading title={t("profileSetupTitle", locale)} description={t("profileSetupHelp", locale)} />
      <FormState status={status} locale={locale} message={message}>
        <form className="card form-card" onSubmit={submit} noValidate>
          <div className="form-grid-2col">
            <div>
              <label className="label" htmlFor="setup-name">
                {t("fullName", locale)} *
              </label>
              <input
                id="setup-name"
                className={`field ${errors.name ? "field-error" : ""}`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={!!errors.name}
              />
              {errors.name && <p className="field-error-text">{errors.name}</p>}
            </div>

            <div>
              <label className="label" htmlFor="setup-phone">
                {t("phoneNumber", locale)} *
              </label>
              <input
                id="setup-phone"
                className={`field ${errors.phone ? "field-error" : ""}`}
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                aria-invalid={!!errors.phone}
              />
              {errors.phone && <p className="field-error-text">{errors.phone}</p>}
            </div>

            <div>
              <label className="label" htmlFor="setup-email">
                {t("emailLabel", locale)}
              </label>
              <input
                id="setup-email"
                className={`field ${errors.email ? "field-error" : ""}`}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={!!errors.email}
              />
              {errors.email && <p className="field-error-text">{errors.email}</p>}
            </div>

            <div>
              <label className="label" htmlFor="setup-date">
                {t("eventDateLabel", locale)}
              </label>
              <input
                id="setup-date"
                className="field"
                type="date"
                min={new Date().toISOString().slice(0, 10)}
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
              />
            </div>

            <div>
              <label className="label" htmlFor="setup-guests">
                {t("guestCountLabel", locale)}
              </label>
              <input
                id="setup-guests"
                className={`field ${errors.guests ? "field-error" : ""}`}
                type="number"
                min="1"
                value={guests}
                onChange={(e) => setGuests(e.target.value)}
                aria-invalid={!!errors.guests}
              />
              {errors.guests && <p className="field-error-text">{errors.guests}</p>}
            </div>

            <div>
              <label className="label" htmlFor="setup-budget">
                {t("budgetRangeLabel", locale)}
              </label>
              <input
                id="setup-budget"
                className="field"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />
            </div>

            <div className="form-grid-full">
              <label className="label" htmlFor="setup-area">
                {t("preferredAreaLabel", locale)}
              </label>
              <input
                id="setup-area"
                className="field"
                value={area}
                onChange={(e) => setArea(e.target.value)}
              />
            </div>
          </div>

          <div className="form-actions">
            <Link className="btn btn-secondary" href="/my-event">
              {t("cancel", locale)}
            </Link>
            <button className="btn btn-primary" type="submit" disabled={status === "loading"}>
              {t("saveProfile", locale)}
            </button>
          </div>
        </form>
      </FormState>
    </div>
  );
}
