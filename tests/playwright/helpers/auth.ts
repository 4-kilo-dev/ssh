import fs from "node:fs";
import path from "node:path";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

export type DemoRoleKey = "customer" | "manager" | "vendor" | "opsAdmin" | "superAdmin";

export interface DemoAccountSpec {
  phone: string;
  password: string;
  role: string;
  name: string;
}

export const DEMO_ACCOUNTS: Record<DemoRoleKey, DemoAccountSpec> = {
  customer: {
    phone: "+251915112233",
    password: "password123",
    role: "user",
    name: "Dawit Customer",
  },
  manager: {
    phone: "+251911223344",
    password: "password123",
    role: "venue_manager",
    name: "Abebe Kebede",
  },
  vendor: {
    phone: "+251911440001",
    password: "password123",
    role: "vendor",
    name: "Selamawit Photography",
  },
  opsAdmin: {
    phone: "+251911000101",
    password: "password123",
    role: "ops_admin",
    name: "Selam Tadesse",
  },
  superAdmin: {
    phone: "+251911000000",
    password: "password123",
    role: "super_admin",
    name: "Addis Administrator",
  },
};

const STORAGE_STATE_DIR = "/tmp/pw-auth-addisvenue";

function storageStatePath(role: DemoRoleKey): string {
  return path.join(STORAGE_STATE_DIR, `${role}.json`);
}

function isStorageStateFresh(filePath: string, maxAgeMs = 30 * 60 * 1000): boolean {
  try {
    const stat = fs.statSync(filePath);
    return Date.now() - stat.mtimeMs < maxAgeMs;
  } catch {
    return false;
  }
}

export async function getAuthStorageState(
  browser: Browser,
  role: DemoRoleKey,
  baseURL?: string
): Promise<string> {
  fs.mkdirSync(STORAGE_STATE_DIR, { recursive: true });
  const statePath = storageStatePath(role);
  if (isStorageStateFresh(statePath)) {
    return statePath;
  }

  const acct = DEMO_ACCOUNTS[role];
  const ctx = await browser.newContext({
    baseURL: baseURL || process.env.BASE_URL || "http://127.0.0.1:17690",
  });
  try {
    const res = await ctx.request.post("/api/auth/login", {
      data: { phone: acct.phone, password: acct.password },
    });
    expect(res.status(), `Failed to authenticate demo role ${role}`).toBe(200);
    await ctx.storageState({ path: statePath });
    return statePath;
  } finally {
    await ctx.close();
  }
}

export interface RoleSession {
  context: BrowserContext;
  page: Page;
  account: DemoAccountSpec;
}

export async function createRoleContext(
  browser: Browser,
  role: DemoRoleKey,
  opts?: { viewport?: { width: number; height: number }; baseURL?: string }
): Promise<RoleSession> {
  const baseURL = opts?.baseURL || process.env.BASE_URL || "http://127.0.0.1:17690";
  const acct = DEMO_ACCOUNTS[role];
  const statePath = await getAuthStorageState(browser, role, baseURL);
  const context = await browser.newContext({
    baseURL,
    viewport: opts?.viewport ?? { width: 1440, height: 900 },
    storageState: statePath,
  });

  // Verify cached cookie is still valid; refresh once if expired.
  const meRes = await context.request.get("/api/auth/me");
  if (meRes.status() !== 200) {
    const loginRes = await context.request.post("/api/auth/login", {
      data: { phone: acct.phone, password: acct.password },
    });
    expect(loginRes.status(), `Re-auth failed for demo role ${role}`).toBe(200);
    await context.storageState({ path: statePath });
  }

  const page = await context.newPage();
  return { context, page, account: acct };
}

export async function loginInPage(page: Page, role: DemoRoleKey): Promise<void> {
  const acct = DEMO_ACCOUNTS[role];
  const res = await page.request.post("/api/auth/login", {
    data: { phone: acct.phone, password: acct.password },
  });
  expect(res.status(), `loginInPage failed for ${role}`).toBe(200);
}

export interface RuntimeGuards {
  pageErrors: string[];
  hydrationErrors: string[];
  serverErrors: string[];
  consoleErrors: string[];
  assertClean: (label?: string) => void;
  reset: () => void;
}

const HYDRATION_RE =
  /hydration|didn't match|did not match|text content does not match|server-rendered html/i;

export function attachRuntimeGuards(page: Page): RuntimeGuards {
  const pageErrors: string[] = [];
  const hydrationErrors: string[] = [];
  const serverErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on("pageerror", (err) => {
    pageErrors.push(err.message || String(err));
  });

  page.on("console", (msg) => {
    const text = msg.text();
    if (msg.type() === "error" || msg.type() === "warning") {
      if (HYDRATION_RE.test(text)) {
        hydrationErrors.push(text);
      }
    }
    if (msg.type() === "error") {
      consoleErrors.push(text);
    }
  });

  page.on("response", (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    pageErrors,
    hydrationErrors,
    serverErrors,
    consoleErrors,
    reset() {
      pageErrors.length = 0;
      hydrationErrors.length = 0;
      serverErrors.length = 0;
      consoleErrors.length = 0;
    },
    assertClean(label = "runtime") {
      expect(pageErrors, `${label}: uncaught pageerror(s)`).toEqual([]);
      expect(hydrationErrors, `${label}: React hydration mismatch(es)`).toEqual([]);
      expect(serverErrors, `${label}: HTTP 5xx response(s)`).toEqual([]);
    },
  };
}
