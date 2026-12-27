import type { Metadata, Viewport } from "next";
import {
  DM_Sans,
  Fraunces,
  Inter,
  JetBrains_Mono,
  Noto_Sans_Ethiopic,
  Plus_Jakarta_Sans,
} from "next/font/google";
import "./globals.css";
import { DemoProvider } from "@/lib/store";
import { SessionProvider } from "@/components/SessionProvider";
import { DataHydrator } from "@/components/DataHydrator";
import { RealtimeSyncProvider } from "@/components/RealtimeSyncProvider";
import { LocaleSync } from "@/components/shell/LocaleSync";
import { ThemeSync } from "@/components/shell/ThemeToggle";
import { UiLabProvider } from "@/components/dev/UiLabProvider";
import { isUiLabEnabled } from "@/lib/ui-lab/gate";
import { Analytics } from "@vercel/analytics/next";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jakarta",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-dm-sans",
});

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-mono",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-fraunces",
});

const notoSansEthiopic = Noto_Sans_Ethiopic({
  subsets: ["ethiopic"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-ethiopic",
});

const fontClasses = [
  plusJakartaSans.variable,
  dmSans.variable,
  inter.variable,
  jetbrainsMono.variable,
  fraunces.variable,
  notoSansEthiopic.variable,
].join(" ");

export const metadata: Metadata = {
  title: "Addis Gathering | Find your place in Addis Ababa",
  description: "Explore event venues and trusted services across Addis Ababa.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const showUiLab = isUiLabEnabled();

  return (
    <html lang="en" className={fontClasses}>
      <body>
        <DemoProvider>
          <SessionProvider>
            <LocaleSync />
            <ThemeSync />
            <DataHydrator />
            <RealtimeSyncProvider />
            {children}
            {showUiLab && <UiLabProvider />}
          </SessionProvider>
        </DemoProvider>
        <Analytics />
      </body>
    </html>
  );
}
