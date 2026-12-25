import { availableParallelism } from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";
import type { Surface } from "./tests/support/desk.ts";

const cache = path.join(import.meta.dirname, ".cache"), t3 = process.env.CHECK_T3 !== undefined && process.env.CHECK_OURS !== undefined, desktop = JSON.parse(process.env.CHECK_DESKTOP_APP ?? "null") !== null;
// Linux smooths letters in color or in grey, layer by layer. That is the browser's choice and no difference in the look.
const PICTURES = { launchOptions: { args: ["--disable-lcd-text"] } };
export default defineConfig<{ surface: Surface }>({
  testDir: "tests",
  outputDir: path.join(cache, "test-results"),
  // Approved pictures are made on GitHub's Linux. Elsewhere fonts differ, so each computer keeps its own for comparing before and after.
  snapshotPathTemplate: process.platform === "linux" ? "tests/looks/approved/{arg}{ext}" : path.join(cache, "looks/{arg}{ext}"),
  fullyParallel: true,
  // Half the computer: someone may be working on it.
  workers: Math.max(2, Math.floor(availableParallelism() / 2)),
  timeout: 30_000,
  // Two retries on CI for slow runners; assertions stay the same.
  retries: process.env.CI ? 2 : 0,
  // More say nothing new: something all of them need is broken.
  maxFailures: 8,
  expect: { timeout: 6_000 },
  use: { viewport: { width: 1280, height: 860 }, actionTimeout: 6_000, trace: "retain-on-failure" },
  reporter: [["list"], ...(process.env.CHECK_RESULT ? [["json", { outputFile: process.env.CHECK_RESULT }] as const] : [])],
  projects: [
    // Mod API without T3 Code.
    { name: "api", testMatch: "api/*.spec.ts" },
    ...(t3 ? [{ name: "behaviour", testMatch: "behaviour/*.spec.ts", use: { surface: desktop ? "desktop" : "browser" } }, ...(desktop ? [{ name: "browser", testMatch: ["behaviour/places.spec.ts", "behaviour/many.spec.ts"] }] : []), { name: "same", testMatch: "looks/same.spec.ts", use: PICTURES }, { name: "looks", testMatch: ["looks/ours.spec.ts", "looks/kit.spec.ts", "looks/kit-live.spec.ts", "looks/states.spec.ts"], use: PICTURES }, { name: "pictures", testMatch: "pictures/*.spec.ts" }] : []),
  ],
  ...(t3 ? { globalSetup: "./tests/support/setup.ts" } : {}),
});
