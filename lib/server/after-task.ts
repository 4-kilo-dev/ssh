import { after } from "next/server";

function isTestEnv(): boolean {
  return typeof process !== "undefined" && Boolean(process.env.VITEST);
}

/**
 * Schedules best-effort post-commit work via Next.js `after()` so HTTP responses
 * flush immediately after DB commits while Vercel keeps the lambda alive until completion.
 * In Vitest (or outside Next request context), executes cleanly as an awaited fallback.
 */
export async function runAfterResponse(task: () => Promise<unknown>): Promise<void> {
  const safeTask = async () => {
    try {
      await task();
    } catch {
      // Best-effort post-commit side effect
    }
  };

  if (isTestEnv()) {
    await safeTask();
    return;
  }

  try {
    after(safeTask);
  } catch {
    await safeTask();
  }
}
