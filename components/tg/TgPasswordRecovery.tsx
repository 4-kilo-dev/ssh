"use client";

import { FormEvent, useState } from "react";
import { KeyRound, ShieldAlert } from "lucide-react";
import { Link, useRouter } from "@/lib/nav";
import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";

type Step = "phone" | "code";

export function TgPasswordRecovery() {
  const { locale } = useDemo();
  const { adopt, refresh } = useSession();
  const router = useRouter();
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submitPhone(event: FormEvent) {
    event.preventDefault(); setLoading(true); setError(null); setNotice(null);
    try {
      const response = await fetch("/api/auth/forgot-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "We could not send a reset code.");
      setStep("code"); setNotice("If an account matches that number, a reset code has been sent.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "We could not send a reset code."); }
    finally { setLoading(false); }
  }

  async function submitReset(event: FormEvent) {
    event.preventDefault(); setLoading(true); setError(null); setNotice(null);
    if (password.length < 8) { setError("Use at least 8 characters for your new password."); setLoading(false); return; }
    if (password !== confirm) { setError("The passwords do not match."); setLoading(false); return; }
    try {
      const response = await fetch("/api/auth/reset-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, code, newPassword: password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "That reset code is not valid.");
      if (data.account) { adopt(data.account); await refresh(); }
      router.replace("/");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Password reset failed."); }
    finally { setLoading(false); }
  }

  return <div className="tg-recovery-page">
    <section className="card tg-recovery-card">
      <div className="tg-recovery-icon" aria-hidden="true"><KeyRound size={21} /></div>
      <p className="eyebrow">Account access</p>
      <h1>{step === "phone" ? "Reset your password" : "Create a new password"}</h1>
      <p className="muted">{step === "phone" ? "Enter the phone number connected to your Addis Gathering account." : "Enter the code we sent, then choose a new password."}</p>
      {notice && <p className="tg-recovery-notice" role="status">{notice}</p>}
      {error && <p className="field-error-text tg-recovery-error" role="alert"><ShieldAlert size={15} />{error}</p>}
      {step === "phone" ? <form className="tg-recovery-form" onSubmit={submitPhone}>
        <label className="label" htmlFor="tg-recovery-phone">{t("phoneNumber", locale)}</label>
        <input id="tg-recovery-phone" className="field" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+251…" inputMode="tel" autoComplete="tel" required />
        <button className="btn btn-primary full-width" disabled={loading}>{loading ? "Sending…" : "Send reset code"}</button>
      </form> : <form className="tg-recovery-form" onSubmit={submitReset}>
        <label className="label" htmlFor="tg-recovery-code">Reset code</label>
        <input id="tg-recovery-code" className="field" value={code} onChange={(event) => setCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" required />
        <label className="label" htmlFor="tg-recovery-password">New password</label>
        <input id="tg-recovery-password" className="field" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" required />
        <label className="label" htmlFor="tg-recovery-confirm">Confirm password</label>
        <input id="tg-recovery-confirm" className="field" type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="new-password" required />
        <button className="btn btn-primary full-width" disabled={loading}>{loading ? "Updating…" : "Update password"}</button>
        <button className="btn btn-secondary full-width" type="button" onClick={() => { setStep("phone"); setNotice(null); setError(null); }}>Use a different number</button>
      </form>}
      <Link className="tg-recovery-link" href="/sign-in">Back to sign in</Link>
    </section>
  </div>;
}
