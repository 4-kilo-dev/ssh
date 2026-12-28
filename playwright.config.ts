import fs from "node:fs";
import { defineConfig } from "@playwright/test";

const systemChrome = "/usr/bin/google-chrome-stable";
const executablePath =
  process.env.CHROME_PATH || (fs.existsSync(systemChrome) ? systemChrome : undefined);

const PORT = Number(process.env.PORT || 17690);
const baseURL = process.env.BASE_URL || `http://127.0.0.1:${PORT}`;

// By default the suite spins up a *production* server (next build && next start).
// `next dev --turbopack` compiles each route on first request (observed up to ~21s
// for heavy routes), which blows past per-action timeouts under parallel workers and
// produces spurious "waitForSelector timeout" failures. A production server serves
// pre-built routes immediately, so the suite reflects real behavior rather than
// first-hit compile latency. Set PW_NO_WEB_SERVER=1 to run against a server you
// started yourself (e.g. an already-warm dev server on BASE_URL).
const useManagedServer = process.env.PW_NO_WEB_SERVER !== "1";

export default defineConfig({
  testDir: "./tests/playwright",
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  // Fewer workers avoids a thundering herd of first-hit route compiles/SSR against a
  // single Next.js server; 3 keeps throughput while staying well within timeouts.
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
    navigationTimeout: 30_000,
    actionTimeout: 15_000,
    launchOptions: {
      executablePath,
      headless: true,
    },
  },
  ...(useManagedServer
    ? {
        webServer: {
          command: "pnpm build && pnpm start --port " + PORT + " --hostname 127.0.0.1",
          url: baseURL,
          timeout: 300_000,
          // Reuse a server already listening on the port instead of rebuilding.
          reuseExistingServer: true,
          stdout: "ignore",
          stderr: "pipe",
        },
      }
    : {}),
  projects: [
    {
      name: "desktop",
      use: {
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
});
