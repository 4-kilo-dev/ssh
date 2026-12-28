"use client";

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useRouter } from "@/lib/nav";
import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { getTelegramDisplayName, getTelegramInitData, getTelegramUser, initTelegram, isTelegramMiniApp } from "@/lib/telegram";

/**
 * Mini App sign-in.
 *
 * Inside Telegram we offer one-tap sign-in using the Telegram account name,
 * which is verified server-side and linked to the database account.
 */
export function TgSignIn({ onAuthenticated }: { onAuthenticated?: () => Promise<void> | void }) {
  const demo = useDemo();
  const { locale } = demo;
  const { refresh } = useSession();
  const router = useRouter();
  const [inTelegram, setInTelegram] = useState(false);
  const [telegramName, setTelegramName] = useState<string | null>(null);

  // Read after mount: window.Telegram only exists in the browser.
  useEffect(() => {
    setInTelegram(isTelegramMiniApp());
    setTelegramName(getTelegramDisplayName());
  }, []);

  const telegramUser = getTelegramUser();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function continueWithTelegram() {
    setLoading(true);
    setError(null);

    try {
      initTelegram();
      let initData = getTelegramInitData();
      for (let attempt = 0; !initData && attempt < 10; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 100));
        initData = getTelegramInitData();
      }
      if (!initData) throw new Error("Telegram authentication data is not available. Please close and reopen the Mini App from the bot.");

      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 15_000);
      let response: Response;
      try {
        response = await fetch("/api/auth/telegram", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ initData }),
          signal: controller.signal,
        });
      } finally {
        window.clearTimeout(timeout);
      }

      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.status === "error") throw new Error(data.error || "Authentication failed");
      if (data.needsPassword || data.status === "needs_password") {
        router.replace("/?setup=password");
        return;
      }
      if (data.status !== "ok") throw new Error("Authentication could not be completed");
      await refresh();
      await onAuthenticated?.();
      router.replace("/");
    } catch (reason: unknown) {
      setError(reason instanceof DOMException && reason.name === "AbortError"
        ? "Telegram sign-in timed out. Please try again or reopen the Mini App from Telegram."
        : reason instanceof Error
          ? reason.message
          : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return <div className="page-stack narrow-form">
    {inTelegram && telegramName
      ? <section className="card">
          <div className="card-title-row">
            <div>
              <p className="eyebrow">{t("tgTelegramDetected", locale)}</p>
              <h1>{telegramName}</h1>
              <p className="muted">{telegramUser?.username ? `@${telegramUser.username}` : t("tgTelegramHelp", locale)}</p>
            </div>
            <span className="avatar-dot" aria-hidden="true">{telegramName.charAt(0)}</span>
          </div>
          <p className="small-note">Continue securely with your Telegram account.</p>
          {error && <p className="field-error-text" role="alert">{error}</p>}
          <button type="button" className="btn btn-primary full-width" onClick={continueWithTelegram} disabled={loading}>
            <ShieldCheck size={17} aria-hidden="true" />{loading ? "Connecting…" : "Continue with Telegram"}
          </button>
        </section>
      : <p className="inline-notice">Open this page from the Telegram bot to continue.</p>}
  </div>;
}
