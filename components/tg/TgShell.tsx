"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { Link, useRouter } from "@/lib/nav";
import { t } from "@/lib/i18n";
import { useDemo } from "@/lib/store";
import { useSession } from "@/components/SessionProvider";
import { getTelegramInitData, getTelegramUser, initTelegram, isTelegramMiniApp, setTelegramBackButton } from "@/lib/telegram";
import { TgBottomNav } from "@/components/tg/TgBottomNav";
import { TgSignIn } from "@/components/tg/TgSignIn";
import { ThemeToggle } from "@/components/shell/ThemeToggle";

const rootTabs = ["/", "/venues", "/vendors", "/my-event", "/profile"];

/**
 * Mobile chrome for the Telegram Mini App: a compact top bar plus the bottom
 * navigation.
 */
export function TgShell({ children }: { children: React.ReactNode }) {
  const { locale, setLocale, hydrateFromServer, hydrateCatalogFromServer } = useDemo();
  const { adopt: adoptSession, clear: clearSession } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [telegramMode, setTelegramMode] = useState<boolean | null>(null);
  const [authState, setAuthState] = useState<"loading" | "authenticated" | "needs_password" | "unauthenticated">("loading");
  const brand = t("brand", locale);
  const logical = pathname.replace(/^\/tg(?=\/|$)/, "") || "/";
  const atRootTab = rootTabs.includes(logical);
  const setupRequested = () =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("setup") === "password";

  useEffect(() => { initTelegram(); }, []);
  useEffect(() => {
    let cancelled = false;
    const loadCatalog = async () => {
      const [venueResponse, vendorResponse] = await Promise.all([fetch("/api/venues"), fetch("/api/vendors?limit=100")]);
      const venueData = venueResponse.ok ? await venueResponse.json() : { venues: [] };
      const vendorData = vendorResponse.ok ? await vendorResponse.json() : { vendors: [] };
      if (!cancelled) {
        hydrateCatalogFromServer({ venues: venueData.venues || [], vendors: vendorData.vendors || [] });
      }
    };
    const authenticate = () => {
      if (cancelled) return;
      const inTelegram = isTelegramMiniApp();
      setTelegramMode(inTelegram);
      if (!inTelegram) { loadCatalog().then(() => setAuthState("authenticated")).catch(() => setAuthState("authenticated")); return; }
      const hydrate = (account: { account?: { id: string; name: string; phone?: string; role: string; telegramId?: string | null }; status?: string } | null) => {
        if (!account?.account || account.status !== "authenticated") return;
        const authenticated = account.account;
        adoptSession({
          id: authenticated.id,
          name: authenticated.name,
          phone: authenticated.phone ?? "",
          role: authenticated.role,
          telegramId: authenticated.telegramId ?? null,
        });
        return Promise.all([
          fetch("/api/venues").then((response) => response.ok ? response.json() : { venues: [] }),
          fetch("/api/vendors?limit=100").then((response) => response.ok ? response.json() : { vendors: [] }),
          fetch("/api/bookings").then((response) => response.ok ? response.json() : []),
        ]).then(([venueData, vendorData, bookings]) => {
          if (cancelled) return;
          hydrateFromServer({ account: authenticated, venues: venueData.venues || [], vendors: vendorData.vendors || [], bookings: Array.isArray(bookings) ? bookings : [] });
          setAuthState("authenticated");
        });
      };
      fetch("/api/auth/me").then(async (response) => {
        if (response.ok) {
          const current = await response.json();
          const telegramUser = getTelegramUser();
          if (current?.account && telegramUser && String(current.account.telegramId ?? "") !== String(telegramUser.id)) {
            await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
            clearSession();
            return { status: "unauthenticated" };
          }
          return current;
        }
        const initData = getTelegramInitData();
        if (!initData) { setAuthState("unauthenticated"); return null; }
        const authResponse = await fetch("/api/auth/telegram", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ initData }) });
        const auth = await authResponse.json();
        if (auth.needsPassword) { setAuthState("needs_password"); if (!setupRequested()) router.replace("/?setup=password"); }
        return auth.status === "ok" ? auth : null;
      }).then((account) => { if (account?.status === "authenticated") return hydrate(account); if (!setupRequested()) setAuthState("unauthenticated"); }).catch(() => setAuthState("unauthenticated"));
    };
    let attempts = 0;
    const waitForTelegram = () => {
      if (cancelled) return;
      if (isTelegramMiniApp() || attempts >= 20) { authenticate(); return; }
      attempts += 1;
      window.setTimeout(waitForTelegram, 100);
    };
    waitForTelegram();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { document.documentElement.lang = locale; document.documentElement.dir = "ltr"; }, [locale]);

  useEffect(() => setTelegramBackButton(!atRootTab, () => router.back()), [atRootTab, router]);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("lang");
    if (requested !== "am" && requested !== "en") return;
    if (locale === requested) return;
    setLocale(requested);
  }, [setLocale, locale]);

  return <div className="tg-shell">
    <header className="tg-topbar">
      <div className="tg-topbar-inner">
        <Link className="brand-lockup" href="/" aria-label={`${brand} — ${t("home", locale)}`}>
          <span className="brand-mark" aria-hidden="true"><span /><span /></span>
          <span><strong>{brand}</strong></span>
        </Link>
        <div className="tg-topbar-actions">
          <Link className="tg-icon-btn" href="/notifications" aria-label={t("notifications", locale)}>
            <Bell size={20} aria-hidden="true" />
          </Link>
          <ThemeToggle />
          <select
            className="tg-locale"
            value={locale}
            aria-label={t("ariaLanguage", locale)}
            onChange={(event) => setLocale(event.target.value as "en" | "am")}
          >
            <option value="en">{t("languageEnglish", locale)}</option>
            <option value="am">{t("languageAmharic", locale)}</option>
          </select>
        </div>
      </div>
    </header>
    <main className="tg-main site-wide-refresh" tabIndex={-1}>{telegramMode === null || authState === "loading" ? <p className="muted">Connecting to Addis Gathering…</p> : telegramMode && authState === "unauthenticated" ? <TgSignIn onAuthenticated={async () => {
      const response = await fetch("/api/auth/me");
      const account = response.ok ? await response.json() : null;
      if (!account?.account || account.status !== "authenticated") throw new Error("Your Telegram session could not be loaded. Please try again.");
      const authenticated = account.account;
      adoptSession({ id: authenticated.id, name: authenticated.name, phone: authenticated.phone ?? "", role: authenticated.role, telegramId: authenticated.telegramId ?? null });
      const [venueResponse, vendorResponse, bookingResponse] = await Promise.all([fetch("/api/venues"), fetch("/api/vendors?limit=100"), fetch("/api/bookings")]);
      const venueData = venueResponse.ok ? await venueResponse.json() : { venues: [] };
      const vendorData = vendorResponse.ok ? await vendorResponse.json() : { vendors: [] };
      const bookings = bookingResponse.ok ? await bookingResponse.json() : [];
      hydrateFromServer({ account: authenticated, venues: venueData.venues || [], vendors: vendorData.vendors || [], bookings: Array.isArray(bookings) ? bookings : [] });
      setAuthState("authenticated");
    }} /> : children}</main>
    {authState === "authenticated" && <TgBottomNav />}
  </div>;
}
