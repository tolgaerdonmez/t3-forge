import path from "node:path";
import { defineConfig } from "@playwright/test";

const cache = path.join(import.meta.dirname, ".cache"), t3 = process.env.CHECK_T3 !== undefined && process.env.CHECK_OURS !== undefined;
export default defineConfig({
  testDir: "tests",
  outputDir: path.join(cache, "test-results"),
  // Approved pictures are made on GitHub's Linux. Elsewhere fonts differ, so each computer keeps its own for comparing before and after.
  snapshotPathTemplate: process.platform === "linux" ? "tests/looks/approved/{arg}{ext}" : path.join(cache, "looks/{arg}{ext}"),
  fullyParallel: true,
  workers: Number(process.env.CHECK_WORKERS ?? 5),
  timeout: 20_000,
  expect: { timeout: 6_000 },
  use: { viewport: { width: 1280, height: 860 }, actionTimeout: 6_000, trace: "retain-on-failure" },
  reporter: [["list"], ...(process.env.CHECK_RESULT ? [["json", { outputFile: process.env.CHECK_RESULT }] as const] : [])],
  projects: [
    // Plugin API without T3 Code.
    { name: "api", testMatch: "api/*.spec.ts" },
    ...(t3 ? [{ name: "behaviour", testMatch: "behaviour/*.spec.ts" }, { name: "same", testMatch: "looks/same.spec.ts" }, { name: "looks", testMatch: "looks/ours.spec.ts" }] : []),
  ],
  ...(t3 ? { globalSetup: "./tests/support/setup.ts" } : {}),
});
