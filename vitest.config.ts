import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    testTimeout: 15000,
    globals: true,
    fileParallelism: false,
    exclude: ["**/node_modules/**", "**/dist/**", "tests/playwright/**"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./"),
    },
  },
});
